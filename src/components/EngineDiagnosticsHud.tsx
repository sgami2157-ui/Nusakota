import { EngineDiagnostics, RendererKind } from '../engine/adapters/CityStateAdapter';

interface EngineDiagnosticsHudProps {
  diagnostics: EngineDiagnostics | null;
  onSwitchRenderer: (next: RendererKind) => void;
}

/**
 * Development-mode diagnostics overlay.
 * Renders only when import.meta.env.DEV is true so production UI stays uncluttered.
 */
export function EngineDiagnosticsHud({
  diagnostics,
  onSwitchRenderer,
}: EngineDiagnosticsHudProps) {
  if (!import.meta.env.DEV || !diagnostics) return null;

  const isPhaser = diagnostics.renderer === 'phaser';

  return (
    <div className="pointer-events-auto fixed bottom-24 left-3 z-30 hidden rounded-xl border border-slate-700/70 bg-slate-950/82 px-3 py-2 font-mono text-[10px] leading-snug text-slate-200 shadow-lg backdrop-blur-md sm:block">
      <div className="flex items-center justify-between gap-3 font-semibold text-slate-100">
        <span>{isPhaser ? 'Phaser 4.3' : 'Canvas 2D Fallback'}</span>
        <span className="text-sky-400">{diagnostics.status}</span>
      </div>
      <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-slate-300 tabular-nums">
        <span>FPS: {diagnostics.fps}</span>
        <span>Frame: {diagnostics.frameTimeMs}ms</span>
        <span>Scene: {diagnostics.activeScene}</span>
        <span>Entities: {diagnostics.entityCount}</span>
        <span>Sprites: {diagnostics.activeSprites}</span>
        <span>Textures: {diagnostics.textureCount}</span>
        <span>TexMem: {diagnostics.textureMemoryMB}MB</span>
        <span>Bake: {diagnostics.assetLoadMs}ms</span>
        <span>DPR: {diagnostics.dpr}</span>
        <span>
          {diagnostics.viewportWidth}×{diagnostics.viewportHeight}
        </span>
      </div>
      {diagnostics.error && (
        <p className="mt-1 max-w-[200px] text-amber-300">{diagnostics.error}</p>
      )}
      <button
        onClick={() => onSwitchRenderer(isPhaser ? 'canvas-fallback' : 'phaser')}
        className="mt-1.5 w-full rounded-md border border-slate-600/80 bg-slate-800/90 px-2 py-1 text-[10px] font-semibold text-slate-100 transition-colors hover:bg-slate-700"
      >
        Switch to {isPhaser ? 'Canvas Fallback' : 'Phaser 4'}
      </button>
    </div>
  );
}
