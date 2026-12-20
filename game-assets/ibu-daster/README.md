# Bu Daster — Emotion Assets

Karakter ibu-ibu pakai daster, gayanya sama dengan Pak Kumis. Semuanya digambar lewat kode di `generate_emotions.py` (Python + Pillow), dan helper gambarnya dipakai bareng dari `../pak-kumis/generate_emotions.py`.

- `base.png`: pose netral (1402×1122, ukuran sama dengan Pak Kumis)
- `emotions/<emosi>.png`: badan penuh
- `emotions/face_<emosi>.png`: potongan kepala 600×600 untuk portrait dialog
- `emotions/_blank_face.png`: wajah kosong
- `preview_sheet.png`, `preview_fullbody.png`: preview

Emosi: netral, senang, tertawa, sedih, menangis, kaget, marah, bingung, malu, ngantuk, takut, sombong, jijik.

Generate ulang: `python3 generate_emotions.py`
Ganti warna daster: ubah `DRESS`, `DRESS_DARK`, `FLOWER` di bagian atas script.
