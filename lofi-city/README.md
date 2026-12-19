# Lofi City — game open world 3D Lofi the Yeti

Game 3D yang dimainkan langsung di browser, di PC maupun HP. Engine-nya Three.js. Semua audio dibuat secara prosedural (Web Audio), jadi tidak ada file suara sama sekali.

**Main:** `/lofi-city/` (contoh: `playsuigames.com/lofi-city/` setelah di-merge ke `main`)

## Isi

### Dunia
- Pulau tropis seluas 700 × 700 m.
- **Kota neon** dengan grid jalan, gedung pastel bergaya art deco, lampu neon, lampu jalan, mobil yang jalan sendiri, dan taman air mancur.
- **Pantai** dengan payung, bianglala "Big Chill", dermaga kayu, mercusuar dengan sorot lampu berputar, dan kapal yang mengapung.
- **Bukit hutan, gunung salju** dengan Kabin Nenek, dan sebuah pulau karang.

### Laut 3D
- Ombak Gerstner di vertex shader.
- Pantulan langit dengan fresnel, kilau matahari, dan warna air dangkal/dalam.
- Air transparan di tepi pantai dan buih di garis pantai.

### Cahaya
- Bayangan real-time dari matahari dan bulan.
- Siklus siang-malam selama 10 menit, termasuk sunset, bintang, jendela gedung yang menyala, dan lampu jalan.

### Karakter
- **Lofi** bisa jalan, lari, lompat, dan berenang.
- **NPC Quaternius** jalan di trotoar dan di pantai, dan bisa diajak ngobrol.
- Teks dialog dan petunjuk lokasi kaset diambil dari `game-design/lofi-open-world/NASKAH.md`.

### Misi
Kumpulkan 12 kaset lofi. Lokasinya ditandai di minimap.

### Audio (prosedural)
- **Musik lofi:** Rhodes, bass, drum swing, crackle vinyl, dan melodi yang makin ramai seiring jumlah kaset yang terkumpul.
- **Suara alam:** ombak, angin (makin kencang di ketinggian), burung, camar, dan jangkrik di malam hari.
- **Suara kota:** dengung kota, klakson, dan mesin mobil.
- **Suara NPC:** gumaman ala "Animal Crossing".
- **Langkah kaki:** berbeda untuk pasir, rumput, kayu, aspal, salju, dan air.

### Ringan di HP
- Mode `low` aktif otomatis di perangkat sentuh: lebih sedikit vegetasi dan NPC, serta shadow map 1024.
- Resolusi menyesuaikan FPS secara otomatis.
- Model Lofi dikurangi menjadi 14 ribu segitiga, dengan tekstur 1K.

## Kontrol

| | PC | HP |
|---|---|---|
| Jalan | WASD / panah | Joystick (sentuh layar kiri) |
| Lari | Shift | Tombol 🏃 atau dorong joystick penuh |
| Lompat | Spasi | Tombol ⤒ |
| Ngobrol | E | Tombol 💬 (muncul di dekat NPC) |
| Kamera | Drag mouse, scroll untuk zoom | Geser layar kanan |
| Suara | M | Tombol 🔊 |

Paksa kualitas lewat URL: `?q=low` atau `?q=high`.

## Struktur

| Path | Isi |
|---|---|
| `index.html` | UI, HUD, kontrol sentuh |
| `game.js` | Hasil bundle (jangan diedit langsung) |
| `src/main.js` | Player, kamera, NPC, mobil, input, HUD, loop |
| `src/world.js` | Terrain, laut, langit, kota, landmark, vegetasi, kaset, siang-malam |
| `src/audio.js` | Musik dan semua suara prosedural |
| `src/dialogue.js` | Nama dan dialog NPC |
| `assets/lofi.glb` | Lofi versi game, dengan animasi Idle/Walk/Run/Jump/Swim |

NPC dimuat dari `../game-assets/npc-quaternius/glb/` (lisensi CC0).

## Build

```bash
cd lofi-city
npm install
npm run build   # -> game.js
```
