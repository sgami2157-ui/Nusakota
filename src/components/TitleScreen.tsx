import { Play, Sparkles } from 'lucide-react';
import { MAP_PRESETS, MapPreset } from '../game/types';

interface TitleScreenProps {
  selectedPreset: MapPreset;
  hasSave: boolean;
  onSelectPreset: (preset: MapPreset) => void;
  onStartNew: () => void;
  onContinue: () => void;
}

export function TitleScreen({
  selectedPreset,
  hasSave,
  onSelectPreset,
  onStartNew,
  onContinue,
}: TitleScreenProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-3xl border border-white/70 bg-white/88 p-7 shadow-2xl shadow-slate-900/20 backdrop-blur-xl">
        <p className="text-xs font-semibold tracking-wide text-sky-700">
          Simulasi Kota Isometrik
        </p>
        <h1
          className="mt-1 font-display text-4xl font-extrabold tracking-tight text-slate-900"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          NusaKota
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Rancang jalan, tata zona hunian dan bisnis, kelola listrik serta air bersih, dan kembangkan kotamu menjadi metropolis mandiri.
        </p>

        {/* Map selection */}
        <div className="mt-5">
          <p className="text-xs font-semibold text-slate-700">Pilih Peta Awal</p>
          <div className="mt-2 space-y-1.5">
            {MAP_PRESETS.map((preset) => {
              const active = selectedPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  onClick={() => onSelectPreset(preset.id)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                    active
                      ? 'border-sky-500 bg-sky-50/90 text-slate-900'
                      : 'border-slate-200 bg-white/70 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="text-sm font-bold">{preset.name}</div>
                    <div className="text-[11px] text-slate-500">{preset.subtitle}</div>
                  </div>
                  <div
                    className={`h-4 w-4 rounded-full border-2 transition-colors ${
                      active ? 'border-sky-600 bg-sky-600' : 'border-slate-300'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Actions */}
        <div className="mt-6 flex flex-col gap-2.5">
          {hasSave && (
            <button
              onClick={onContinue}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-5 py-3 text-sm font-bold text-white shadow-md shadow-sky-600/20 transition-colors hover:bg-sky-700"
            >
              <Play className="h-4 w-4 fill-current" />
              Lanjutkan Kota Tersimpan
            </button>
          )}
          <button
            onClick={onStartNew}
            className={`flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold transition-colors ${
              hasSave
                ? 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                : 'bg-sky-600 text-white shadow-md shadow-sky-600/20 hover:bg-sky-700'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            Mulai Kota Baru
          </button>
        </div>

        <p className="mt-4 text-center text-[11px] text-slate-500">
          Otomatis tersimpan di browser · Dapat diekspor ke JSON
        </p>
      </div>
    </div>
  );
}
