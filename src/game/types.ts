export type TerrainType = 'grass' | 'water' | 'sand' | 'forest' | 'rock';

export type BuildingType =
  | 'road'
  | 'residential'
  | 'commercial'
  | 'industrial'
  | 'wind_power'
  | 'coal_power'
  | 'water_tower'
  | 'park'
  | 'school'
  | 'hospital';

export type ToolType = 'select' | 'bulldoze' | BuildingType;

export type BuildCategory = 'all' | 'infra' | 'zone' | 'utility' | 'service';

export type MapPreset = 'valley' | 'bay' | 'island';

export type GameMode = 'TITLE_MENU' | 'PLAYING';

export type SpeedLevel = 0 | 1 | 2 | 3;

export interface Tile {
  x: number;
  y: number;
  terrain: TerrainType;
  elevation: number; // 0 for water, 1 for standard ground, 2 for subtle hill
  building: BuildingType | null;
  level: 1 | 2 | 3;
  variant: number; // deterministic visual variation 0..3
  // Computed each simulation tick:
  hasRoad: boolean;
  powered: boolean;
  watered: boolean;
  localHappiness: number; // 0..100
  pollution: number; // 0..100
  upgradeProgress: number; // 0..100
  builtAt: number; // timestamp for pop-in animation
  upgradeAnimAt: number; // timestamp for level-up pop
}

export interface BuildingDef {
  type: BuildingType;
  name: string;
  shortName: string;
  category: Exclude<BuildCategory, 'all'>;
  cost: number;
  upkeep: number; // monthly cost
  taxBase: number; // monthly base revenue per level (zones)
  populationBase: number; // residential capacity
  jobsBase: number; // commercial / industrial jobs
  powerDelta: number; // positive = produces, negative = consumes
  waterDelta: number; // positive = produces, negative = consumes
  happinessRadius: number;
  happinessBoost: number;
  pollutionRadius: number;
  pollutionAmount: number;
  allowWater: boolean; // true for road (bridge)
  description: string;
  color: string;
  levelNames?: [string, string, string];
}

export interface Vehicle {
  id: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  prevX: number;
  prevY: number;
  progress: number; // 0..1
  speed: number;
  color: string;
  laneOffset: number;
}

export interface Particle {
  id: number;
  worldX: number;
  worldY: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'dust' | 'smoke' | 'sparkle' | 'confetti';
}

export interface FloatingText {
  id: number;
  worldX: number;
  worldY: number;
  z: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface ToastNotice {
  id: number;
  title: string;
  message: string;
  tone: 'info' | 'success' | 'warning';
}

export interface CityMilestone {
  id: string;
  name: string;
  popRequired: number;
  reward: number;
}

export interface EconomyStats {
  resTax: number;
  comTax: number;
  indTax: number;
  totalIncome: number;
  totalUpkeep: number;
  netIncome: number;
  powerCapacity: number;
  powerDemand: number;
  waterCapacity: number;
  waterDemand: number;
  jobs: number;
  buildingCount: number;
}

export interface CityState {
  version: number;
  mapPreset: MapPreset;
  size: number;
  tiles: Tile[][];
  money: number;
  population: number;
  happiness: number;
  month: number; // 1..12
  year: number; // starts 2026
  taxRate: number; // 6, 9, or 13 (%)
  speed: SpeedLevel;
  isNight: boolean;
  unlockedMilestones: string[];
  economy: EconomyStats;
}

export const GRID_SIZE = 18;
export const STORAGE_KEY = 'nusakota_save_v1';

export const MILESTONES: CityMilestone[] = [
  { id: 'hamlet', name: 'Dusun Maju', popRequired: 40, reward: 2500 },
  { id: 'village', name: 'Desa Berkembang', popRequired: 100, reward: 5000 },
  { id: 'town', name: 'Kota Tumbuh', popRequired: 220, reward: 9000 },
  { id: 'city', name: 'Kota Madya', popRequired: 400, reward: 15000 },
  { id: 'metro', name: 'Metropolis', popRequired: 650, reward: 25000 },
  { id: 'capital', name: 'Kota Mandiri', popRequired: 950, reward: 40000 },
];

export const MAP_PRESETS: { id: MapPreset; name: string; subtitle: string }[] = [
  { id: 'valley', name: 'Lembah Hijau', subtitle: 'Sungai tenang di antara padang rumput luas' },
  { id: 'bay', name: 'Teluk Kembar', subtitle: 'Pesisir indah untuk jembatan dan pelabuhan' },
  { id: 'island', name: 'Pulau Tengah', subtitle: 'Pulau rimbun dikelilingi perairan biru' },
];

export const BUILDING_CATALOG: Record<BuildingType, BuildingDef> = {
  road: {
    type: 'road',
    name: 'Jalan / Jembatan',
    shortName: 'Jalan',
    category: 'infra',
    cost: 40,
    upkeep: 2,
    taxBase: 0,
    populationBase: 0,
    jobsBase: 0,
    powerDelta: 0,
    waterDelta: 0,
    happinessRadius: 0,
    happinessBoost: 0,
    pollutionRadius: 0,
    pollutionAmount: 0,
    allowWater: true,
    description: 'Menghubungkan bangunan. Otomatis menjadi jembatan di atas air.',
    color: '#64748b',
  },
  residential: {
    type: 'residential',
    name: 'Zona Hunian',
    shortName: 'Rumah',
    category: 'zone',
    cost: 220,
    upkeep: 0,
    taxBase: 45,
    populationBase: 14,
    jobsBase: 0,
    powerDelta: -2,
    waterDelta: -2,
    happinessRadius: 0,
    happinessBoost: 0,
    pollutionRadius: 0,
    pollutionAmount: 0,
    allowWater: false,
    description: 'Tempat tinggal warga. Naik level jika terhubung jalan, listrik, air & bahagia.',
    color: '#e07a5f',
    levelNames: ['Pondok Warga', 'Rumah Tingkat', 'Menara Hunian'],
  },
  commercial: {
    type: 'commercial',
    name: 'Zona Bisnis',
    shortName: 'Bisnis',
    category: 'zone',
    cost: 340,
    upkeep: 0,
    taxBase: 85,
    populationBase: 0,
    jobsBase: 12,
    powerDelta: -3,
    waterDelta: -2,
    happinessRadius: 0,
    happinessBoost: 0,
    pollutionRadius: 0,
    pollutionAmount: 0,
    allowWater: false,
    description: 'Menghasilkan pajak tinggi dan lapangan kerja bagi warga sekitar.',
    color: '#3b82f6',
    levelNames: ['Kios Pasar', 'Ruko Modern', 'Gedung Bisnis'],
  },
  industrial: {
    type: 'industrial',
    name: 'Zona Industri',
    shortName: 'Pabrik',
    category: 'zone',
    cost: 420,
    upkeep: 0,
    taxBase: 125,
    populationBase: 0,
    jobsBase: 22,
    powerDelta: -5,
    waterDelta: -4,
    happinessRadius: 0,
    happinessBoost: 0,
    pollutionRadius: 3,
    pollutionAmount: 26,
    allowWater: false,
    description: 'Pendapatan & lapangan kerja besar, tetapi menimbulkan polusi sekitar.',
    color: '#d97706',
    levelNames: ['Bengkel Kecil', 'Pabrik Perakitan', 'Kawasan Industri'],
  },
  wind_power: {
    type: 'wind_power',
    name: 'Kincir Angin',
    shortName: 'Angin',
    category: 'utility',
    cost: 650,
    upkeep: 30,
    taxBase: 0,
    populationBase: 0,
    jobsBase: 2,
    powerDelta: 36,
    waterDelta: 0,
    happinessRadius: 2,
    happinessBoost: 4,
    pollutionRadius: 0,
    pollutionAmount: 0,
    allowWater: false,
    description: 'Listrik bersih +36 MW tanpa polusi untuk kota ramah lingkungan.',
    color: '#0ea5e9',
  },
  coal_power: {
    type: 'coal_power',
    name: 'PLTU Listrik',
    shortName: 'PLTU',
    category: 'utility',
    cost: 1100,
    upkeep: 75,
    taxBase: 0,
    populationBase: 0,
    jobsBase: 10,
    powerDelta: 110,
    waterDelta: -4,
    happinessRadius: 0,
    happinessBoost: 0,
    pollutionRadius: 3,
    pollutionAmount: 30,
    allowWater: false,
    description: 'Daya besar +110 MW. Jauhkan dari kawasan hunian karena polusi.',
    color: '#475569',
  },
  water_tower: {
    type: 'water_tower',
    name: 'Menara Air',
    shortName: 'Air',
    category: 'utility',
    cost: 580,
    upkeep: 28,
    taxBase: 0,
    populationBase: 0,
    jobsBase: 2,
    powerDelta: -2,
    waterDelta: 48,
    happinessRadius: 0,
    happinessBoost: 0,
    pollutionRadius: 0,
    pollutionAmount: 0,
    allowWater: false,
    description: 'Menyediakan pasokan air bersih +48 kL untuk seluruh bangunan.',
    color: '#0284c7',
  },
  park: {
    type: 'park',
    name: 'Taman Kota',
    shortName: 'Taman',
    category: 'service',
    cost: 280,
    upkeep: 18,
    taxBase: 0,
    populationBase: 0,
    jobsBase: 1,
    powerDelta: -1,
    waterDelta: -2,
    happinessRadius: 3,
    happinessBoost: 22,
    pollutionRadius: 2,
    pollutionAmount: -14,
    allowWater: false,
    description: 'Meningkatkan kebahagiaan dan mengurangi polusi di radius 3 petak.',
    color: '#16a34a',
  },
  school: {
    type: 'school',
    name: 'Sekolah Kota',
    shortName: 'Sekolah',
    category: 'service',
    cost: 850,
    upkeep: 65,
    taxBase: 0,
    populationBase: 0,
    jobsBase: 12,
    powerDelta: -4,
    waterDelta: -3,
    happinessRadius: 4,
    happinessBoost: 28,
    pollutionRadius: 0,
    pollutionAmount: 0,
    allowWater: false,
    description: 'Mempercepat pertumbuhan hunian ke Level 2 & 3 di radius 4 petak.',
    color: '#ca8a04',
  },
  hospital: {
    type: 'hospital',
    name: 'Rumah Sakit',
    shortName: 'RS',
    category: 'service',
    cost: 1400,
    upkeep: 110,
    taxBase: 0,
    populationBase: 0,
    jobsBase: 20,
    powerDelta: -6,
    waterDelta: -5,
    happinessRadius: 5,
    happinessBoost: 36,
    pollutionRadius: 0,
    pollutionAmount: 0,
    allowWater: false,
    description: 'Layanan kesehatan prima di radius 5 petak. Syarat menara hunian!',
    color: '#dc2626',
  },
};

export const BUILDING_ORDER: BuildingType[] = [
  'road',
  'residential',
  'commercial',
  'industrial',
  'wind_power',
  'coal_power',
  'water_tower',
  'park',
  'school',
  'hospital',
];
