import {
  BUILDING_CATALOG,
  BuildingType,
  CityMilestone,
  CityState,
  GRID_SIZE,
  MILESTONES,
  STORAGE_KEY,
  Tile,
  Vehicle,
} from './types';

export const MONTH_NAMES_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const VEHICLE_COLORS = [
  '#e05a47', '#3b82f6', '#f59e0b', '#10b981', '#f8fafc', '#6366f1', '#ef4444',
];

export function formatMoney(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return amount < 0 ? `-$${formatted}` : `$${formatted}`;
}

export function getTile(state: CityState, x: number, y: number): Tile | null {
  if (x < 0 || y < 0 || x >= state.size || y >= state.size) return null;
  return state.tiles[y][x];
}

export function getNeighbors(state: CityState, x: number, y: number): Tile[] {
  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  const res: Tile[] = [];
  for (const [dx, dy] of dirs) {
    const t = getTile(state, x + dx, y + dy);
    if (t) res.push(t);
  }
  return res;
}

export function hasAdjacentRoad(state: CityState, x: number, y: number): boolean {
  const tile = getTile(state, x, y);
  if (!tile) return false;
  if (tile.building === 'road') return true;
  return getNeighbors(state, x, y).some((n) => n.building === 'road');
}

export function getRoadMask(state: CityState, x: number, y: number): number {
  let mask = 0;
  // N=1, E=2, S=4, W=8
  if (getTile(state, x, y - 1)?.building === 'road') mask |= 1;
  if (getTile(state, x + 1, y)?.building === 'road') mask |= 2;
  if (getTile(state, x, y + 1)?.building === 'road') mask |= 4;
  if (getTile(state, x - 1, y)?.building === 'road') mask |= 8;
  return mask;
}

export function canPlaceBuilding(
  state: CityState,
  x: number,
  y: number,
  building: BuildingType
): { ok: boolean; reason?: string } {
  const tile = getTile(state, x, y);
  if (!tile) return { ok: false, reason: 'Di luar area peta' };
  const def = BUILDING_CATALOG[building];

  if (tile.building === building) return { ok: false };
  if (tile.building !== null) return { ok: false, reason: 'Petak sudah terisi' };
  if (tile.terrain === 'water' && !def.allowWater) {
    return { ok: false, reason: 'Tidak bisa membangun di air' };
  }
  if (tile.terrain === 'rock') {
    return { ok: false, reason: 'Hapus batu terlebih dahulu' };
  }
  if (state.money < def.cost) {
    return { ok: false, reason: 'Dana tidak cukup' };
  }
  return { ok: true };
}

/**
 * Recompute connectivity, utilities, pollution, happiness, population, and economy.
 */
export function recalculateCity(state: CityState): void {
  const size = state.size;
  const tiles = state.tiles;

  // Reset computed fields
  let powerCapacity = 0;
  let powerDemand = 0;
  let waterCapacity = 0;
  let waterDemand = 0;

  const emitters: Tile[] = [];
  const buildings: Tile[] = [];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = tiles[y][x];
      t.pollution = 0;
      t.localHappiness = 68;
      t.hasRoad = false;
      t.powered = false;
      t.watered = false;

      if (!t.building) continue;
      buildings.push(t);
      const def = BUILDING_CATALOG[t.building];

      if (t.building === 'road') {
        t.hasRoad = true;
      } else {
        t.hasRoad = hasAdjacentRoad(state, x, y);
      }

      if (def.powerDelta > 0) powerCapacity += def.powerDelta;
      else powerDemand += Math.abs(def.powerDelta) * t.level;

      if (def.waterDelta > 0) waterCapacity += def.waterDelta;
      else waterDemand += Math.abs(def.waterDelta) * t.level;

      if (
        def.happinessBoost !== 0 ||
        def.pollutionAmount !== 0
      ) {
        emitters.push(t);
      }
    }
  }

  // Tax modifier for global happiness
  const taxMod = state.taxRate === 6 ? 10 : state.taxRate === 9 ? 0 : -14;

  // Apply radius effects (parks, schools, hospitals, wind, industrial, coal)
  for (const emitter of emitters) {
    const def = BUILDING_CATALOG[emitter.building!];
    const maxR = Math.max(def.happinessRadius, def.pollutionRadius);
    for (let dy = -maxR; dy <= maxR; dy++) {
      for (let dx = -maxR; dx <= maxR; dx++) {
        const target = getTile(state, emitter.x + dx, emitter.y + dy);
        if (!target) continue;
        const dist = Math.hypot(dx, dy);
        if (def.happinessRadius > 0 && dist <= def.happinessRadius) {
          const falloff = 1 - dist / (def.happinessRadius + 0.8);
          target.localHappiness += def.happinessBoost * falloff;
        }
        if (def.pollutionRadius > 0 && dist <= def.pollutionRadius) {
          const falloff = 1 - dist / (def.pollutionRadius + 0.8);
          target.pollution += def.pollutionAmount * falloff;
        }
      }
    }
  }

  // Allocate power and water greedily by priority (utilities first, then zones)
  const hasPowerPool = powerCapacity > 0;
  const hasWaterPool = waterCapacity > 0;
  let powerRatio = powerDemand === 0 ? 1 : Math.min(1, powerCapacity / powerDemand);
  let waterRatio = waterDemand === 0 ? 1 : Math.min(1, waterCapacity / waterDemand);

  let remainingPower = powerCapacity;
  let remainingWater = waterCapacity;

  // Sort buildings so water towers & services get utility first, then houses/shops
  const sorted = [...buildings].sort((a, b) => {
    const prio = (type: BuildingType) => {
      if (type === 'water_tower' || type === 'wind_power' || type === 'coal_power') return 0;
      if (type === 'hospital' || type === 'school' || type === 'park') return 1;
      if (type === 'residential') return 2;
      if (type === 'commercial') return 3;
      if (type === 'industrial') return 4;
      return 5;
    };
    return prio(a.building!) - prio(b.building!);
  });

  let population = 0;
  let jobs = 0;
  let resTax = 0;
  let comTax = 0;
  let indTax = 0;
  let totalUpkeep = 0;
  let happinessSum = 0;
  let happinessWeight = 0;

  const taxMultiplier = state.taxRate / 9;

  for (const t of sorted) {
    const def = BUILDING_CATALOG[t.building!];
    totalUpkeep += def.upkeep;

    const pNeed = def.powerDelta < 0 ? Math.abs(def.powerDelta) * t.level : 0;
    const wNeed = def.waterDelta < 0 ? Math.abs(def.waterDelta) * t.level : 0;

    if (pNeed === 0) {
      t.powered = hasPowerPool || def.powerDelta > 0 || t.building === 'road';
    } else if (remainingPower >= pNeed) {
      t.powered = true;
      remainingPower -= pNeed;
    } else {
      t.powered = false;
    }

    if (wNeed === 0) {
      t.watered = hasWaterPool || def.waterDelta > 0 || t.building === 'road';
    } else if (remainingWater >= wNeed) {
      t.watered = true;
      remainingWater -= wNeed;
    } else {
      t.watered = false;
    }

    // Clamp pollution and adjust local happiness
    t.pollution = Math.max(0, Math.min(100, Math.round(t.pollution)));
    let h = t.localHappiness + taxMod;
    if (t.building !== 'industrial' && t.building !== 'coal_power') {
      h -= t.pollution * 0.65;
    }
    if (t.building === 'residential' || t.building === 'commercial' || t.building === 'industrial') {
      if (!t.hasRoad) h -= 25;
      if (!t.powered) h -= 20;
      if (!t.watered) h -= 20;
    }
    t.localHappiness = Math.max(5, Math.min(100, Math.round(h)));

    // Level multiplier
    const lvlMult = t.level === 1 ? 1 : t.level === 2 ? 2.2 : 3.8;
    const activeFactor =
      t.hasRoad && t.powered && t.watered
        ? 1
        : t.hasRoad
        ? 0.45
        : 0.15;

    if (t.building === 'residential') {
      const pop = Math.round(def.populationBase * lvlMult * (t.hasRoad ? 1 : 0.4));
      population += pop;
      resTax += Math.round(def.taxBase * lvlMult * activeFactor * taxMultiplier);
      happinessSum += t.localHappiness * pop;
      happinessWeight += pop;
    } else if (t.building === 'commercial') {
      jobs += Math.round(def.jobsBase * lvlMult * activeFactor);
      comTax += Math.round(def.taxBase * lvlMult * activeFactor * taxMultiplier);
    } else if (t.building === 'industrial') {
      jobs += Math.round(def.jobsBase * lvlMult * activeFactor);
      indTax += Math.round(def.taxBase * lvlMult * activeFactor * taxMultiplier);
    } else {
      jobs += def.jobsBase;
    }
  }

  // Slight global effect from shortage
  const globalHappiness =
    happinessWeight > 0
      ? Math.round(happinessSum / happinessWeight)
      : Math.round(72 + taxMod + (powerRatio < 1 ? -12 : 0) + (waterRatio < 1 ? -12 : 0));

  const totalIncome = resTax + comTax + indTax;
  const netIncome = totalIncome - totalUpkeep;

  state.population = population;
  state.happiness = Math.max(5, Math.min(100, globalHappiness));
  state.economy = {
    resTax,
    comTax,
    indTax,
    totalIncome,
    totalUpkeep,
    netIncome,
    powerCapacity,
    powerDemand,
    waterCapacity,
    waterDemand,
    jobs,
    buildingCount: buildings.length,
  };
}

function hasServiceNearby(state: CityState, x: number, y: number, type: BuildingType, radius: number): boolean {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const t = getTile(state, x + dx, y + dy);
      if (t?.building === type && Math.hypot(dx, dy) <= radius) return true;
    }
  }
  return false;
}

export interface MonthlyTickResult {
  upgradedTiles: Tile[];
  unlockedMilestones: CityMilestone[];
  netIncome: number;
}

export function advanceMonth(state: CityState): MonthlyTickResult {
  recalculateCity(state);

  state.month += 1;
  if (state.month > 12) {
    state.month = 1;
    state.year += 1;
  }

  const netIncome = state.economy.netIncome;
  state.money += netIncome;

  const upgradedTiles: Tile[] = [];
  const now = performance.now();

  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      const t = state.tiles[y][x];
      if (!t.building) continue;
      if (
        t.building !== 'residential' &&
        t.building !== 'commercial' &&
        t.building !== 'industrial'
      ) {
        continue;
      }
      if (t.level >= 3) continue;

      if (t.hasRoad && t.powered && t.watered) {
        let canGrowToNext = false;
        let growthRate = 0;

        if (t.level === 1 && t.localHappiness >= 60) {
          canGrowToNext = true;
          growthRate = 18 + (t.localHappiness - 60) * 0.65;
        } else if (t.level === 2 && t.localHappiness >= 76) {
          const hasSchool = hasServiceNearby(state, x, y, 'school', 4);
          const hasHospital = hasServiceNearby(state, x, y, 'hospital', 5);
          if (t.building === 'industrial' || hasSchool || hasHospital || state.population >= 150) {
            canGrowToNext = true;
            growthRate = 14 + (t.localHappiness - 76) * 0.7;
          }
        }

        if (canGrowToNext) {
          t.upgradeProgress += growthRate + Math.random() * 12;
          if (t.upgradeProgress >= 100) {
            t.level = (t.level + 1) as 2 | 3;
            t.upgradeProgress = 0;
            t.upgradeAnimAt = now;
            upgradedTiles.push(t);
          }
        }
      } else {
        t.upgradeProgress = Math.max(0, t.upgradeProgress - 10);
      }
    }
  }

  // Recompute after potential upgrades
  if (upgradedTiles.length > 0) {
    recalculateCity(state);
  }

  // Check city milestones
  const unlockedMilestones: CityMilestone[] = [];
  for (const ms of MILESTONES) {
    if (state.population >= ms.popRequired && !state.unlockedMilestones.includes(ms.id)) {
      state.unlockedMilestones.push(ms.id);
      state.money += ms.reward;
      unlockedMilestones.push(ms);
    }
  }

  return { upgradedTiles, unlockedMilestones, netIncome };
}

export function getUpgradeRequirementText(state: CityState, tile: Tile): string {
  if (!tile.building) return '';
  if (tile.level >= 3) return 'Level maksimal';
  if (!tile.hasRoad) return 'Butuh akses jalan di sebelah petak';
  if (!tile.powered) return 'Butuh tambahan pasokan listrik';
  if (!tile.watered) return 'Butuh tambahan pasokan air';
  if (tile.level === 1 && tile.localHappiness < 60) {
    return `Butuh kebahagiaan >= 60% (saat ini ${tile.localHappiness}%)`;
  }
  if (tile.level === 2) {
    if (tile.localHappiness < 76) {
      return `Butuh kebahagiaan >= 76% (saat ini ${tile.localHappiness}%)`;
    }
    const hasSchool = hasServiceNearby(state, tile.x, tile.y, 'school', 4);
    const hasHospital = hasServiceNearby(state, tile.x, tile.y, 'hospital', 5);
    if (tile.building !== 'industrial' && !hasSchool && !hasHospital && state.population < 150) {
      return 'Bangun Sekolah atau RS di sekitar';
    }
  }
  return `Berkembang (${Math.round(tile.upgradeProgress)}%)`;
}

let nextVehicleId = 1;

export function updateVehicles(state: CityState, vehicles: Vehicle[], dt: number): void {
  const speedScale = state.speed === 0 ? 0.35 : state.speed === 1 ? 1 : state.speed === 2 ? 1.55 : 2.1;

  // Collect road tiles
  const roadTiles: Tile[] = [];
  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      if (state.tiles[y][x].building === 'road') {
        roadTiles.push(state.tiles[y][x]);
      }
    }
  }

  const targetCount = Math.min(24, Math.max(0, Math.floor(roadTiles.length * 0.42)));

  // Spawn cars if needed
  if (vehicles.length < targetCount && roadTiles.length >= 2) {
    const start = roadTiles[Math.floor(Math.random() * roadTiles.length)];
    const adj = getNeighbors(state, start.x, start.y).filter((n) => n.building === 'road');
    if (adj.length > 0) {
      const next = adj[Math.floor(Math.random() * adj.length)];
      vehicles.push({
        id: nextVehicleId++,
        prevX: start.x,
        prevY: start.y,
        fromX: start.x,
        fromY: start.y,
        toX: next.x,
        toY: next.y,
        progress: Math.random(),
        speed: 0.75 + Math.random() * 0.45,
        color: VEHICLE_COLORS[Math.floor(Math.random() * VEHICLE_COLORS.length)],
        laneOffset: 0.12,
      });
    }
  }

  // Move existing cars
  for (let i = vehicles.length - 1; i >= 0; i--) {
    const v = vehicles[i];
    const fromTile = getTile(state, v.fromX, v.fromY);
    const toTile = getTile(state, v.toX, v.toY);
    if (!fromTile || !toTile || fromTile.building !== 'road' || toTile.building !== 'road') {
      vehicles.splice(i, 1);
      continue;
    }

    v.progress += dt * v.speed * speedScale;
    if (v.progress >= 1) {
      v.progress -= 1;
      const curX = v.toX;
      const curY = v.toY;
      const adj = getNeighbors(state, curX, curY).filter((n) => n.building === 'road');
      if (adj.length === 0) {
        vehicles.splice(i, 1);
        continue;
      }
      const forward = adj.filter((n) => !(n.x === v.fromX && n.y === v.fromY));
      const pool = forward.length > 0 ? forward : adj;
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      v.prevX = v.fromX;
      v.prevY = v.fromY;
      v.fromX = curX;
      v.fromY = curY;
      v.toX = chosen.x;
      v.toY = chosen.y;
    }
  }
}

export function saveCityToStorage(state: CityState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadCityFromStorage(): CityState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CityState;
    if (!parsed || !Array.isArray(parsed.tiles) || parsed.size !== GRID_SIZE) {
      return null;
    }
    recalculateCity(parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function hasSavedCity(): boolean {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
}
