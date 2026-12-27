# NusaKota Visual Assets

Direktori struktur aset visual untuk Phase 2:

```
public/assets/
├── terrain/           # Variasi rumput, pasir, pantai, dan air
├── roads/             # Jalan lurus, tikungan, pertigaan, perempatan, jembatan
├── residential/       # Zona hunian Level 1–3
├── commercial/        # Zona bisnis Level 1–3
├── industrial/        # Zona industri Level 1–3
├── utilities/         # Kincir angin, PLTU, menara air
├── public-services/   # Taman, sekolah, rumah sakit
├── nature/            # Hutan & bebatuan
├── effects/           # Kendaraan, partikel, lencana status
├── lighting/          # Bayangan, cahaya lampu jalan, lampu kendaraan
└── ui/                # Ikon antarmuka opsional
```

## Lisensi & Pipeline Saat Ini

- **Sumber Aset Saat Ini**: 100% **artwork prosedural isometrik asli** (`2x` supersampled, dibuat deterministik oleh `src/engine/assets/ProceduralArt.ts` dan didaftarkan ke `TextureRegistry` melalui `AssetLoader`).
- **Lisensi**: Original Procedural Artwork — milik proyek NusaKota (kompatibel **MIT / CC0**), tanpa aset berbayar atau hak cipta pihak ketiga.
- **Override Eksternal**: Struktur folder ini siap menampung atlas PNG/WebP eksternal berlisensi terbuka di fase berikutnya apabila dibutuhkan.
