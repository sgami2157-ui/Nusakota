import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { CityScene } from './scenes/CityScene';

export interface GameConfigOptions {
  parent: HTMLElement;
  width: number;
  height: number;
  dpr: number;
  backgroundColor?: string;
  onPreBoot?: (game: Phaser.Game) => void;
}

/**
 * Phaser 4.3.0 game configuration factory.
 * Uses AUTO renderer (WebGL with automatic Canvas fallback) and explicit parent
 * sizing scaled by DPR for crisp mobile rendering.
 */
export function createGameConfig(options: GameConfigOptions): Phaser.Types.Core.GameConfig {
  const safeW = Math.max(1, Math.floor(options.width));
  const safeH = Math.max(1, Math.floor(options.height));

  return {
    type: Phaser.AUTO,
    parent: options.parent,
    width: safeW,
    height: safeH,
    backgroundColor: options.backgroundColor ?? '#cfe0ec',
    banner: false,
    antialias: true,
    roundPixels: false,
    powerPreference: 'default',
    scale: {
      mode: Phaser.Scale.NONE,
      width: safeW,
      height: safeH,
    },
    render: {
      antialias: true,
      pixelArt: false,
      transparent: false,
    },
    fps: {
      target: 60,
      forceSetTimeOut: false,
    },
    input: {
      mouse: {
        preventDefaultWheel: false,
      },
      touch: {
        capture: false,
      },
    },
    audio: {
      noAudio: true, // Audio is handled by src/game/audio.ts Web Audio synthesizer
    },
    callbacks: options.onPreBoot
      ? {
          preBoot: options.onPreBoot,
        }
      : undefined,
    scene: [BootScene, CityScene],
  };
}
