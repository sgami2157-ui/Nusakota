# NusaKota

Game simulasi membangun kota isometrik 2D berbasis web yang dibangun dengan React, TypeScript, Tailwind CSS, dan HTML5 Canvas.

## Fitur Utama

- **Peta Isometrik Prosedural**: Pilih dari 3 preset peta awal (*Lembah Hijau*, *Teluk Kembar*, dan *Pulau Tengah*).
- **Auto-Tiling Jalan & Jembatan**: Jalan terhubung otomatis menjadi tikungan/persimpangan dan berubah menjadi jembatan di atas air.
- **Zona Bertingkat (Level 1–3)**: Hunian, Bisnis, dan Industri berkembang otomatis jika terhubung jalan, berlistrik, berair, dan bahagia.
- **Utilitas & Layanan Publik**: Kincir Angin, PLTU Listrik, Menara Air, Taman Kota, Sekolah, dan Rumah Sakit dengan radius pengaruh nyata.
- **Lalu Lintas & Siklus Siang/Malam**: Kendaraan melaju otomatis di jalan dengan lampu depan menyala saat mode malam.
- **Sistem Anggaran & Pajak**: Atur tarif pajak kota (6%, 9%, 13%), pantau arus kas bersih bulanan, dan buka target pencapaian kota.
- **Audio Sintetis (Web Audio API)**: Efek suara bangun, hapus, naik level, koin, dan pencapaian tanpa dependensi file audio eksternal.
- **Simpan & Ekspor**: Auto-save ke `localStorage`, plus fitur **Ekspor / Impor JSON** untuk mencadangkan kota.

## Struktur Proyek

```
src/
├── game/
│   ├── types.ts        # Tipe data, katalog bangunan, preset peta, milestone
│   ├── mapGen.ts       # Generator peta prosedural
│   ├── simulation.ts   # Simulasi utilitas, pajak, kebahagiaan, kendaraan, penyimpanan
│   ├── renderer.ts     # Renderer isometrik HTML5 Canvas 2D
│   └── audio.ts        # Efek suara sintetis Web Audio API
├── components/
│   ├── TopHud.tsx
│   ├── BuildToolbar.tsx
│   ├── TileInspector.tsx
│   ├── EconomyModal.tsx
│   └── TitleScreen.tsx
└── App.tsx
```

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Build produksi:

```bash
npm run build
```
