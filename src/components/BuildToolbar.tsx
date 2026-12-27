import { useState } from 'react';
import {
  Building2,
  Droplets,
  Factory,
  Flame,
  GraduationCap,
  HeartPulse,
  Home,
  Minus,
  MousePointer2,
  Plus,
  Route,
  Trash2,
  Trees,
  Wind,
  Crosshair,
} from 'lucide-react';
import {
  BUILDING_CATALOG,
  BUILDING_ORDER,
  BuildCategory,
  BuildingType,
  ToolType,
} from '../game/types';
import { formatMoney } from '../game/simulation';

interface BuildToolbarProps {
  activeTool: ToolType;
  money: number;
  isNight: boolean;
  onSelectTool: (tool: ToolType) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onRecenter: () => void;
}

const TOOL_ICONS: Record<BuildingType, React.ComponentType<{ className?: string }>> = {
  road: Route,
  residential: Home,
  commercial: Building2,
  industrial: Factory,
  wind_power: Wind,
  coal_power: Flame,
  water_tower: Droplets,
  park: Trees,
  school: GraduationCap,
  hospital: HeartPulse,
};

const CATEGORIES: { id: BuildCategory; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'infra', label: 'Jalan' },
  { id: 'zone', label: 'Zona' },
  { id: 'utility', label: 'Utilitas' },
  { id: 'service', label: 'Layanan' },
];

export function BuildToolbar({
  activeTool,
  money,
  isNight,
  onSelectTool,
  onZoomIn,
  onZoomOut,
  onRecenter,
}: BuildToolbarProps) {
  const [category, setCategory] = useState<BuildCategory>('all');

  const items = BUILDING_ORDER.filter(
    (type) => category === 'all' || BUILDING_CATALOG[type].category === category
  );

  const activeDef =
    activeTool !== 'select' && activeTool !== 'bulldoze'
      ? BUILDING_CATALOG[activeTool]
      : null;

  const surface = isNight
    ? 'bg-slate-900/90 text-slate-100 border-slate-700/80 shadow-slate-950/40'
    : 'bg-white/93 text-slate-900 border-slate-200/90 shadow-slate-900/12';

  const subtle = isNight ? 'text-slate-400' : 'text-slate-500';
  const idleBtn = isNight
    ? 'hover:bg-slate-800/90 text-slate-200 border-transparent'
    : 'hover:bg-slate-100 text-slate-700 border-transparent';

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-2 pb-3 sm:px-4">
      {/* Contextual helper line for active building tool */}
      {activeDef && (
        <div
          className={`pointer-events-auto max-w-lg rounded-lg border px-3 py-1.5 text-center text-xs shadow-sm backdrop-blur-md ${surface}`}
        >
          <span className="font-semibold">{activeDef.name}</span>
          <span className={`mx-1.5 ${subtle}`}>·</span>
          <span className={subtle}>{activeDef.description}</span>
        </div>
      )}

      <div className="flex w-full max-w-5xl items-end justify-center gap-2">
        {/* Main build dock */}
        <div
          className={`pointer-events-auto flex max-w-full flex-col gap-1.5 rounded-2xl border p-2 shadow-xl backdrop-blur-md transition-colors ${surface}`}
        >
          {/* Category row */}
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {CATEGORIES.map((cat) => {
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    onClick={() => setCategory(cat.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? isNight
                          ? 'bg-slate-700 text-white'
                          : 'bg-slate-900 text-white'
                        : isNight
                        ? 'text-slate-400 hover:text-slate-200'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <span className={`hidden text-[11px] whitespace-nowrap sm:inline ${subtle}`}>
              Klik kanan / geser untuk menggerakkan peta
            </span>
          </div>

          {/* Tools & Building buttons */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
            {/* Inspect */}
            <button
              onClick={() => onSelectTool('select')}
              title="Pilih & Periksa Bangunan (Esc)"
              className={`flex min-w-[58px] flex-col items-center gap-1 rounded-xl border px-2 py-2 transition-all shrink-0 ${
                activeTool === 'select'
                  ? 'border-sky-500 bg-sky-500/15 text-sky-600'
                  : idleBtn
              }`}
              style={{
                color: activeTool === 'select' ? (isNight ? '#38bdf8' : '#0284c7') : undefined,
              }}
            >
              <MousePointer2 className="h-4 w-4" />
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap">Pilih</span>
              <span className={`font-mono text-[10px] leading-none ${subtle}`}>Inspek</span>
            </button>

            {/* Bulldoze */}
            <button
              onClick={() => onSelectTool('bulldoze')}
              title="Hapus Bangunan (B)"
              className={`flex min-w-[58px] flex-col items-center gap-1 rounded-xl border px-2 py-2 transition-all shrink-0 ${
                activeTool === 'bulldoze'
                  ? 'border-rose-500 bg-rose-500/15 text-rose-600'
                  : idleBtn
              }`}
              style={{
                color: activeTool === 'bulldoze' ? (isNight ? '#fb7185' : '#e11d48') : undefined,
              }}
            >
              <Trash2 className="h-4 w-4" />
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap">Hapus</span>
              <span className={`font-mono text-[10px] leading-none ${subtle}`}>+50%</span>
            </button>

            <div className={`mx-1 h-10 w-px shrink-0 ${isNight ? 'bg-slate-700' : 'bg-slate-200'}`} />

            {items.map((type) => {
              const def = BUILDING_CATALOG[type];
              const Icon = TOOL_ICONS[type];
              const active = activeTool === type;
              const affordable = money >= def.cost;
              return (
                <button
                  key={type}
                  onClick={() => onSelectTool(type)}
                  title={`${def.name} (${formatMoney(def.cost)})`}
                  className={`flex min-w-[62px] flex-col items-center gap-1 rounded-xl border px-2 py-2 transition-all shrink-0 ${
                    active
                      ? 'border-sky-500 bg-sky-500/15 shadow-sm'
                      : idleBtn
                  } ${!affordable && !active ? 'opacity-50' : ''}`}
                >
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded-md text-white"
                    style={{ backgroundColor: def.color }}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-[11px] font-semibold leading-none whitespace-nowrap">
                    {def.shortName}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-medium leading-none tabular-nums ${
                      affordable ? subtle : 'text-rose-500'
                    }`}
                  >
                    {formatMoney(def.cost)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Zoom Controls (desktop) */}
        <div
          className={`pointer-events-auto hidden flex-col gap-1 rounded-xl border p-1 shadow-lg backdrop-blur-md md:flex ${surface}`}
        >
          <button
            onClick={onZoomIn}
            title="Perbesar (+)"
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${idleBtn}`}
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            onClick={onZoomOut}
            title="Perkecil (-)"
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${idleBtn}`}
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            onClick={onRecenter}
            title="Pusatkan Kamera"
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${idleBtn}`}
          >
            <Crosshair className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
