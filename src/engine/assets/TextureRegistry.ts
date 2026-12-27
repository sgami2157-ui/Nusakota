import { AssetEntry } from './AssetManifest';

export const FALLBACK_TEXTURE_KEY = '__nusakota_fallback__';

export interface TextureRecord {
  key: string;
  width: number;
  height: number;
  bytes: number;
  anchorX: number;
  anchorY: number;
  supersample: number;
  isFallback: boolean;
}

/**
 * Tracks registered textures, anchor metadata, missing-key fallback, and
 * approximate GPU/canvas RGBA memory consumption.
 */
export class TextureRegistry {
  private readonly records = new Map<string, TextureRecord>();
  private readonly errors: Array<{ key: string; error: string }> = [];

  public register(entry: AssetEntry, isFallback = false): void {
    const bytes = entry.width * entry.height * 4;
    this.records.set(entry.key, {
      key: entry.key,
      width: entry.width,
      height: entry.height,
      bytes,
      anchorX: entry.anchorX,
      anchorY: entry.anchorY,
      supersample: entry.supersample,
      isFallback,
    });
  }

  public recordError(key: string, error: string): void {
    this.errors.push({ key, error });
  }

  public getErrors(): ReadonlyArray<{ key: string; error: string }> {
    return this.errors;
  }

  public has(key: string): boolean {
    return this.records.has(key);
  }

  public get(key: string): TextureRecord | undefined {
    return this.records.get(key);
  }

  public resolveKey(key: string): string {
    return this.records.has(key) ? key : FALLBACK_TEXTURE_KEY;
  }

  public getCount(): number {
    return this.records.size;
  }

  public getTotalBytes(): number {
    let sum = 0;
    for (const r of this.records.values()) {
      sum += r.bytes;
    }
    return sum;
  }

  public getTotalMegabytes(): number {
    return Number((this.getTotalBytes() / (1024 * 1024)).toFixed(2));
  }

  public clear(): void {
    this.records.clear();
    this.errors.length = 0;
  }
}
