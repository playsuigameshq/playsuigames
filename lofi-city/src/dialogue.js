// NPC names and lines (Bahasa Indonesia), based on game-design/lofi-open-world/NASKAH.md

export const NAMES = [
  'Bu Sari', 'Pak Budi', 'Mbak Rina', 'Mas Joko', 'Kak Dewi', 'Bang Tigor', 'Neng Ayu', 'Om Herman',
  'Tante Lina', 'Kang Asep', 'Uni Rani', 'Bli Made', 'Cici Mei', 'Koh Ahong', 'Mas Bayu', 'Mbak Tari',
  'Pak RT', 'Dek Fajar', 'Bu Wati', 'Mas Dimas', 'Kak Nadia', 'Bang Ucok', 'Teh Euis', 'Mas Raka',
];

const common = [
  'Wah, ada yeti beneran! Kirain kostum karnaval.',
  'Kota ini makin berisik sejak LOUDCORP datang...',
  'Kamu kok kalem banget sih? Ajarin dong caranya.',
  'Es serut Mama Tikitaki paling enak se-Lofi City!',
  'Tiap malam ada suara aneh dari Menara LOUDCORP. Bikin nggak bisa tidur.',
  'Katanya ada kaset ajaib yang bisa bikin orang tenang. Kamu percaya?',
  'Sunset di dermaga itu yang paling cakep. Coba deh ke sana.',
  'Hati-hati nyebrang, mobil di sini suka ngebut.',
  'Aku dulu suka dengerin radio Lofi FM. Sekarang siarannya hilang...',
  'Kalau capek, duduk aja di taman air mancur. Adem.',
  'Bianglala Big Chill lagi muter terus tuh, kayak hidup aku.',
  'Bulumu tebel banget, nggak kepanasan?',
];

export const LINES = {
  default: common,
  Casual_Male: [...common, 'Lagi jalan-jalan aja, cari angin.', 'Bro, sandal kamu ukuran berapa? Gede banget.'],
  Casual_Female: [...common, 'Foto bareng boleh? Buat story!', 'Aku lagi nyari kafe yang tenang, susah banget di sini.'],
  Casual2_Male: [...common, 'Mau skate ke pantai, ikut?'],
  Casual2_Female: [...common, 'Playlist-ku isinya lofi semua. Cocok sama kamu!'],
  Casual3_Male: [...common, 'Aku kerja dari rumah, tapi tetangga berisik terus.'],
  Casual3_Female: [...common, 'Cuacanya pas banget buat jalan sore.'],
  Worker_Male: ['Proyek LOUDCORP bikin kami lembur terus.', 'Dermaga ini udah tua, tapi masih kuat kok.', 'Mau bantu angkat kardus? Becanda, santai aja.', ...common.slice(0, 4)],
  Suit_Female: ['Saya sibuk. Rapat dengan Max Volume lima menit lagi.', 'LOUDCORP akan bikin kota ini lebih... keras. Itu namanya kemajuan.', 'Kamu bukan karyawan kami, kan? Bagus.'],
  OldClassy_Male: ['Dulu kota ini tenang, Nak. Orang-orang nyapa satu sama lain.', 'Nenekmu? Ah... aku ingat yeti baik hati dari gunung.', 'Anak muda sekarang jalannya cepat-cepat. Pelan-pelan saja.'],
  BlueSoldier_Male: ['Selamat siang. Tolong jangan bikin keributan ya.', 'Saya Officer Benny. Kamu... kayaknya bukan orang jahat.', 'Laporan: yeti sedang jalan santai. Nggak ada masalah.', 'Kalau lihat agen LOUDCORP aneh-aneh, lapor saya.'],
  hint: [
    'Eh, tadi aku lihat kaset bersinar di dekat {place}.',
    'Katanya ada kaset lofi nyangkut di {place}. Coba cek!',
    'Temanku nemu benda aneh berkilau di {place}. Mungkin punyamu?',
    'Kalau nyari kaset, coba ke {place}. Ada cahaya biru di sana.',
  ],
  night: [
    'Udah malam, tapi kota masih rame aja ya.',
    'Lihat bintangnya! Jarang-jarang langit seterang ini.',
    'Lampu mercusuar itu bikin tenang kalau dilihat lama-lama.',
    'Ngantuk... tapi musik dari menara itu nggak berhenti-berhenti.',
  ],
};
