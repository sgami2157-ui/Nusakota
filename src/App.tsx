/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CityState,
  GameMode,
  MapPreset,
  SpeedLevel,
  ToastNotice,
  ToolType,
} from './game/types';
import { generateCity } from './game/mapGen';
import {
  getTile,
  hasSavedCity,
  loadCityFromStorage,
  recalculateCity,
  saveCityToStorage,
} from './game/simulation';
import { sound } from './game/audio';
import {
  CityStateAdapter,
  EngineDiagnostics,
  RendererKind,
} from './engine/adapters/CityStateAdapter';
import { GameHost } from './engine/GameHost';
import { TopHud } from './components/TopHud';
import { BuildToolbar } from './components/BuildToolbar';
import { TileInspector } from './components/TileInspector';
import { EconomyModal } from './components/EconomyModal';
import { TitleScreen } from './components/TitleScreen';
import { EngineDiagnosticsHud } from './components/EngineDiagnosticsHud';

function createInitialCity(preset: MapPreset = 'valley'): CityState {
  const c = generateCity(preset);
  recalculateCity(c);
  return c;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<GameHost | null>(null);
  const toastTimersRef = useRef<number[]>([]);

  // Single authoritative adapter (never duplicated across Phaser & React)
  const adapterRef = useRef<CityStateAdapter | null>(null);
  if (!adapterRef.current) {
    adapterRef.current = new CityStateAdapter(createInitialCity('valley'));
  }

  // UI state mirrors
  const [mode, setMode] = useState<GameMode>('TITLE_MENU');
  const [selectedPreset, setSelectedPreset] = useState<MapPreset>('valley');
  const [hasSave, setHasSave] = useState<boolean>(() => hasSavedCity());
  const [activeTool, setActiveTool] = useState<ToolType>('road');
  const [selectedTilePos, setSelectedTilePos] = useState<{ x: number; y: number } | null>(null);
  const [showEconomy, setShowEconomy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [diagnostics, setDiagnostics] = useState<EngineDiagnostics | null>(null);
  const [, setUiTick] = useState(0);
  const toastIdRef = useRef(1);

  const syncUi = useCallback(() => {
    setUiTick((t) => t + 1);
  }, []);

  const pushToast = useCallback(
    (title: string, message: string, tone: ToastNotice['tone'] = 'info') => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, title, message, tone }]);
      const timerId = window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
        toastTimersRef.current = toastTimersRef.current.filter((t) => t !== timerId);
      }, 3600);
      toastTimersRef.current.push(timerId);
    },
    []
  );

  // Clean up any pending toast timers on unmount
  useEffect(() => {
    return () => {
      for (const id of toastTimersRef.current) {
        window.clearTimeout(id);
      }
      toastTimersRef.current = [];
    };
  }, []);

  // Wire adapter callbacks to React UI & sound engine
  useEffect(() => {
    const adapter = adapterRef.current!;
    adapter.setEvents({
      onUiSync: syncUi,
      onToast: pushToast,
      onSaveChanged: (saved) => setHasSave(saved),
      onSelectTile: (pos) => setSelectedTilePos(pos),
      onSound: (kind) => {
        switch (kind) {
          case 'click':
            sound.playClick();
            break;
          case 'road':
            sound.playBuild(true);
            break;
          case 'build':
            sound.playBuild(false);
            break;
          case 'bulldoze':
            sound.playBulldoze();
            break;
          case 'upgrade':
            sound.playUpgrade();
            break;
          case 'milestone':
            sound.playMilestone();
            break;
          case 'coin':
            sound.playCoin();
            break;
          case 'error':
            sound.playError();
            break;
        }
      },
    });
  }, [pushToast, syncUi]);

  // Independent Phaser 4 / Canvas fallback lifecycle mount
  useEffect(() => {
    const container = mountRef.current;
    const adapter = adapterRef.current;
    if (!container || !adapter) return;

    const host = new GameHost({
      container,
      adapter,
      preferredRenderer: 'phaser',
      onDiagnostics: (diag) => {
        setDiagnostics(diag);
      },
    });
    hostRef.current = host;
    void host.mount('phaser');

    return () => {
      host.destroy();
      if (hostRef.current === host) {
        hostRef.current = null;
      }
    };
  }, []);

  // Keep adapter synced with React UI state
  useEffect(() => {
    adapterRef.current?.setActiveTool(activeTool);
  }, [activeTool]);

  useEffect(() => {
    adapterRef.current?.setMode(mode);
  }, [mode]);

  // Keyboard shortcuts (UI-level shortcuts; camera pan stays in GameHost/InputController)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (mode !== 'PLAYING') return;

      const adapter = adapterRef.current!;
      const k = e.key.toLowerCase();

      if (e.key === 'Escape') {
        if (showEconomy) setShowEconomy(false);
        else if (activeTool !== 'select') setActiveTool('select');
        else adapter.setSelectedTile(null);
      } else if (k === 'b') {
        setActiveTool('bulldoze');
        sound.playClick();
      } else if (e.key === ' ') {
        e.preventDefault();
        const nextSpeed: SpeedLevel = adapter.getCity().speed === 0 ? 1 : 0;
        adapter.setSpeed(nextSpeed);
        sound.playClick();
      } else if (e.key === '+' || e.key === '=') {
        hostRef.current?.camera.zoomBy(0.12);
      } else if (e.key === '-' || e.key === '_') {
        hostRef.current?.camera.zoomBy(-0.12);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTool, mode, showEconomy]);

  const handleSelectPreset = useCallback((preset: MapPreset) => {
    sound.playClick();
    setSelectedPreset(preset);
    adapterRef.current?.replaceCity(createInitialCity(preset), true);
  }, []);

  const handleStartNew = useCallback(() => {
    sound.unlock();
    sound.playMilestone();
    const adapter = adapterRef.current!;
    const fresh = createInitialCity(selectedPreset);
    adapter.replaceCity(fresh, true);
    adapter.setMode('PLAYING');
    setShowEconomy(false);
    setMode('PLAYING');
    hostRef.current?.recenter();
    const ok = saveCityToStorage(fresh);
    setHasSave(ok);
    pushToast(
      'Selamat Datang di NusaKota',
      'Mulai perluas jalan dan bangun zona hunian baru.',
      'success'
    );
  }, [pushToast, selectedPreset]);

  const handleNewCityFromModal = useCallback(
    (preset: MapPreset) => {
      sound.unlock();
      sound.playBuild();
      const adapter = adapterRef.current!;
      const fresh = createInitialCity(preset);
      adapter.replaceCity(fresh, true);
      setSelectedPreset(preset);
      setShowEconomy(false);
      hostRef.current?.recenter();
      const ok = saveCityToStorage(fresh);
      setHasSave(ok);
      pushToast(
        'Peta Baru Dibuat',
        `Kota dimulai di ${adapter.getPresetLabel(preset)}.`,
        'success'
      );
    },
    [pushToast]
  );

  const handleContinue = useCallback(() => {
    sound.unlock();
    sound.playClick();
    const saved = loadCityFromStorage();
    if (saved) {
      const adapter = adapterRef.current!;
      adapter.replaceCity(saved, true);
      adapter.setMode('PLAYING');
      setSelectedPreset(saved.mapPreset);
      setMode('PLAYING');
      hostRef.current?.recenter();
      pushToast(
        'Kota Dimuat',
        `Melanjutkan tahun ${saved.year} dengan ${saved.population} warga.`,
        'info'
      );
    } else {
      handleStartNew();
    }
  }, [handleStartNew, pushToast]);

  const handleSetSpeed = useCallback((speed: SpeedLevel) => {
    sound.playClick();
    adapterRef.current?.setSpeed(speed);
  }, []);

  const handleToggleNight = useCallback(() => {
    sound.playClick();
    adapterRef.current?.toggleNight();
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = !sound.muted;
    sound.muted = next;
    setMuted(next);
    if (!next) sound.playClick();
  }, []);

  const handleSetTaxRate = useCallback((rate: number) => {
    sound.playClick();
    adapterRef.current?.setTaxRate(rate);
  }, []);

  const handleSaveNow = useCallback(() => {
    sound.playClick();
    const ok = saveCityToStorage(adapterRef.current!.getCity());
    setHasSave(ok);
    pushToast(
      ok ? 'Kota Tersimpan' : 'Gagal Menyimpan',
      ok ? 'Progres tersimpan di penyimpanan lokal browser.' : 'Browser menolak penyimpanan lokal.',
      ok ? 'success' : 'warning'
    );
  }, [pushToast]);

  const handleExportJson = useCallback(() => {
    sound.playClick();
    const city = adapterRef.current!.getCity();
    const data = JSON.stringify(city, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nusakota-${city.mapPreset}-y${city.year}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Data Diekspor', 'File kota JSON berhasil diunduh.', 'success');
  }, [pushToast]);

  const handleImportJson = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as CityState;
          if (!parsed || !Array.isArray(parsed.tiles) || typeof parsed.money !== 'number') {
            throw new Error('Invalid file');
          }
          adapterRef.current!.replaceCity(parsed, true);
          const ok = saveCityToStorage(parsed);
          setHasSave(ok);
          setShowEconomy(false);
          sound.playMilestone();
          pushToast('Kota Berhasil Dimuat', `File "${file.name}" siap dimainkan.`, 'success');
        } catch {
          sound.playError();
          pushToast('File Tidak Valid', 'Pastikan file berasal dari ekspor NusaKota JSON.', 'warning');
        }
      };
      reader.readAsText(file);
    },
    [pushToast]
  );

  const handleDemolish = useCallback((gx: number, gy: number) => {
    adapterRef.current?.demolishAt(gx, gy);
  }, []);

  const handleSwitchRenderer = useCallback((next: RendererKind) => {
    void hostRef.current?.switchRenderer(next);
  }, []);

  const city = adapterRef.current!.getCity();
  const inspectedTile =
    selectedTilePos && getTile(city, selectedTilePos.x, selectedTilePos.y);

  return (
    <main className="relative h-screen w-screen overflow-hidden">
      {/* Dedicated Phaser 4 / Canvas 2D Fallback mount surface */}
      <div
        ref={mountRef}
        className={`absolute inset-0 h-full w-full touch-none ${
          activeTool === 'select'
            ? 'cursor-default'
            : activeTool === 'bulldoze'
            ? 'cursor-crosshair'
            : 'cursor-pointer'
        }`}
      />

      {mode === 'TITLE_MENU' && (
        <TitleScreen
          selectedPreset={selectedPreset}
          hasSave={hasSave}
          onSelectPreset={handleSelectPreset}
          onStartNew={handleStartNew}
          onContinue={handleContinue}
        />
      )}

      {mode === 'PLAYING' && (
        <>
          <TopHud
            city={city}
            muted={muted}
            onSetSpeed={handleSetSpeed}
            onToggleNight={handleToggleNight}
            onToggleMute={handleToggleMute}
            onOpenEconomy={() => {
              sound.playClick();
              setShowEconomy(true);
            }}
            onOpenMenu={() => {
              sound.playClick();
              const ok = saveCityToStorage(city);
              setHasSave(ok);
              setShowEconomy(false);
              setMode('TITLE_MENU');
            }}
          />

          {inspectedTile && (
            <TileInspector
              city={city}
              tile={inspectedTile}
              onClose={() => adapterRef.current?.setSelectedTile(null)}
              onDemolish={handleDemolish}
            />
          )}

          <BuildToolbar
            activeTool={activeTool}
            money={city.money}
            isNight={city.isNight}
            onSelectTool={(t) => {
              sound.playClick();
              setActiveTool(t);
            }}
            onZoomIn={() => hostRef.current?.camera.zoomBy(0.14)}
            onZoomOut={() => hostRef.current?.camera.zoomBy(-0.14)}
            onRecenter={() => hostRef.current?.recenter()}
          />

          {showEconomy && (
            <EconomyModal
              city={city}
              onClose={() => setShowEconomy(false)}
              onSetTaxRate={handleSetTaxRate}
              onSaveNow={handleSaveNow}
              onExportJson={handleExportJson}
              onImportJson={handleImportJson}
              onNewCity={handleNewCityFromModal}
            />
          )}
        </>
      )}

      <EngineDiagnosticsHud
        diagnostics={diagnostics}
        onSwitchRenderer={handleSwitchRenderer}
      />

      {/* Subtle Toast Notifications */}
      <div className="pointer-events-none fixed top-18 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`rounded-xl border px-4 py-2 text-center shadow-lg backdrop-blur-md transition-all ${
              toast.tone === 'success'
                ? 'border-emerald-300/80 bg-emerald-50/95 text-emerald-950'
                : toast.tone === 'warning'
                ? 'border-amber-300/80 bg-amber-50/95 text-amber-950'
                : city.isNight
                ? 'border-slate-700 bg-slate-900/92 text-slate-100'
                : 'border-slate-200 bg-white/95 text-slate-900'
            }`}
          >
            <div className="text-xs font-bold">{toast.title}</div>
            <div className="text-[11px] opacity-80">{toast.message}</div>
          </div>
        ))}
      </div>
    </main>
  );
}
