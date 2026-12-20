# Pak Kumis — Emotion Assets

Varian ekspresi wajah karakter Pak Kumis, dibuat lewat kode (`generate_emotions.py`, Python + Pillow).

- `base.png` — gambar asli (1402×1122)
- `emotions/<emosi>.png` — badan penuh, ukuran sama dengan base (tinggal ganti sprite)
- `emotions/face_<emosi>.png` — potongan kepala 520×520 untuk portrait dialog
- `emotions/_blank_face.png` — wajah kosong, untuk bikin ekspresi baru
- `preview_sheet.png` — preview semua emosi

Emosi: netral, senang, tertawa, sedih, menangis, kaget, marah, bingung, malu, ngantuk, takut, sombong, jijik.

Generate ulang: `python3 generate_emotions.py`
Tambah emosi: tulis fungsi `e_<nama>(f, fx)` lalu daftarkan di `EMOTIONS`.
