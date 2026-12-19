# NPC kota: Quaternius Ultimate Animated Character Pack

50 karakter low-poly, semuanya sudah ber-rig dan beranimasi, dalam format `.glb` siap pakai.
Bisa dipakai di Unity, Godot, Three.js, maupun PlayCanvas.

- **Sumber:** https://quaternius.com/packs/ultimatedanimatedcharacter.html
- **Lisensi:** CC0 1.0 (public domain). Bebas dipakai untuk proyek komersial, tanpa wajib kredit. Kredit ke Quaternius tetap disarankan.
- **Rangka:** semua karakter memakai rangka yang sama. Animasi dari satu karakter bisa dipakai ke karakter lain.

![lineup](preview_lineup.png)

## Animasi (17 per karakter)

| Kategori | Animasi |
|---|---|
| Gerak | `Idle`, `Walk`, `Run`, `Jump`, `Roll` |
| Bawa barang | `Walk_Carry`, `Run_Carry`, `PickUp` |
| Duduk | `SitDown`, `StandUp` |
| Aksi | `Punch`, `SwordSlash`, `Shoot_OneHanded` |
| Reaksi | `RecieveHit`, `Death`, `Defeat`, `Victory` |

Catatan:
- Penulisan `RecieveHit` memang begitu di file aslinya.
- `BaseCharacter`, `Casual_Bald`, dan `Suit_Male` hanya punya 16 animasi.

## Karakter yang cocok untuk NPC Lofi City

| Peran di kota | Karakter |
|---|---|
| Warga kasual | `Casual_*`, `Casual2_*`, `Casual3_*` |
| Pebisnis / agen LOUDCORP | `Suit_Male`, `Suit_Female` |
| Pekerja dermaga dan proyek | `Worker_Male`, `Worker_Female` |
| Kedai dan restoran | `Chef_Male`, `Chef_Female`, `Chef_Hat` |
| Rumah sakit | `Doctor_*` |
| Turis dan orang tua | `OldClassy_Male`, `OldClassy_Female` |
| Keamanan dan polisi | `BlueSoldier_*`, `Soldier_*` |
| Kostum dan pesta tema | `Pirate_*`, `Ninja_*`, `Cowboy_*`, `Kimono_*`, `Viking_*`, `Knight_*`, `Witch`, `Wizard`, `Elf`, `Goblin_*` |
| Hewan | `Pug`, `Cow` |

## Tips

- **Warna kulit:** material `Skin` di file aslinya hampir hitam, sesuai gaya pack ini. Untuk warna kulit yang bervariasi, ganti warna material `Skin` di engine.
- **Zombie:** `Zombie_Male` dan `Zombie_Female` belum ikut karena kena batas unduhan Google Drive.
- **Konversi:** file `.glb` di folder ini hasil konversi dari `.gltf` asli memakai `gltf2glb.py`. Isinya identik, hanya ukurannya lebih kecil.
