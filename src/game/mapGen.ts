import { CityState, GRID_SIZE, MapPreset, Tile, TerrainType } from './types';

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function makeEmptyTile(x: number, y: number, terrain: TerrainType, elevation: number, seed: number): Tile {
  return {
    x,
    y,
    terrain,
    elevation,
    building: null,
    level: 1,
    variant: Math.floor(hash2D(x, y, seed + 17) * 4),
    hasRoad: false,
    powered: false,
    watered: false,
    localHappiness: 65,
    pollution: 0,
    upgradeProgress: 0,
    builtAt: 0,
    upgradeAnimAt: 0,
  };
}

export function generateCity(preset: MapPreset, seed = Date.now() % 10000): CityState {
  const size = GRID_SIZE;
  const tiles: Tile[][] = [];

  for (let y = 0; y < size; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < size; x++) {
      let terrain: TerrainType = 'grass';
      let elevation = 1;
      const n = hash2D(x, y, seed);
      const n2 = hash2D(x * 0.5, y * 0.5, seed + 99);

      if (preset === 'valley') {
        // Gentle meandering river cutting diagonally-vertically near x=12..14
        const riverCenter = 12.2 + Math.sin(y * 0.42 + 0.5) * 1.45;
        const distRiver = Math.abs(x - riverCenter);
        if (distRiver < 1.25) {
          terrain = 'water';
          elevation = 0;
        } else if (distRiver < 2.1 && n > 0.35) {
          terrain = 'sand';
          elevation = 1;
        } else if ((x < 3 && y < 4) || (x > 15 && y > 13) || (n > 0.8 && n2 > 0.45)) {
          terrain = n > 0.88 && (x < 2 || y < 2) ? 'rock' : 'forest';
        } else if (n > 0.78) {
          terrain = 'forest';
        }
      } else if (preset === 'bay') {
        // Coastal bay along the bottom-right corner
        const coastLine = 13.5 + Math.sin(x * 0.45) * 1.5;
        const sideBay = x > 12 && y > 6 + Math.sin(x * 0.5) * 1.2;
        if (y > coastLine || sideBay || (x > 14 && y > 4)) {
          terrain = 'water';
          elevation = 0;
        } else if (y > coastLine - 1.1 || (x > 11 && y > 5 && x <= 14)) {
          terrain = 'sand';
        } else if (n > 0.76) {
          terrain = n > 0.94 && (x < 3 || y < 3) ? 'rock' : 'forest';
        }
      } else {
        // Island surrounded by water ring
        const cx = (size - 1) / 2;
        const cy = (size - 1) / 2;
        const dx = (x - cx) / 7.2;
        const dy = (y - cy) / 7.2;
        const wobble = Math.sin(Math.atan2(dy, dx) * 3 + seed * 0.1) * 0.08;
        const dist = Math.sqrt(dx * dx + dy * dy) + wobble;
        if (dist > 0.98) {
          terrain = 'water';
          elevation = 0;
        } else if (dist > 0.85) {
          terrain = 'sand';
        } else if (n > 0.77) {
          terrain = n > 0.94 ? 'rock' : 'forest';
        }
      }

      row.push(makeEmptyTile(x, y, terrain, elevation, seed));
    }
    tiles.push(row);
  }

  // Ensure a clean, living starter hamlet near the center-left
  const cx = preset === 'valley' ? 6 : preset === 'bay' ? 6 : 8;
  const cy = preset === 'valley' ? 8 : preset === 'bay' ? 8 : 8;

  const clearForBuild = (tx: number, ty: number) => {
    if (tx < 0 || ty < 0 || tx >= size || ty >= size) return;
    tiles[ty][tx].terrain = 'grass';
    tiles[ty][tx].elevation = 1;
    tiles[ty][tx].building = null;
  };

  // Clear a comfortable starter patch
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      clearForBuild(cx + dx, cy + dy);
    }
  }

  // Place starter crossroads
  const place = (dx: number, dy: number, building: Tile['building'], level: 1 | 2 | 3 = 1) => {
    const tx = cx + dx;
    const ty = cy + dy;
    if (tx < 0 || ty < 0 || tx >= size || ty >= size) return;
    tiles[ty][tx].terrain = 'grass';
    tiles[ty][tx].elevation = 1;
    tiles[ty][tx].building = building;
    tiles[ty][tx].level = level;
    tiles[ty][tx].builtAt = performance.now();
  };

  // Cross road
  for (let i = -2; i <= 2; i++) {
    place(i, 0, 'road');
  }
  place(0, -1, 'road');
  place(0, 1, 'road');
  place(0, 2, 'road');

  // Living starter hamlet
  place(-2, -1, 'residential', 1);
  place(-1, -1, 'residential', 1);
  place(-1, 1, 'park', 1);
  place(1, -1, 'commercial', 1);
  place(1, 1, 'residential', 2);
  place(2, -1, 'wind_power', 1);
  place(2, 1, 'water_tower', 1);

  return {
    version: 1,
    mapPreset: preset,
    size,
    tiles,
    money: 22000,
    population: 0,
    happiness: 75,
    month: 1,
    year: 2026,
    taxRate: 9,
    speed: 1,
    isNight: false,
    unlockedMilestones: [],
    economy: {
      resTax: 0,
      comTax: 0,
      indTax: 0,
      totalIncome: 0,
      totalUpkeep: 0,
      netIncome: 0,
      powerCapacity: 0,
      powerDemand: 0,
      waterCapacity: 0,
      waterDemand: 0,
      jobs: 0,
      buildingCount: 0,
    },
  };
}
