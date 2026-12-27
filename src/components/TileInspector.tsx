import { Droplets, Route, Smile, Trash2, Wind, X, Zap } from 'lucide-react';
import { BUILDING_CATALOG, CityState, Tile } from '../game/types';
import { formatMoney, getUpgradeRequirementText } from '../game/simulation';

interface TileInspectorProps {
  city: CityState;
  tile: Tile;
  onClose: () => void;
  onDemolish: (x: number, y: number) => void;
}

const TERRAIN_LABEL: Record<Tile['terrain'], string> = {
  grass: 'Padang Rumput',
  water: 'Perairan',
  sand: 'Pesisir Pasir',
  forest: 'Hutan Rimbun',
  rock: 'Bebatuan',
};

export function TileInspector({ city, tile, onClose, onDemolish }: TileInspectorProps) {
  const isNight = city.isNight;
  const surface = isNight
    ? 'bg-slate-900/92 text-slate-100 border-slate-700/80 shadow-slate-950/40'
    : 'bg-white/95 text-slate-900 border-slate-200/90 shadow-slate-900/12';
  const subtle = isNight ? 'text-slate-400' : 'text-slate-500';
  const divider = isNight ? 'border-slate-700/70' : 'border-slate-200/80';

  const def = tile.building ? BUILDING_CATALOG[tile.building] : null;
  const levelName =
    def?.levelNames && tile.level >= 1 ? def.levelNames[tile.level - 1] : def?.name;

  const isZone =
    tile.building === 'residential' ||
    tile.building === 'commercial' ||
    tile.building === 'industrial';

  const lvlMult = tile.level === 1 ? 1 : tile.level === 2 ? 2.2 : 3.8;
  const pop = tile.building === 'residential' ? Math.round(14 * lvlMult * (tile.hasRoad ? 1 : 0.4)) : 0;
  const jobs =
    def && tile.building !== 'residential'
      ? Math.round(def.jobsBase * (isZone ? lvlMult : 1))
      : 0;
  const refund = def ? Math.round(def.cost * 0.5) : 0;

  return (
    <aside
      className={`pointer-events-auto fixed top-20 right-3 z-20 w-72 rounded-2xl border p-4 shadow-xl backdrop-blur-md transition-all sm:right-4 ${surface}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={`text-[11px] font-medium ${subtle}`}>
            Petak {tile.x + 1},{tile.y + 1} · {TERRAIN_LABEL[tile.terrain]}
          </p>
          <h3 className="mt-0.5 truncate text-base font-bold">
            {def ? levelName : 'Lahan Kosong'}
          </h3>
        </div>
        <button
          onClick={onClose}
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors shrink-0 ${
            isNight ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'
          }`}
          aria-label="Tutup"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {def ? (
        <div className="mt-3 space-y-3">
          {isZone && (
            <div className={`border-t pt-2.5 ${divider}`}>
              <div className="flex items-center justify-between text-xs">
                <span className={subtle}>Level Bangunan</span>
                <span className="font-mono font-semibold tabular-nums">Lv. {tile.level} / 3</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                   style={{ backgroundColor: isNight ? '#334155' : '#e2e8f0' }}>
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${tile.level >= 3 ? 100 : Math.min(100, tile.upgradeProgress)}%` }}
                />
              </div>
              <p className={`mt-1.5 text-[11px] leading-snug ${subtle}`}>
                {getUpgradeRequirementText(city, tile)}
              </p>
            </div>
          )}

          {/* Core status grid */}
          <div className={`grid grid-cols-2 gap-x-3 gap-y-2 border-t pt-2.5 text-xs ${divider}`}>
            <div className="flex items-center gap-1.5">
              <Route className="h-3.5 w-3.5 shrink-0" style={{ color: tile.hasRoad ? '#10b981' : '#f59e0b' }} />
              <span>{tile.hasRoad ? 'Ada Jalan' : 'Tanpa Jalan'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 shrink-0" style={{ color: tile.powered ? '#10b981' : '#ef4444' }} />
              <span>{tile.powered ? 'Berlistrik' : 'No Listrik'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Droplets className="h-3.5 w-3.5 shrink-0" style={{ color: tile.watered ? '#10b981' : '#ef4444' }} />
              <span>{tile.watered ? 'Ada Air' : 'No Air'}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Smile className="h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span className="font-mono tabular-nums">{tile.localHappiness}% Bahagia</span>
            </div>
          </div>

          {/* Numeric stats */}
          <div className={`space-y-1.5 border-t pt-2.5 text-xs ${divider}`}>
            {pop > 0 && (
              <div className="flex justify-between">
                <span className={subtle}>Penghuni</span>
                <span className="font-mono font-semibold tabular-nums">{pop} jiwa</span>
              </div>
            )}
            {jobs > 0 && (
              <div className="flex justify-between">
                <span className={subtle}>Lapangan Kerja</span>
                <span className="font-mono font-semibold tabular-nums">{jobs} orang</span>
              </div>
            )}
            {def.powerDelta > 0 && (
              <div className="flex justify-between">
                <span className={subtle}>Produksi Listrik</span>
                <span className="font-mono font-semibold text-emerald-500 tabular-nums">+{def.powerDelta} MW</span>
              </div>
            )}
            {def.waterDelta > 0 && (
              <div className="flex justify-between">
                <span className={subtle}>Pasokan Air</span>
                <span className="font-mono font-semibold text-sky-500 tabular-nums">+{def.waterDelta} kL</span>
              </div>
            )}
            {def.upkeep > 0 && (
              <div className="flex justify-between">
                <span className={subtle}>Biaya Perawatan</span>
                <span className="font-mono font-semibold text-rose-500 tabular-nums">-{formatMoney(def.upkeep)}/bln</span>
              </div>
            )}
            {tile.pollution > 0 && (
              <div className="flex justify-between">
                <span className="flex items-center gap-1 text-amber-600">
                  <Wind className="h-3 w-3" /> Polusi Lokal
                </span>
                <span className="font-mono font-semibold tabular-nums">{tile.pollution}%</span>
              </div>
            )}
          </div>

          <button
            onClick={() => onDemolish(tile.x, tile.y)}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Hapus Bangunan (+{formatMoney(refund)})
          </button>
        </div>
      ) : (
        <div className={`mt-3 border-t pt-2.5 text-xs leading-relaxed ${divider} ${subtle}`}>
          {tile.terrain === 'water'
            ? 'Gunakan alat Jalan untuk membangun jembatan melintasi perairan.'
            : tile.terrain === 'rock'
            ? 'Bebatuan alami. Gunakan Hapus untuk meratakan lahan.'
            : 'Lahan siap bangun. Pilih bangunan dari bilah bawah untuk memulai.'}
        </div>
      )}
    </aside>
  );
}
