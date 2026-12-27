import {
  Droplets,
  FastForward,
  Moon,
  Pause,
  Play,
  Smile,
  Sun,
  Users,
  Volume2,
  VolumeX,
  Wallet,
  Zap,
  SlidersHorizontal,
} from 'lucide-react';
import { CityState, SpeedLevel } from '../game/types';
import { formatMoney, MONTH_NAMES_ID } from '../game/simulation';

interface TopHudProps {
  city: CityState;
  muted: boolean;
  onSetSpeed: (speed: SpeedLevel) => void;
  onToggleNight: () => void;
  onToggleMute: () => void;
  onOpenEconomy: () => void;
  onOpenMenu: () => void;
}

export function TopHud({
  city,
  muted,
  onSetSpeed,
  onToggleNight,
  onToggleMute,
  onOpenEconomy,
  onOpenMenu,
}: TopHudProps) {
  const { economy } = city;
  const night = city.isNight;

  const surface = night
    ? 'bg-slate-900/88 text-slate-100 border-slate-700/80 shadow-slate-950/30'
    : 'bg-white/92 text-slate-900 border-slate-200/90 shadow-slate-900/10';
  const divider = night ? 'bg-slate-700/80' : 'bg-slate-200';
  const subtle = night ? 'text-slate-400' : 'text-slate-500';
  const iconBtn = night
    ? 'hover:bg-slate-800 text-slate-300 hover:text-white'
    : 'hover:bg-slate-100 text-slate-600 hover:text-slate-900';

  const powerShort = economy.powerDemand > economy.powerCapacity;
  const waterShort = economy.waterDemand > economy.waterCapacity;

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-3 pt-3 sm:px-4">
      {/* Left: Brand & Core Metrics */}
      <div
        className={`pointer-events-auto flex items-center gap-3 overflow-x-auto no-scrollbar rounded-xl border px-3 py-2 shadow-lg backdrop-blur-md transition-colors ${surface}`}
      >
        <button
          onClick={onOpenMenu}
          title="Menu Utama"
          className="font-display text-base font-extrabold tracking-tight whitespace-nowrap shrink-0 transition-opacity hover:opacity-75 sm:text-lg"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          NusaKota
        </button>

        <div className={`h-5 w-px shrink-0 ${divider}`} />

        {/* Treasury / Click opens Economy */}
        <button
          onClick={onOpenEconomy}
          title="Buka Anggaran & Pajak Kota"
          className={`group flex items-center gap-2 rounded-lg px-2 py-1 text-left transition-colors whitespace-nowrap shrink-0 ${
            night ? 'hover:bg-slate-800' : 'hover:bg-slate-100'
          }`}
        >
          <Wallet className="h-4 w-4 text-emerald-500 shrink-0" />
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono text-sm font-semibold tabular-nums">
              {formatMoney(city.money)}
            </span>
            <span
              className={`font-mono text-[11px] font-medium tabular-nums ${
                economy.netIncome >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
              }`}
              style={{
                color: economy.netIncome >= 0 ? (night ? '#34d399' : '#059669') : '#e11d48',
              }}
            >
              {economy.netIncome >= 0 ? '+' : ''}
              {formatMoney(economy.netIncome)}/bln
            </span>
          </div>
        </button>

        <div className={`hidden h-5 w-px shrink-0 sm:block ${divider}`} />

        {/* Population */}
        <div className="flex items-center gap-1.5 whitespace-nowrap shrink-0" title="Total Penduduk">
          <Users className={`h-4 w-4 shrink-0 ${night ? 'text-sky-400' : 'text-sky-600'}`} />
          <span className="font-mono text-sm font-semibold tabular-nums">
            {city.population}
          </span>
        </div>

        {/* Happiness */}
        <div className="hidden items-center gap-1.5 whitespace-nowrap shrink-0 md:flex" title="Kebahagiaan Warga">
          <Smile
            className="h-4 w-4 shrink-0"
            style={{
              color:
                city.happiness >= 75
                  ? '#10b981'
                  : city.happiness >= 55
                  ? '#f59e0b'
                  : '#ef4444',
            }}
          />
          <span className="font-mono text-sm font-semibold tabular-nums">
            {city.happiness}%
          </span>
        </div>

        <div className={`hidden h-5 w-px shrink-0 lg:block ${divider}`} />

        {/* Power */}
        <div
          className="hidden items-center gap-1.5 whitespace-nowrap shrink-0 lg:flex"
          title="Listrik (Terpakai / Kapasitas)"
        >
          <Zap
            className="h-4 w-4 shrink-0"
            style={{ color: powerShort ? '#ef4444' : '#eab308' }}
          />
          <span
            className="font-mono text-xs font-semibold tabular-nums"
            style={{ color: powerShort ? '#ef4444' : undefined }}
          >
            {economy.powerDemand}/{economy.powerCapacity}
          </span>
        </div>

        {/* Water */}
        <div
          className="hidden items-center gap-1.5 whitespace-nowrap shrink-0 lg:flex"
          title="Air Bersih (Terpakai / Kapasitas)"
        >
          <Droplets
            className="h-4 w-4 shrink-0"
            style={{ color: waterShort ? '#ef4444' : '#0ea5e9' }}
          />
          <span
            className="font-mono text-xs font-semibold tabular-nums"
            style={{ color: waterShort ? '#ef4444' : undefined }}
          >
            {economy.waterDemand}/{economy.waterCapacity}
          </span>
        </div>
      </div>

      {/* Right: Date, Speed & Utilities */}
      <div
        className={`pointer-events-auto flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 shadow-lg backdrop-blur-md transition-colors shrink-0 ${surface}`}
      >
        <span className={`hidden px-1.5 font-mono text-xs font-medium tabular-nums whitespace-nowrap xl:inline ${subtle}`}>
          {MONTH_NAMES_ID[city.month - 1]} {city.year}
        </span>

        <div className={`hidden h-4 w-px xl:block ${divider}`} />

        {/* Speed buttons */}
        <div className="flex items-center gap-0.5">
          {(
            [
              { s: 0, icon: Pause, label: 'Jeda' },
              { s: 1, icon: Play, label: '1x' },
              { s: 2, icon: FastForward, label: '2x' },
            ] as const
          ).map(({ s, icon: Icon, label }) => {
            const active = city.speed === s;
            return (
              <button
                key={s}
                onClick={() => onSetSpeed(s)}
                title={s === 0 ? 'Jeda Simulasi' : `Kecepatan ${label}`}
                aria-label={label}
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                  active
                    ? 'bg-sky-600 text-white shadow-sm'
                    : iconBtn
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}
          <button
            onClick={() => onSetSpeed(3)}
            title="Kecepatan 3x"
            className={`hidden h-8 px-2 items-center justify-center rounded-lg font-mono text-[11px] font-semibold transition-colors sm:flex ${
              city.speed === 3 ? 'bg-sky-600 text-white shadow-sm' : iconBtn
            }`}
          >
            3x
          </button>
        </div>

        <div className={`h-4 w-px ${divider}`} />

        <button
          onClick={onOpenEconomy}
          title="Anggaran & Pengelolaan Kota"
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${iconBtn}`}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>

        <button
          onClick={onToggleNight}
          title={night ? 'Ubah ke Siang' : 'Ubah ke Malam'}
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${iconBtn}`}
        >
          {night ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
        </button>

        <button
          onClick={onToggleMute}
          title={muted ? 'Nyalakan Suara' : 'Bisukan Suara'}
          className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${iconBtn}`}
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
}
