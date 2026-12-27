import { useRef } from 'react';
import { Award, Download, RotateCcw, Save, Upload, X } from 'lucide-react';
import { CityState, MAP_PRESETS, MapPreset, MILESTONES } from '../game/types';
import { formatMoney } from '../game/simulation';

interface EconomyModalProps {
  city: CityState;
  onClose: () => void;
  onSetTaxRate: (rate: number) => void;
  onSaveNow: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onNewCity: (preset: MapPreset) => void;
}

export function EconomyModal({
  city,
  onClose,
  onSetTaxRate,
  onSaveNow,
  onExportJson,
  onImportJson,
  onNewCity,
}: EconomyModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { economy } = city;
  const night = city.isNight;

  const panel = night
    ? 'bg-slate-900 text-slate-100 border-slate-700'
    : 'bg-white text-slate-900 border-slate-200';
  const subtle = night ? 'text-slate-400' : 'text-slate-500';
  const divider = night ? 'border-slate-800' : 'border-slate-100';

  const taxOptions = [
    { rate: 6, label: 'Rendah 6%', note: '+10% Bahagia' },
    { rate: 9, label: 'Normal 9%', note: 'Seimbang' },
    { rate: 13, label: 'Tinggi 13%', note: '-14% Bahagia' },
  ];

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-xl max-h-[88vh] overflow-y-auto rounded-2xl border p-5 shadow-2xl ${panel}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>
              Anggaran & Pengelolaan Kota
            </h2>
            <p className={`mt-0.5 text-xs ${subtle}`}>
              Atur pajak, pantau pendapatan bulanan, dan simpan progres kotamu.
            </p>
          </div>
          <button
            onClick={onClose}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              night ? 'hover:bg-slate-800 text-slate-400' : 'hover:bg-slate-100 text-slate-500'
            }`}
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tax Rate */}
        <section className={`mt-5 border-t pt-4 ${divider}`}>
          <h3 className="text-sm font-semibold">Tarif Pajak Kota</h3>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {taxOptions.map((opt) => {
              const active = city.taxRate === opt.rate;
              return (
                <button
                  key={opt.rate}
                  onClick={() => onSetTaxRate(opt.rate)}
                  className={`rounded-xl border px-3 py-2.5 text-left transition-all ${
                    active
                      ? 'border-sky-500 bg-sky-500/10'
                      : night
                      ? 'border-slate-700 hover:bg-slate-800'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold">{opt.label}</div>
                  <div className={`mt-0.5 text-[11px] ${subtle}`}>{opt.note}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Budget Breakdown */}
        <section className={`mt-5 border-t pt-4 ${divider}`}>
          <h3 className="text-sm font-semibold">Rincian Anggaran Bulanan</h3>
          <div className="mt-2.5 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className={subtle}>Pajak Hunian</span>
              <span className="font-mono font-semibold text-emerald-500 tabular-nums">
                +{formatMoney(economy.resTax)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className={subtle}>Pajak Bisnis</span>
              <span className="font-mono font-semibold text-emerald-500 tabular-nums">
                +{formatMoney(economy.comTax)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className={subtle}>Pajak Industri</span>
              <span className="font-mono font-semibold text-emerald-500 tabular-nums">
                +{formatMoney(economy.indTax)}
              </span>
            </div>
            <div className={`flex justify-between border-t pt-2 ${divider}`}>
              <span className={subtle}>Biaya Perawatan & Utilitas</span>
              <span className="font-mono font-semibold text-rose-500 tabular-nums">
                -{formatMoney(economy.totalUpkeep)}
              </span>
            </div>
            <div className={`flex justify-between border-t pt-2 font-bold ${divider}`}>
              <span>Arus Kas Bersih</span>
              <span
                className="font-mono tabular-nums"
                style={{ color: economy.netIncome >= 0 ? '#10b981' : '#e11d48' }}
              >
                {economy.netIncome >= 0 ? '+' : ''}
                {formatMoney(economy.netIncome)}/bln
              </span>
            </div>
          </div>
        </section>

        {/* Milestones */}
        <section className={`mt-5 border-t pt-4 ${divider}`}>
          <div className="flex items-center gap-1.5">
            <Award className="h-4 w-4 text-amber-500" />
            <h3 className="text-sm font-semibold">Target Pencapaian Kota</h3>
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {MILESTONES.map((ms) => {
              const done = city.unlockedMilestones.includes(ms.id);
              return (
                <div
                  key={ms.id}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                    done
                      ? night
                        ? 'border-emerald-700/60 bg-emerald-950/30'
                        : 'border-emerald-200 bg-emerald-50/70'
                      : night
                      ? 'border-slate-800 bg-slate-800/40'
                      : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div>
                    <div className="font-semibold">{ms.name}</div>
                    <div className={`font-mono text-[11px] tabular-nums ${subtle}`}>
                      {ms.popRequired} warga · +{formatMoney(ms.reward)}
                    </div>
                  </div>
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: done ? '#10b981' : night ? '#94a3b8' : '#64748b' }}
                  >
                    {done ? 'Tercapai' : 'Proses'}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Save / Export / Import */}
        <section className={`mt-5 border-t pt-4 ${divider}`}>
          <h3 className="text-sm font-semibold">Penyimpanan & Data Kota</h3>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              onClick={onSaveNow}
              className="flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700"
            >
              <Save className="h-3.5 w-3.5" />
              Simpan Lokal
            </button>
            <button
              onClick={onExportJson}
              className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                night ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor JSON
            </button>
            <button
              onClick={() => fileRef.current?.click()}
              className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                night ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              Impor JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportJson(file);
                e.target.value = '';
              }}
            />
          </div>
        </section>

        {/* Start New Map */}
        <section className={`mt-5 border-t pt-4 ${divider}`}>
          <div className="flex items-center gap-1.5">
            <RotateCcw className="h-4 w-4 text-slate-400" />
            <h3 className="text-sm font-semibold">Mulai Peta Baru</h3>
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {MAP_PRESETS.map((preset) => (
              <button
                key={preset.id}
                onClick={() => onNewCity(preset.id)}
                className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  night ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold">{preset.name}</div>
                <div className={`mt-0.5 text-[11px] leading-snug ${subtle}`}>{preset.subtitle}</div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
