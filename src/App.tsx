/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BUILDING_CATALOG,
  CityState,
  FloatingText,
  GameMode,
  MapPreset,
  Particle,
  SpeedLevel,
  ToastNotice,
  ToolType,
  Vehicle,
} from './game/types';
import { generateCity } from './game/mapGen';
import {
  advanceMonth,
  canPlaceBuilding,
  formatMoney,
  getTile,
  hasSavedCity,
  loadCityFromStorage,
  recalculateCity,
  saveCityToStorage,
  updateVehicles,
} from './game/simulation';
import { Camera, renderCityCanvas, screenToGrid } from './game/renderer';
import { sound } from './game/audio';
import { TopHud } from './components/TopHud';
import { BuildToolbar } from './components/BuildToolbar';
import { TileInspector } from './components/TileInspector';
import { EconomyModal } from './components/EconomyModal';
import { TitleScreen } from './components/TitleScreen';

function createInitialCity(preset: MapPreset = 'valley'): CityState {
  const c = generateCity(preset);
  recalculateCity(c);
  return c;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Core simulation lives in ref for smooth 60 FPS loop
  const cityRef = useRef<CityState>(createInitialCity('valley'));
  const cameraRef = useRef<Camera>({ x: 0, y: 12, zoom: 1.0 });
  const vehiclesRef = useRef<Vehicle[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const floatingTextsRef = useRef<FloatingText[]>([]);
  const hoverTileRef = useRef<{ x: number; y: number } | null>(null);
  const selectedTileRef = useRef<{ x: number; y: number } | null>(null);
  const activeToolRef = useRef<ToolType>('road');
  const modeRef = useRef<GameMode>('TITLE_MENU');

  const idCounterRef = useRef(1);
  const keysDownRef = useRef<Set<string>>(new Set());
  const monthTimerRef = useRef(0);
  const smokeTimerRef = useRef(0);
  const dragPaintRef = useRef(false);
  const dragPanRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });
  const lastPaintKeyRef = useRef<string | null>(null);

  // UI state mirrors
  const [mode, setMode] = useState<GameMode>('TITLE_MENU');
  const [selectedPreset, setSelectedPreset] = useState<MapPreset>('valley');
  const [hasSave, setHasSave] = useState<boolean>(() => hasSavedCity());
  const [activeTool, setActiveTool] = useState<ToolType>('road');
  const [selectedTilePos, setSelectedTilePos] = useState<{ x: number; y: number } | null>(null);
  const [showEconomy, setShowEconomy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [, setUiTick] = useState(0);

  const syncUi = useCallback(() => {
    setUiTick((t) => t + 1);
  }, []);

  useEffect(() => {
    activeToolRef.current = activeTool;
  }, [activeTool]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    selectedTileRef.current = selectedTilePos;
  }, [selectedTilePos]);

  const pushToast = useCallback(
    (title: string, message: string, tone: ToastNotice['tone'] = 'info') => {
      const id = idCounterRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, title, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3600);
    },
    []
  );

  const spawnBurst = useCallback(
    (
      gx: number,
      gy: number,
      kind: Particle['kind'],
      color: string,
      count = 8,
      baseZ = 4
    ) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
        const speed = kind === 'smoke' ? 0.15 : 0.4 + Math.random() * 0.8;
        particlesRef.current.push({
          id: idCounterRef.current++,
          worldX: gx + (Math.random() - 0.5) * 0.35,
          worldY: gy + (Math.random() - 0.5) * 0.35,
          z: baseZ + Math.random() * 6,
          vx: Math.cos(angle) * speed * (kind === 'smoke' ? 0.3 : 1),
          vy: Math.sin(angle) * speed * (kind === 'smoke' ? 0.3 : 1),
          vz: kind === 'smoke' ? 18 + Math.random() * 10 : 28 + Math.random() * 24,
          size: kind === 'smoke' ? 4 + Math.random() * 4 : 2.2 + Math.random() * 2.2,
          alpha: kind === 'smoke' ? 0.55 : 0.9,
          life: 0,
          maxLife: kind === 'smoke' ? 1.8 + Math.random() * 0.8 : 0.55 + Math.random() * 0.25,
          color,
          kind,
        });
      }
    },
    []
  );

  const spawnFloatingText = useCallback((gx: number, gy: number, text: string, color: string, z = 22) => {
    floatingTextsRef.current.push({
      id: idCounterRef.current++,
      worldX: gx,
      worldY: gy,
      z,
      text,
      color,
      life: 0,
      maxLife: 1.25,
    });
  }, []);

  const recenterCamera = useCallback(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const fitZoom = Math.min(1.08, Math.max(0.58, Math.min(w / 1280, h / 720)));
    cameraRef.current = { x: 0, y: 10, zoom: fitZoom };
  }, []);

  // Fit camera nicely on initial mount
  useEffect(() => {
    recenterCamera();
  }, [recenterCamera]);

  const applyToolAt = useCallback(
    (gx: number, gy: number, isDrag = false) => {
      const city = cityRef.current;
      const tool = activeToolRef.current;
      const tile = getTile(city, gx, gy);
      if (!tile) return;

      if (tool === 'select') {
        if (!isDrag) {
          sound.playClick();
          setSelectedTilePos({ x: gx, y: gy });
        }
        return;
      }

      if (tool === 'bulldoze') {
        if (tile.building) {
          const def = BUILDING_CATALOG[tile.building];
          const refund = Math.round(def.cost * 0.5);
          tile.building = null;
          tile.level = 1;
          tile.upgradeProgress = 0;
          city.money += refund;
          recalculateCity(city);
          sound.playBulldoze();
          spawnBurst(gx, gy, 'dust', '#d6ccc2', 10, 8);
          spawnFloatingText(gx, gy, `+${formatMoney(refund)}`, '#10b981', 18);
          syncUi();
        } else if (tile.terrain === 'forest' || tile.terrain === 'rock') {
          tile.terrain = 'grass';
          sound.playBulldoze();
          spawnBurst(gx, gy, 'dust', '#a3b18a', 7, 6);
          syncUi();
        }
        return;
      }

      // Build tool
      const check = canPlaceBuilding(city, gx, gy, tool);
      if (!check.ok) {
        if (!isDrag && check.reason) {
          sound.playError();
          pushToast('Tidak Bisa Dibangun', check.reason, 'warning');
        }
        return;
      }

      const def = BUILDING_CATALOG[tool];
      tile.building = tool;
      tile.level = 1;
      tile.upgradeProgress = 0;
      tile.builtAt = performance.now();
      city.money -= def.cost;
      recalculateCity(city);

      sound.playBuild(tool === 'road');
      spawnBurst(gx, gy, 'dust', tool === 'road' ? '#cbd5e1' : '#f1f5f9', 8, 6);
      spawnFloatingText(gx, gy, `-${formatMoney(def.cost)}`, '#e11d48', 20);
      syncUi();
    },
    [pushToast, spawnBurst, spawnFloatingText, syncUi]
  );

  const handleDemolish = useCallback(
    (gx: number, gy: number) => {
      const city = cityRef.current;
      const tile = getTile(city, gx, gy);
      if (!tile || !tile.building) return;
      const refund = Math.round(BUILDING_CATALOG[tile.building].cost * 0.5);
      tile.building = null;
      tile.level = 1;
      tile.upgradeProgress = 0;
      city.money += refund;
      recalculateCity(city);
      sound.playBulldoze();
      spawnBurst(gx, gy, 'dust', '#d6ccc2', 12, 8);
      spawnFloatingText(gx, gy, `+${formatMoney(refund)}`, '#10b981', 18);
      syncUi();
    },
    [spawnBurst, spawnFloatingText, syncUi]
  );

  // Switch map preview live on title screen
  const handleSelectPreset = useCallback(
    (preset: MapPreset) => {
      sound.playClick();
      setSelectedPreset(preset);
      cityRef.current = createInitialCity(preset);
      vehiclesRef.current = [];
      particlesRef.current = [];
      floatingTextsRef.current = [];
      setSelectedTilePos(null);
      syncUi();
    },
    [syncUi]
  );

  const handleStartNew = useCallback(() => {
    sound.unlock();
    sound.playMilestone();
    cityRef.current = createInitialCity(selectedPreset);
    vehiclesRef.current = [];
    particlesRef.current = [];
    floatingTextsRef.current = [];
    setSelectedTilePos(null);
    setShowEconomy(false);
    setMode('PLAYING');
    recenterCamera();
    saveCityToStorage(cityRef.current);
    setHasSave(true);
    pushToast('Selamat Datang di NusaKota', 'Mulai perluas jalan dan bangun zona hunian baru.', 'success');
    syncUi();
  }, [pushToast, recenterCamera, selectedPreset, syncUi]);

  const handleNewCityFromModal = useCallback(
    (preset: MapPreset) => {
      sound.unlock();
      sound.playBuild();
      cityRef.current = createInitialCity(preset);
      vehiclesRef.current = [];
      particlesRef.current = [];
      floatingTextsRef.current = [];
      setSelectedPreset(preset);
      setSelectedTilePos(null);
      setShowEconomy(false);
      recenterCamera();
      saveCityToStorage(cityRef.current);
      setHasSave(true);
      pushToast('Peta Baru Dibuat', `Kota dimulai di ${preset === 'valley' ? 'Lembah Hijau' : preset === 'bay' ? 'Teluk Kembar' : 'Pulau Tengah'}.`, 'success');
      syncUi();
    },
    [pushToast, recenterCamera, syncUi]
  );

  const handleContinue = useCallback(() => {
    sound.unlock();
    sound.playClick();
    const saved = loadCityFromStorage();
    if (saved) {
      cityRef.current = saved;
      setSelectedPreset(saved.mapPreset);
      vehiclesRef.current = [];
      particlesRef.current = [];
      floatingTextsRef.current = [];
      setSelectedTilePos(null);
      setMode('PLAYING');
      recenterCamera();
      pushToast('Kota Dimuat', `Melanjutkan tahun ${saved.year} dengan ${saved.population} warga.`, 'info');
      syncUi();
    } else {
      handleStartNew();
    }
  }, [handleStartNew, pushToast, recenterCamera, syncUi]);

  const handleSetSpeed = useCallback(
    (speed: SpeedLevel) => {
      sound.playClick();
      cityRef.current.speed = speed;
      syncUi();
    },
    [syncUi]
  );

  const handleToggleNight = useCallback(() => {
    sound.playClick();
    cityRef.current.isNight = !cityRef.current.isNight;
    syncUi();
  }, [syncUi]);

  const handleToggleMute = useCallback(() => {
    const next = !sound.muted;
    sound.muted = next;
    setMuted(next);
    if (!next) sound.playClick();
  }, []);

  const handleSetTaxRate = useCallback(
    (rate: number) => {
      sound.playClick();
      cityRef.current.taxRate = rate;
      recalculateCity(cityRef.current);
      saveCityToStorage(cityRef.current);
      syncUi();
    },
    [syncUi]
  );

  const handleSaveNow = useCallback(() => {
    sound.playClick();
    const ok = saveCityToStorage(cityRef.current);
    setHasSave(ok);
    pushToast(
      ok ? 'Kota Tersimpan' : 'Gagal Menyimpan',
      ok ? 'Progres tersimpan di penyimpanan lokal browser.' : 'Browser menolak penyimpanan lokal.',
      ok ? 'success' : 'warning'
    );
  }, [pushToast]);

  const handleExportJson = useCallback(() => {
    sound.playClick();
    const data = JSON.stringify(cityRef.current, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nusakota-${cityRef.current.mapPreset}-y${cityRef.current.year}.json`;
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
          recalculateCity(parsed);
          cityRef.current = parsed;
          vehiclesRef.current = [];
          particlesRef.current = [];
          floatingTextsRef.current = [];
          saveCityToStorage(parsed);
          setHasSave(true);
          setSelectedTilePos(null);
          setShowEconomy(false);
          sound.playMilestone();
          pushToast('Kota Berhasil Dimuat', `File "${file.name}" siap dimainkan.`, 'success');
          syncUi();
        } catch {
          sound.playError();
          pushToast('File Tidak Valid', 'Pastikan file berasal dari ekspor NusaKota JSON.', 'warning');
        }
      };
      reader.readAsText(file);
    },
    [pushToast, syncUi]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();
      keysDownRef.current.add(k);

      if (modeRef.current !== 'PLAYING') return;

      if (e.key === 'Escape') {
        if (showEconomy) setShowEconomy(false);
        else if (activeToolRef.current !== 'select') setActiveTool('select');
        else setSelectedTilePos(null);
      } else if (k === 'b') {
        setActiveTool('bulldoze');
        sound.playClick();
      } else if (e.key === ' ') {
        e.preventDefault();
        cityRef.current.speed = cityRef.current.speed === 0 ? 1 : 0;
        sound.playClick();
        syncUi();
      } else if (e.key === '+' || e.key === '=') {
        cameraRef.current.zoom = Math.min(1.75, cameraRef.current.zoom + 0.12);
      } else if (e.key === '-' || e.key === '_') {
        cameraRef.current.zoom = Math.max(0.5, cameraRef.current.zoom - 0.12);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysDownRef.current.delete(e.key.toLowerCase());
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [showEconomy, syncUi]);

  // Main 60 FPS animation & simulation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;

    const handleResize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    const frame = (ts: number) => {
      const rawDt = (ts - lastTs) / 1000;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      lastTs = ts;
      elapsed += dt;

      const city = cityRef.current;
      const cam = cameraRef.current;

      // Gentle camera pan via WASD / arrows
      if (modeRef.current === 'PLAYING') {
        const panSpeed = 320 / cam.zoom;
        const keys = keysDownRef.current;
        if (keys.has('arrowleft') || keys.has('a')) cam.x += panSpeed * dt;
        if (keys.has('arrowright') || keys.has('d')) cam.x -= panSpeed * dt;
        if (keys.has('arrowup') || keys.has('w')) cam.y += panSpeed * dt;
        if (keys.has('arrowdown') || keys.has('s')) cam.y -= panSpeed * dt;
        cam.x = Math.max(-520, Math.min(520, cam.x));
        cam.y = Math.max(-340, Math.min(340, cam.y));
      } else {
        // Gentle scenic diorama drift on title screen
        cam.x = Math.sin(elapsed * 0.22) * 28;
        cam.y = 14 + Math.cos(elapsed * 0.16) * 10;
      }

      // Monthly simulation tick
      if (modeRef.current === 'PLAYING' && city.speed > 0) {
        const interval = city.speed === 1 ? 4.5 : city.speed === 2 ? 2.2 : 1.05;
        monthTimerRef.current += dt;
        if (monthTimerRef.current >= interval) {
          monthTimerRef.current -= interval;
          const res = advanceMonth(city);

          if (res.netIncome > 0) {
            sound.playCoin();
          }
          for (const up of res.upgradedTiles) {
            sound.playUpgrade();
            spawnBurst(up.x, up.y, 'sparkle', '#fde047', 10, 26);
            spawnFloatingText(up.x, up.y, `Lv. ${up.level}!`, '#0ea5e9', 36);
          }
          for (const ms of res.unlockedMilestones) {
            sound.playMilestone();
            pushToast(
              `Pencapaian: ${ms.name}`,
              `Penduduk mencapai ${ms.popRequired} jiwa! Bonus +${formatMoney(ms.reward)}.`,
              'success'
            );
          }

          saveCityToStorage(city);
          setHasSave(true);
          syncUi();
        }
      }

      // Ambient factory / coal smoke puffs
      smokeTimerRef.current += dt;
      if (smokeTimerRef.current >= 0.45) {
        smokeTimerRef.current = 0;
        for (let y = 0; y < city.size; y++) {
          for (let x = 0; x < city.size; x++) {
            const t = city.tiles[y][x];
            if ((t.building === 'industrial' || t.building === 'coal_power') && Math.random() < 0.35) {
              particlesRef.current.push({
                id: idCounterRef.current++,
                worldX: x + 0.18,
                worldY: y - 0.15,
                z: t.building === 'coal_power' ? 42 : 34 + t.level * 5,
                vx: 0.14 + Math.random() * 0.08,
                vy: -0.06,
                vz: 14 + Math.random() * 8,
                size: 3.5 + Math.random() * 3,
                alpha: city.isNight ? 0.28 : 0.42,
                life: 0,
                maxLife: 2.1,
                color: t.building === 'coal_power' ? '#e2e8f0' : '#94a3b8',
                kind: 'smoke',
              });
            }
          }
        }
      }

      // Update animated vehicles
      updateVehicles(city, vehiclesRef.current, dt);

      // Update particles
      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const p = particlesRef.current[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          particlesRef.current.splice(i, 1);
          continue;
        }
        p.worldX += p.vx * dt;
        p.worldY += p.vy * dt;
        p.z += p.vz * dt;
        if (p.kind === 'dust' || p.kind === 'sparkle') {
          p.vz -= 52 * dt;
        } else if (p.kind === 'smoke') {
          p.size += dt * 3.2;
        }
      }

      // Update floating texts
      for (let i = floatingTextsRef.current.length - 1; i >= 0; i--) {
        const ft = floatingTextsRef.current[i];
        ft.life += dt;
        ft.z += dt * 26;
        if (ft.life >= ft.maxLife) {
          floatingTextsRef.current.splice(i, 1);
        }
      }

      // Render world
      renderCityCanvas(ctx, window.innerWidth, window.innerHeight, {
        city,
        camera: cam,
        hoverTile: modeRef.current === 'PLAYING' ? hoverTileRef.current : null,
        selectedTile: modeRef.current === 'PLAYING' ? selectedTileRef.current : null,
        activeTool: activeToolRef.current,
        vehicles: vehiclesRef.current,
        particles: particlesRef.current,
        floatingTexts: floatingTextsRef.current,
        time: elapsed,
        nowMs: ts,
      });

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [pushToast, spawnBurst, spawnFloatingText, syncUi]);

  // Pointer handlers on canvas
  const getTileFromEvent = (clientX: number, clientY: number) => {
    return screenToGrid(
      clientX,
      clientY,
      window.innerWidth,
      window.innerHeight,
      cameraRef.current,
      cityRef.current.size
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'PLAYING') return;
    sound.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);

    // Right click, middle click, or Shift+click pans camera
    if (e.button === 1 || e.button === 2 || e.shiftKey) {
      dragPanRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
      return;
    }

    if (e.button === 0) {
      dragPaintRef.current = true;
      const hit = getTileFromEvent(e.clientX, e.clientY);
      if (hit) {
        const key = `${hit.x},${hit.y}`;
        lastPaintKeyRef.current = key;
        applyToolAt(hit.x, hit.y, false);
      } else {
        // Clicking empty sky starts gentle camera pan
        dragPanRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
        setSelectedTilePos(null);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'PLAYING') return;
    const cam = cameraRef.current;

    if (dragPanRef.current.active) {
      const dx = (e.clientX - dragPanRef.current.lastX) / cam.zoom;
      const dy = (e.clientY - dragPanRef.current.lastY) / cam.zoom;
      cam.x = Math.max(-520, Math.min(520, cam.x + dx));
      cam.y = Math.max(-340, Math.min(340, cam.y + dy));
      dragPanRef.current.lastX = e.clientX;
      dragPanRef.current.lastY = e.clientY;
      return;
    }

    const hit = getTileFromEvent(e.clientX, e.clientY);
    hoverTileRef.current = hit;

    if (dragPaintRef.current && hit && activeToolRef.current !== 'select') {
      const key = `${hit.x},${hit.y}`;
      if (key !== lastPaintKeyRef.current) {
        lastPaintKeyRef.current = key;
        applyToolAt(hit.x, hit.y, true);
      }
    }
  };

  const handlePointerUp = () => {
    dragPaintRef.current = false;
    dragPanRef.current.active = false;
    lastPaintKeyRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (mode !== 'PLAYING') return;
    const delta = e.deltaY > 0 ? -0.09 : 0.09;
    cameraRef.current.zoom = Math.max(0.5, Math.min(1.75, cameraRef.current.zoom + delta));
  };

  const city = cityRef.current;
  const inspectedTile =
    selectedTilePos && getTile(city, selectedTilePos.x, selectedTilePos.y);

  return (
    <main className="relative h-screen w-screen overflow-hidden">
      <canvas
        ref={canvasRef}
        className={`block h-full w-full touch-none ${
          activeTool === 'select'
            ? 'cursor-default'
            : activeTool === 'bulldoze'
            ? 'cursor-crosshair'
            : 'cursor-pointer'
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          hoverTileRef.current = null;
        }}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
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
              saveCityToStorage(city);
              setHasSave(true);
              setShowEconomy(false);
              setMode('TITLE_MENU');
            }}
          />

          {inspectedTile && (
            <TileInspector
              city={city}
              tile={inspectedTile}
              onClose={() => setSelectedTilePos(null)}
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
              if (t !== 'select') setSelectedTilePos(null);
            }}
            onZoomIn={() => {
              cameraRef.current.zoom = Math.min(1.75, cameraRef.current.zoom + 0.14);
            }}
            onZoomOut={() => {
              cameraRef.current.zoom = Math.max(0.5, cameraRef.current.zoom - 0.14);
            }}
            onRecenter={recenterCamera}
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
