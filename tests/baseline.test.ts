import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../src/game/mapGen';
import {
  advanceMonth,
  canPlaceBuilding,
  getRoadMask,
  hasAdjacentRoad,
  hasSavedCity,
  loadCityFromStorage,
  recalculateCity,
  saveCityToStorage,
} from '../src/game/simulation';
import { BUILDING_CATALOG, CityState, GRID_SIZE, MapPreset, STORAGE_KEY } from '../src/game/types';

class MemoryStorage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

const memoryStorage = new MemoryStorage();
Object.defineProperty(globalThis, 'localStorage', {
  value: memoryStorage,
  configurable: true,
});

describe('NusaKota Baseline Suite (Phase 0)', () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  it('generates valid 18x18 maps for all presets with deterministic starter hamlet', () => {
    const presets: MapPreset[] = ['valley', 'bay', 'island'];
    for (const preset of presets) {
      const city = generateCity(preset, 1234);
      recalculateCity(city);

      assert.equal(city.version, 1);
      assert.equal(city.size, GRID_SIZE);
      assert.equal(city.tiles.length, GRID_SIZE);
      assert.equal(city.tiles[0].length, GRID_SIZE);
      assert.equal(city.mapPreset, preset);
      assert.ok(city.money === 22000);
      assert.ok(city.economy.buildingCount > 0, `Preset ${preset} should have starter buildings`);
      assert.ok(city.population > 0, `Preset ${preset} should have starter population`);

      const terrains = new Set(city.tiles.flat().map((t) => t.terrain));
      assert.ok(terrains.has('grass'), `Preset ${preset} should include grass`);
      assert.ok(terrains.has('water'), `Preset ${preset} should include water`);
    }
  });

  it('enforces building placement rules for land, water, rock, occupied tiles, and funds', () => {
    const city = generateCity('valley', 42);
    recalculateCity(city);

    const waterTile = city.tiles.flat().find((t) => t.terrain === 'water' && !t.building);
    const grassTile = city.tiles.flat().find((t) => t.terrain === 'grass' && !t.building);
    const occupiedTile = city.tiles.flat().find((t) => t.building === 'residential');
    const rockTile = city.tiles.flat().find((t) => t.terrain === 'rock' && !t.building);

    assert.ok(waterTile && grassTile && occupiedTile);

    // Out of bounds
    assert.equal(canPlaceBuilding(city, -1, 0, 'road').ok, false);
    assert.equal(canPlaceBuilding(city, GRID_SIZE, 0, 'road').ok, false);

    // Water allows road (bridge) only
    assert.equal(canPlaceBuilding(city, waterTile.x, waterTile.y, 'road').ok, true);
    assert.equal(canPlaceBuilding(city, waterTile.x, waterTile.y, 'residential').ok, false);

    // Occupied tile blocked
    assert.equal(canPlaceBuilding(city, occupiedTile.x, occupiedTile.y, 'commercial').ok, false);

    // Rock tile blocked if present
    if (rockTile) {
      assert.equal(canPlaceBuilding(city, rockTile.x, rockTile.y, 'residential').ok, false);
    }

    // Valid grass placement
    assert.equal(canPlaceBuilding(city, grassTile.x, grassTile.y, 'residential').ok, true);

    // Insufficient funds
    city.money = BUILDING_CATALOG.residential.cost - 1;
    assert.equal(canPlaceBuilding(city, grassTile.x, grassTile.y, 'residential').ok, false);
  });

  it('computes orthogonal road adjacency and 4-bit road bitmask accurately', () => {
    const city = generateCity('valley', 100);
    // Starter center for valley is (6, 8)
    assert.equal(hasAdjacentRoad(city, 6, 8), true);
    assert.equal(getRoadMask(city, 6, 8), 1 | 2 | 4 | 8); // full 4-way crossroads

    // End of road west at (4, 8) connects only east (mask = 2)
    assert.equal(getRoadMask(city, 4, 8), 2);

    // Isolated far corner has no road
    city.tiles[0][0].building = null;
    assert.equal(hasAdjacentRoad(city, 0, 0), false);
    assert.equal(getRoadMask(city, 0, 0), 0);
  });

  it('allocates electricity and water from capacity pools and flags shortages', () => {
    const city = generateCity('valley', 77);
    recalculateCity(city);

    assert.equal(city.economy.powerCapacity, BUILDING_CATALOG.wind_power.powerDelta);
    assert.equal(city.economy.waterCapacity, BUILDING_CATALOG.water_tower.waterDelta);
    assert.ok(city.economy.powerDemand > 0);
    assert.ok(city.economy.waterDemand > 0);
    assert.ok(city.economy.powerCapacity >= city.economy.powerDemand);
    assert.ok(city.economy.waterCapacity >= city.economy.waterDemand);

    // Removing the only wind turbine should leave zones unpowered
    const windTile = city.tiles.flat().find((t) => t.building === 'wind_power');
    assert.ok(windTile);
    windTile.building = null;
    recalculateCity(city);

    const house = city.tiles.flat().find((t) => t.building === 'residential');
    assert.ok(house);
    assert.equal(city.economy.powerCapacity, 0);
    assert.equal(house.powered, false);
  });

  it('computes population and monthly economy deterministically across tax rates', () => {
    const city = generateCity('valley', 55);
    recalculateCity(city);

    // Starter hamlet has: 2x Lv1 residential (28) + 1x Lv2 residential (Math.round(14*2.2) = 31) = 59
    assert.equal(city.population, 59);

    const normalNet = city.economy.netIncome;
    const normalHappy = city.happiness;
    assert.equal(
      city.economy.totalIncome,
      city.economy.resTax + city.economy.comTax + city.economy.indTax
    );
    assert.equal(
      city.economy.netIncome,
      city.economy.totalIncome - city.economy.totalUpkeep
    );

    city.taxRate = 6;
    recalculateCity(city);
    const lowTaxHappy = city.happiness;
    const lowTaxIncome = city.economy.totalIncome;

    city.taxRate = 13;
    recalculateCity(city);
    const highTaxHappy = city.happiness;
    const highTaxIncome = city.economy.totalIncome;

    assert.ok(lowTaxIncome < highTaxIncome, 'Higher tax rate must increase total tax revenue');
    assert.ok(lowTaxHappy >= normalHappy && normalHappy >= highTaxHappy, 'Higher tax must reduce happiness');

    // Advance one month and verify treasury & calendar rollover
    city.taxRate = 9;
    city.month = 12;
    city.year = 2026;
    recalculateCity(city);
    const beforeMoney = city.money;
    const tick = advanceMonth(city);

    assert.equal(city.month, 1);
    assert.equal(city.year, 2027);
    assert.equal(tick.netIncome, normalNet);
    // Money increases by netIncome plus any unlocked milestone reward (hamlet unlocks at 40 pop!)
    const milestoneBonus = tick.unlockedMilestones.reduce((sum, m) => sum + m.reward, 0);
    assert.equal(city.money, beforeMoney + tick.netIncome + milestoneBonus);
  });

  it('saves and loads v1 city state cleanly via localStorage', () => {
    assert.equal(hasSavedCity(), false);
    assert.equal(loadCityFromStorage(), null);

    const city = generateCity('island', 999);
    city.money = 18765;
    city.month = 5;
    city.year = 2028;
    city.taxRate = 13;
    recalculateCity(city);

    const saved = saveCityToStorage(city);
    assert.equal(saved, true);
    assert.equal(hasSavedCity(), true);

    const loaded = loadCityFromStorage();
    assert.ok(loaded);
    assert.equal(loaded.version, 1);
    assert.equal(loaded.mapPreset, 'island');
    assert.equal(loaded.money, 18765);
    assert.equal(loaded.month, 5);
    assert.equal(loaded.year, 2028);
    assert.equal(loaded.taxRate, 13);
    assert.equal(loaded.population, city.population);

    // Corrupted JSON currently returns null (documented risk in Phase 0 audit)
    memoryStorage.setItem(STORAGE_KEY, '{broken-json');
    assert.equal(loadCityFromStorage(), null);
  });

  it('round-trips JSON export/import preserving city state integrity', () => {
    const city = generateCity('bay', 321);
    city.money = 31000;
    recalculateCity(city);

    const exported = JSON.stringify(city);
    const imported = JSON.parse(exported) as CityState;
    recalculateCity(imported);

    assert.equal(imported.version, city.version);
    assert.equal(imported.size, city.size);
    assert.equal(imported.mapPreset, city.mapPreset);
    assert.equal(imported.money, city.money);
    assert.equal(imported.population, city.population);
    assert.equal(imported.economy.totalIncome, city.economy.totalIncome);
    assert.equal(imported.economy.buildingCount, city.economy.buildingCount);
  });
});
