# CHANGES: perbaikan + tambahan (21 Desember 2026)

Perbaikan:
- Gaya bicara gw/lu di semua jawaban.
- Permintaan soal cara ngobrol (misal "jangan pakai tanda bintang") selalu dikirim, bukan cuma kalau topiknya mirip.
- Keadaan sesaat ("gak bisa tidur jam 4") gak disimpan jadi ingatan; ingatan basi dibersihin.
- Arti kata gaul cuma dianggap pasti kalau dijelasin pengguna atau ada di kamus; tebakan ditanyain sekali.
- YouTube diputar di browser sendiri; "pause/lanjut/skip lagunya" lewat kontrol media sistem (MPRIS).
- Proyek pakai git (lokal).

Tambahan:
- Suara bertahap: kalimat pertama langsung dibacain, sisanya nyusul (`SPEAKING_MORE`).
- Inti obrolan 3 hari terakhir ikut dikirim, biar nyambung ke obrolan kemarin.
- Panggil pakai nama (Pengaturan > Suara): mic nyala terus, baru jawab kalau dipanggil.
- Sapaan pagi (Pengaturan > Inisiatif): jadwal, pengingat, cuaca kota pilihan.
- Usulan cara ngobrol mingguan, ditulis ke `conversation-style.md` kalau diterima.
- Mic lebih akurat lewat Groq (butuh GROQ_API_KEY), otomatis balik ke Whisper lokal kalau gagal.

# CHANGES: biar ngobrolnya nyambung (21 Desember 2026)

- Kepribadian ditulis ulang jadi teman ngobrol (`personality.md` + `conversation-style.md` baru, ditaruh paling akhir di prompt).
- Pengingat soal tool cuma diselipin kalau pesannya kedengeran kayak nyuruh atau nanya fakta.
- Teks Jepang manggil pengguna ディペ/ボス, gak pakai nama karangan.
- Mic: Whisper small dengan beam 5 dan contoh kata; "Kak Ito"/"Kai to" otomatis jadi KAITO.
- Riwayat obrolan suara dikosongin karena isinya jawaban kaku dan salah dengar yang terus ditiru.

# CHANGES: audit celah (21 Desember 2026)

- **Keamanan**: link gak lagi lewat shell, vision-service cuma nerima LINA (header `X-LINA`), file di luar
  lampiran/hasil LINA gak bisa dibaca, data pribadi masuk `.gitignore`, paket backend diperbarui (audit: 0).
- **Pengingat**: pembacaan waktu ditulis ulang; yang kelewat maksimal 12 jam disusulkan begitu LINA dibuka.
- **Data**: file rusak disisihkan jadi `.rusak-*`, gak ditimpa. Ingatan gak bisa kehapus isian kosong.
- **Chat**: baca PDF/Word/PowerPoint/Excel/teks/foto, chat panjang diringkas, jawaban macet dipotong.
- **Suara**: bisa dipotong (ngomong, Esc, tombol Stop); VOICEVOX mati tetap dijawab teks.
- **Agent**: Stop beneran berhenti, hasil disimpan jadi Word, ada Riwayat.
- **Aplikasi**: buka/tutup aplikasi dan pencarian browser beneran jalan (Linux).
- **Dibuang**: pengaturan Pengenalan wajah, Alert, Bahasa, dan angka Neural load yang gak ngapa-ngapain.
- File lama dipindah ke `_arsip/`. Tes otomatis: `cd backend && npm test`.

# CHANGES — LINA v38.0

Ringkasan semua perubahan dari 4 tahap pengerjaan. Backend dan frontend-nya
udah final di zip ini — tinggal `npm install` dan jalanin.

## Kepribadian yang tumbuh sendiri (2026-12-21)

- LINA dan KAITO masing-masing punya buku harian di Obsidian ("LINA - Diri", "KAITO - Diri"): sifat,
  selera, kebiasaan. Isi awalnya sengaja beda jauh (KAITO cowok ceplas-ceplos, LINA cewek hangat).
- Tiap ~6 jam mereka merenungkan obrolan masing-masing dan ngusulin maksimal 2 perubahan. Baru dipakai
  kalau diterima di Pengaturan > Kepribadian; tiap perubahan dicatat dan bisa dibatalin.
- Baca mood: tiap jawaban nebak mood pengguna (capek, sedih, seneng, ...), mood hari ini ikut ke prompt,
  dan cara ngobrolnya menyesuaikan.
- Orang di cerita pengguna (teman, keluarga, dosen) diingat di "Orang", disambung kalau disebut lagi,
  muncul di Obsidian (LINA Belajar/Orang) dan bisa dihapus. Namanya gak pernah dicari ke internet.
- Riwayat obrolan menandai siapa yang jawab; jawaban asisten satunya gak dikirim biar gak saling nyontek.
- Obrolan santai pakai suhu 0.8 (lebih hidup); perintah dan tool tetap 0.3.
- Usulan cara ngobrol mingguan yang lama diganti sistem ini.
- Cara ngomong dipisah: KAITO gw/lu (sesekali "bro", gak boleh tiga jawaban berturut-turut), LINA aku/kamu.

## Cara jalanin

**Opsi cepat** — backend + vision-service sekaligus, satu perintah (jalan di Windows via Git Bash
maupun Linux):

```bash
cd backend && npm install
cd vision-service && pip install -r requirements.txt && cd ../..
./start.sh              # backend + vision-service
./start.sh --no-vision  # backend doang, skip vision-service
```

**Manual**, kalau mau kontrol tiap servis di terminal terpisah:

```bash
cd backend
npm install
npx ts-node src/main.ts
```

Buka **http://localhost:5000** — backend sekalian nyajiin frontend, jadi gak perlu `vite dev` terpisah.

Servis tambahan (opsional, tergantung fitur yang mau dipakai):

```bash
# Vision (tombol screenshot di chat mode, deskripsi foto di Agent Mode)
cd backend/vision-service && python run.py

# VLM buat deskripsi foto (Agent Mode) — Ollama harus jalan + model ke-pull
ollama serve
ollama pull riven/smolvlm

# LibreOffice headless (office.convertFile)
which soffice || sudo apt install libreoffice

# Playwright Chromium (office.generatePdf)
npx playwright install chromium
```

---

# Tahap 1 — Backend API + UI Utama

`index.html` sekarang jadi satu halaman yang nyatuin voice mode, chat mode,
dan agent mode — tuker view pake JS, bukan reload halaman. Alasannya: kalau
pindah halaman, WebSocket putus dan mic mati, jadi transisi "LINA chat mode"
bakal ada jeda dan LINA berhenti dengerin. Satu halaman = transisi instan,
mic tetep jalan.

**File baru:** `config/models.ts` (daftar model + preset effort), `services/settings.ts`
(persist ke `settings.json`), `services/threads.ts` (persist chat ke `threads.json`),
`services/agent.ts` (orchestrator sub-agent), `routes/api.ts` (semua endpoint REST),
`tools/ui/mode.ts` (tool `ui.mode`).

**Bug yang dibenerin sambil jalan:**
- `registerTools()` kepanggil dua kali di `main.ts`
- `vision/screenshot.ts` isinya `export {}` doang
- WebSocket cuma nyimpen satu client (tab kedua bikin tab pertama mati)

**Transisi mode** dua jalur: regex di frontend buat respons instan ("chat mode" langsung
pindah tanpa nunggu LLM), plus tool `ui.mode` di backend buat kalimat bebas ("tolong
bukain chat dong").

**Yang tersimpan tapi belum ada efeknya** (dikasih catatan langsung di Settings):
`faceRecognition`, `alertMode` (nunggu face recognition), `telegramNotif` (bot belum dibangun).

---

# Tahap 2 — Calendar & Reminder Tools

Enam file yang tadinya 0 byte (`tools/remainder/*`, `tools/calender/*`) sekarang keisi.
Ini prasyarat buat sistem inisiatif di Tahap 4.

**Parser waktu Bahasa Indonesia** (`utils/datetime.ts`) — dibikin sendiri karena LLM sering
salah kalau disuruh ngitung tanggal ("jumat depan" suka meleset seminggu). Tool nerima waktu
apa adanya ("besok jam 9 malam", "seminggu lagi", "jumat sore"), parsing-nya di TypeScript.
`rules.txt` dikasih instruksi tegas: jangan dihitung sendiri jadi ISO.

Dites dengan 17 kasus kalimat + 2 bug ketemu dan dibenerin:
- `jumat sore` awalnya jadi jam 08.00 (kata "sore" cuma dibaca kalau ada angka jam)
- `seminggu lagi` gak kebaca (regex cuma nyari angka, sekarang awalan "se-" = 1)

Waktu selesai di `calendar.create` dihitung relatif ke waktu **mulai**, bukan ke sekarang —
supaya `"senin jam 8"` + `selesai:"jam 10"` jatuh di hari Senin yang sama.

**Siap buat Tahap 4:** field `notified` di reminder/event, fungsi `dueReminders(leadMs)`
dan `upcomingEvents(leadMs)` udah disiapin dari sini.

---

# Tahap 3 — Tools Office

Lima tool sesuai spec: `generateDocx`, `generatePptx`, `generatePdf`, `readPdf`, `convertFile`.

**PDF pakai Playwright, bukan Puppeteer** (nyimpang dari spec) — soalnya project ini udah
punya Playwright buat browser tool. Puppeteer bakal nambah ~300MB Chromium kedua buat kerjaan
yang identik.

**Keamanan path** — bagian paling penting. LLM gak pernah nentuin path sama sekali, cuma nama
file. `resolveOutputPath()` (`config/paths.ts`) selalu `path.basename()` dulu sebelum dipakai,
jadi `../../etc/passwd` atau `/etc/passwd` berakhir jadi `passwd.docx` di dalam folder output —
gak pernah bisa nulis ke luar. Dites 6 kasus adversarial, semua aman.

**Perlu disiapin di Linux:** `soffice` (LibreOffice) buat `convertFile`, Chromium Playwright
buat `generatePdf`.

**Belum sempat runtime-test:** sandbox gw gak ada network buat `npm install` beneran, jadi
gak bisa coba generate `.docx`/`.pptx`/`.pdf` dan buka filenya. Yang udah dites: typecheck
bersih, keamanan path traversal.

Chat mode sekarang nampilin tautan **⬇ nama-file.docx** otomatis kalau tool office berhasil.

---

# Tahap 4 — Sistem Inisiatif

Scheduler jalan tiap 60 detik, `checkReminder()` + `checkCalendar()` narik data dari Tahap 2,
lolos decision logic baru manggil AI core buat nyusun kalimat, push ke WebSocket + audio VoiceVox.

**Decision logic:**
- Anti-duplikat: field `notified`, sekali kekirim gak nongol lagi
- Urgent (reminder udah jatuh tempo / event ≤5 menit lagi) nembus rate limit
- Non-urgent maksimal 1x per 10 menit — yang ditahan **gak** ditandai notified, dicoba lagi
  tick berikutnya (bukan ilang)
- State `lastNotifyAt` disimpan ke disk, restart backend gak reset rate limit

**Kepatuhan ke spec yang paling ketat:** *"Sistem ini TIDAK memanggil tools reaktif — hanya
berhak memanggil AI core."* Prompt buat notifikasi sengaja gak dikasih daftar tool sama sekali,
biar LLM secara struktural gak mungkin manggil `office.generateDocx` dari situ.

**Mematikan — dua jalur sesuai spec:** toggle "NYELETUK SENDIRI" di Settings, atau bilang
langsung ke LINA "jangan ganggu dulu" (tool `system.initiative`).

**Dites lewat simulasi terpisah** (scheduler manggil Groq + VoiceVox, gak kegapai dari sandbox):
5 skenario decision logic, semua lolos setelah benerin 1 bug di simulasi sendiri (pakai epoch
asli, bukan mulai dari 0 — biar cold-start ke-baca bener).

**Belum dites:** apakah kalimat notifikasi dari Groq beneran natural, dan suara VoiceVox-nya.
Coba `POST /api/scheduler/run-once` setelah bikin reminder "1 menit lagi".

**Catatan cold start:** kalau `scheduler-state.json` belum pernah ada, notifikasi pertama
setelah backend nyala bakal langsung kekirim walau non-urgent (karena `lastNotifyAt=0`
dibanding epoch sekarang = "udah lama banget"). Cuma kejadian sekali di awal, sesudahnya
tersimpan ke disk.

---

# Ringkasan Endpoint

| Method | Path | Fungsi |
|---|---|---|
| GET | `/api/models` | Daftar model |
| GET/POST | `/api/settings` | Baca/simpan setting |
| GET/POST/PATCH/DELETE | `/api/threads[/:id]` | Chat threads |
| POST | `/api/chat` | Chat teks — balikin `{indo, jepang, toolCall, toolResult}` |
| POST | `/api/tanya` | Chat suara (voice mode) |
| POST | `/api/upload` | Upload file (base64) |
| POST | `/api/screenshot` | Tangkap + OCR layar |
| GET/POST/DELETE | `/api/reminders[/:id]` | Reminder |
| POST | `/api/reminders/:id/done` | Tandai selesai |
| GET/POST/DELETE | `/api/calendar[/:id]` | Kalender |
| GET | `/api/files` | Daftar file hasil office tools |
| GET | `/api/files/:name` | Download file |
| POST | `/api/agent/run` \| `/stop` | Agent mode |
| GET | `/api/agent/sessions[/:id]` | Riwayat sesi agent |
| POST | `/api/scheduler/run-once` | Trigger manual scheduler (debug) |

---

---

# Tambahan — Prompt Bisa Dibaca dari Vault Obsidian

Di luar 4 tahap, ada satu fitur tambahan: `buildPrompt.ts` sekarang bisa baca
`system.md` / `rules.md` / `personality.md` / `memory.md` / `japanes.md`
langsung dari folder vault Obsidian, bukan cuma dari `.txt` bawaan di
`src/prompts/`.

**Cara pasang:** lihat `obsidian-prompts/README.md` di root project — isinya
lengkap, tinggal ikutin. Ringkasnya: copy folder `obsidian-prompts/` ke vault,
set `PROMPTS_DIR=/path/ke/folder/itu` di `backend/.env` (file `.env.example`
sekarang juga udah dibikin, sebelumnya gak ada template-nya sama sekali).

**Cara kerjanya:**
- File dibaca ulang dari disk **tiap ada pesan masuk**, gak di-cache — jadi edit
  `personality.md` di Obsidian, save, pesan LINA berikutnya langsung berubah
  tanpa restart backend.
- Kalau satu file belum ada di vault (misal baru mau coba `personality.md`
  doang dulu), file yang lain otomatis fallback ke bundel `.txt` — gak akan
  crash gara-gara vault-nya belum lengkap.
- Blok YAML frontmatter Obsidian (`---...---` di paling atas) otomatis dibuang
  sebelum masuk ke prompt, jadi metadata catatan gak ikut nyampur ke LLM.
- Log startup nampilin sumbernya: `📓 Prompts dibaca dari: vault Obsidian (...)`
  atau `bundel bawaan` — biar ketauan mode mana yang lagi aktif.
- `scheduler.ts` (Tahap 4) dirapiin biar baca lewat fungsi yang sama
  (`readPrompt()`), bukan `fs.readFileSync` sendiri — supaya personality
  notifikasi inisiatif ikut sumber yang sama juga, gak nyimpang.

**Dites end-to-end** (ini murni baca file, gak butuh network, jadi bisa dites
penuh): 7 skenario — default tanpa `PROMPTS_DIR`, override tapi file belum
ada di vault, override dengan file ada, fallback per-file kalau cuma
sebagian yang ada di vault, frontmatter YAML kebuang bersih, live-edit
kebaca tanpa restart, dan `PROMPTS_DIR` nunjuk ke folder yang gak ada sama
sekali (gak crash). Semua lolos.

**Bug ketemu setelah dipasang beneran:** `rules.md` punya contoh JSON kayak
`"rows":[["10:00","25"],["10:05","27"]]` yang mengandung `[[...]]`. Obsidian
baca `[[...]]` di mana pun (bukan cuma yang disengaja) sebagai wiki-link,
jadi Graph View nampilin node aneh berjudul potongan JSON itu. Gak ngerusak
apa yang dibaca LINA (dia baca teks mentah), tapi berantakan kalau dibuka di
Obsidian. Dibenerin dengan bungkus 22 blok contoh JSON di `rules.txt`
(dan `obsidian-prompts/rules.md`) pakai code fence (```` ```json ... ``` ````)
— Obsidian gak nge-parse link di dalam code fence. Diverifikasi gak ada lagi
`[[` yang nongol di luar fence manapun di file itu.

---

# Tahap 5 — Foto ke Laporan (Agent Mode) + Preview/Finalize ke Telegram

Tiga potongan yang disambung jadi satu alur: Agent Mode sekarang bisa "melihat" foto yang
dilampirkan, hasilnya wajib direview dulu sebelum final, dan hasil final bisa didorong ke Telegram.

**Foto sebagai lampiran Agent Mode.** `extractFileText()` (`utils/fileText.ts`) sebelumnya balikin
`null` buat file gambar — sub-agent gak pernah tau isi fotonya. Sekarang ekstensi gambar
(`.jpg/.jpeg/.png/.webp/.bmp`) dikirim ke endpoint baru `POST /vision/photo` di vision-service
(`app/services/photo_service.py`) yang jalanin OCR (EasyOCR) + deskripsi VLM (`describe_image`,
model `riven/smolvlm` via Ollama) atas file yang di-upload — **bukan** dari `core/frame.py` yang
dipakai webcam, jadi gak numpang/ganggu state webcam sama sekali. Prompt VLM-nya juga dirombak
dari "satu kalimat" jadi deskripsi detail (objek, aktivitas, teks/angka yang keliatan), berlaku ke
semua caller `describe_image` termasuk webcam/`test-vlm`.

**Preview sebelum final.** `AgentStatus` dapet state baru `"preview"` — begitu sub-agent kelar dan
ringkasan tersusun, sesi berhenti di status ini (bukan langsung `"done"`) dan nunggu pengguna
review/edit dulu di UI. Endpoint baru `POST /api/agent/sessions/:id/finalize` nerima teks yang
sudah diedit (dipakai apa adanya, gak diproses ulang LLM sesuai keputusan produk), set status jadi
`"done"`, baru kirim ke Telegram.

**Kirim ke Telegram.** `services/telegram.ts` — kirim lewat Bot API (`sendMessage`), pesan panjang
dipecah per ±3500 karakter biar gak kena limit Telegram. Kalau `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID`
kosong di `.env`, fitur ini diam-diam di-skip (cuma log info) — backend tetap jalan normal buat yang
gak butuh Telegram.

**Frontend.** `agentResultBody` diganti dari `<div>` jadi `<textarea>` — `readonly` pas status
`done`/`failed`, bisa diedit pas status `preview`. Tombol baru "✓ KIRIM" cuma muncul pas preview,
manggil endpoint finalize di atas.

**Bug `.gitignore` ketemu sambil jalan:** pola `backend/.env.*` ternyata ikut nge-ignore
`backend/.env.example` juga — file template itu gak pernah kecommit ke GitHub sejak awal. Ditambah
baris negasi `!backend/.env.example` biar templatenya ikut kepush, `.env` asli tetap aman diignore.

---

# Bug Ketemu Pas Tes Langsung di Windows

`services/memory.ts` (kode asli, bukan yang gw tulis) langsung `fs.writeFileSync()`
ke `src/data/memory.json` tanpa ngecek folder `src/data/` ada apa enggak dulu.
Di Linux kemarin gak ketauan karena kebetulan folder itu udah kebentuk dari
proses tes gw sebelumnya — begitu dicoba di Windows yang beneran fresh install
(baru extract zip, belum pernah ada `src/data/` sama sekali), langsung
`ENOENT: no such file or directory`.

Sambil benerin, gw grep semua `fs.writeFileSync` lain di project buat mastiin
gak ada bug yang sama ngumpet di tempat lain — ketemu satu lagi di
`services/conversation.ts` (dipake `history.ts`, aktif kepanggil tiap ada chat
masuk). Ini belum sempat ke-trigger pas tes kemarin karena errornya keburu
kejadian duluan di `memory.ts` sebelum ada pesan yang masuk. Dua-duanya
dibenerin dengan nambahin `mkdirSync(dir, {recursive:true})` sebelum nulis,
persis pola yang udah dipakai di semua service yang gw tulis sendiri
(`settings.ts`, `threads.ts`, `reminder.ts`, dst).

Dites ulang dengan simulasi folder `src/data/` yang beneran gak ada sama sekali
— `saveConversation()` sekarang bikin foldernya sendiri, gak crash.

---

# Tahap 6 — Otak NVIDIA + Mata JARVIS

Upgrade biar LINA beneran kayak J.A.R.V.I.S.: otaknya pindah ke **NVIDIA** dan dia bisa
**"melihat"** monitor + webcam secara real-time, lalu ngejawab dari apa yang dilihat.

**Otak pindah ke NVIDIA (LLM).** Dibikin lapisan LLM provider-aware baru (`services/llm.ts`):
NVIDIA NIM (`https://integrate.api.nvidia.com/v1`, OpenAI-compatible) jadi otak utama, Groq tetap
didukung sebagai alternatif. `askGroq` lama sekarang cuma alias ke `askLLM` (`services/groq.ts`
jadi shim), jadi chat/agent/scheduler/translator gak perlu diubah. Provider dipilih otomatis dari
id model (`providerOf()` di `config/models.ts`). Model default: **`nvidia/nemotron-3.5-lightning-30b-a3b`**.
`env.ts` sekarang minta **minimal salah satu** dari `NVIDIA_API_KEY` / `GROQ_API_KEY` (bukan wajib
Groq lagi). Panggilan NVIDIA lewat `axios` (udah jadi dependency) — gak nambah paket npm.

**Reasoning mode dimatikan (penting).** Model Nemotron 3.5 / Qwen4 di NVIDIA itu *reasoning model*:
defaultnya mereka "mikir" dulu di field `reasoning_content`, dan kalau `max_tokens` kehabisan buat
mikir, field `content` (jawaban final) bisa **kosong**. LINA butuh JSON langsung + responsif, jadi
tiap request NVIDIA dikasih `chat_template_kwargs: {"thinking": false}`. Dites live: tanpa ini
`content` None; dengan ini jawaban JSON langsung keluar bersih.

**Parser JSON dibikin toleran.** NVIDIA/Llama gak sepatuh Groq soal "JSON-only" dan gak semua
model-nya nerima `response_format: json_object` (sebagian malah 400). Jadi `parseGroqResponse`
sekarang bisa ngelupas code-fence ```` ```json ```` dan ngambil objek `{...}` dari teks yang ada
basa-basinya (`extractJsonObject`). Planner Agent Mode ikut pakai extractor yang sama. `response_format`
ke NVIDIA default **dimatiin** (nyalain via `NVIDIA_JSON_MODE=1` kalau modelmu support) biar gak ada
kegagalan keras.

**Mata: VLM via NVIDIA.** `vision_ai.py` dirombak — `describe_image()` sekarang provider-aware:
NVIDIA VLM (`nvidia/nemotron-3.5-super-vl-120b-a12b`, lewat `httpx` yang udah ada di requirements)
jadi default, dengan **fallback otomatis ke Ollama** (`riven/smolvlm`) kalau NVIDIA gagal/gak ada key.
Gambar di-resize (≤640px) + di-encode base64, dikirim pakai **format OpenAI content-array**
(`image_url` data-URI) — bukan tag `<img>` inline ala Llama lama (Nemotron VL nolak format itu,
dites langsung). Request VLM juga dikasih `thinking:false` + retry singkat kalau NVIDIA balas 5xx.
Diatur lewat `VLM_PROVIDER` (`auto`/`nvidia`/`ollama`) di `vision-service` config.

**Lihat monitor (bukan cuma OCR).** `/vision/desktop` dulu cuma balikin OCR (`description: null`).
Sekarang `analyze_desktop_full()` juga jalanin VLM dengan prompt khusus layar (`SCREEN_PROMPT`) —
jadi tombol screenshot di chat + tool `vision.look` dapet deskripsi isi layar beneran.

**Tool `vision.look` (reaktif).** Tool baru biar LINA bisa diminta lihat pas chat/voice:
`aksi: "layar"` (monitor) atau `"webcam"` (kamera). Hasilnya (deskripsi + OCR) disusun jadi teks,
LINA jawab dari situ. `personality.txt` diubah ke gaya JARVIS dan dikasih tau dia PUNYA mata —
jadi gak bakal bilang "aku gak bisa lihat", tinggal manggil tool-nya.

**Webcam C720 tahan-banting.** `start_camera()` sekarang auto-detect: coba `CAMERA_INDEX` dulu,
lalu scan index 0..5. Kalau webcam gak kecolok, **gak crash** — vision-service tetap jalan buat
fitur lihat-layar, cuma webcam-nya nonaktif. `CAMERA_INDEX` default diubah ke 0 (dari 4), ukuran
frame default 1280x720 (native C720).

**Satu tempat untuk key.** Vision-service otomatis baca `NVIDIA_API_KEY` dari `backend/.env`
(fallback kalau `vision-service/.env` gak nyebutin), jadi key cukup diisi sekali.

**venv vision-service.** Dibikin `backend/vision-service/.venv` (Python 3.13 — paling kompat buat
torch/easyocr; sistem di mesin ini Python 3.14/3.15 belum punya wheel-nya). Karena mesinnya **gak
ada GPU**, torch dipasang versi **CPU-only** (`torch 2.16.0+cpu`) + sisa requirements tanpa paket
CUDA (hemat beberapa GB). `start.sh` otomatis pakai `.venv` kalau ada. `NVIDIA_API_KEY` cukup diisi
sekali di `backend/.env` — vision-service baca dari situ.

**Dites LIVE (pakai API key asli):**
- ✅ **Otak/LLM** — `askLLM` end-to-end via kode TS: Nemotron Lightning balikin JSON bersih,
  parser toleran ngelupas code-fence, routing provider bener.
- ✅ **Format VLM** — request gambar (content-array) **diterima** NVIDIA sampai tahap moderasi.
- ⚠ **Moderasi gambar NVIDIA lagi outage** — semua model VLM balas `503 "content safety screening
  temporarily unavailable"` (dicek lewat curl langsung ke beberapa model, bukan bug kode). Jadi
  deskripsi gambar via NVIDIA belum bisa dibuktikan jalan sampai layanan itu pulih. OCR layar
  (EasyOCR) tetap jalan tanpa VLM, dan ada retry + fallback Ollama.
- ℹ Model lama `meta/llama-3.3-70b` / `llama-3.2-vision` ternyata udah **end-of-life** di katalog
  NVIDIA (per Agustus 2026) — makanya pindah ke Nemotron 3.5 / Qwen4 yang masih aktif.

Verifikasi pelengkap: typecheck TS bersih, syntax Python lolos, `pip check` gak ada konflik,
`app.main` import OK, tool `vision.look` keregistrasi.

---

# Persona KAITO & kamera sesuai permintaan

- **Pengaturan > Suara > Asisten**: pilih LINA (cewek) atau KAITO (cowok, bawaannya
  VOICEVOX:黒沢冴白). Suara tiap asisten bisa dipilih dari semua karakter VOICEVOX. Nama, gaya bicara, dan suara ikut berubah. Kode: `services/persona.ts`.
- **Webcam gak lagi dibuka saat start.** Nyala sekitar 1 detik pas pengguna bilang "coba liat ini",
  ambil satu frame, lalu mati (`vision-service/app/core/camera.py`). Model gak bisa nyalain sendiri
  (`mintaKamera` di `vision/webcam.ts`). `core/stream.py` dan `core/state.py` dihapus karena gak kepakai.

---

# Aplikasi desktop sendiri

- **`desktop/`**: jendela Electron, dibuka otomatis sama `./start.sh`. Nutup jendela = semua servis mati.
  `--no-app` kalau mau lewat browser. Pasang ulang: `cd desktop && npm install`. F11 layar penuh, F5 muat ulang.
- **Mic di aplikasi** pakai Whisper lokal (`frontend/mic-lokal.js` -> `/api/stt` -> vision-service), karena
  SpeechRecognition cuma jalan di Chrome. Jadi `--no-vision` bikin mic aplikasi ikut mati. Model: `WHISPER_MODEL`.
- **Sembunyikan panel** (Pengaturan > Tampilan, atau H) di mode suara, dan pemandangan gunung dari Open Ultron balik lagi.

---

# Emosi suara & hasil belajar ke Obsidian

- **Emosi otomatis**: LLM ngisi field `emosi`, lalu `services/emosi.ts` milih gaya bicara karakter yang cocok.
  Karakter yang cuma punya gaya normal (termasuk 黒沢冴白) ditiru lewat tempo, nada, dan intonasi.
- **`LINA Belajar/` di vault**: ringkasan obrolan per hari, hasil baca Wikipedia, dan kamus gaul, ditulis otomatis.
- Tombol "Belajar sekarang" dihapus; belajarnya memang otomatis.
- **Model default jadi Nemotron 3.5 Super VL 120B** (hasil perbandingan: 26/26, Lightning 30B 19/26).
  Decision 8B dihapus dari pilihan karena NVIDIA balas 404.
- **Agent bisa riset internet** (`services/risetAgent.ts`, `services/jurnal.ts`): cari jurnal di Crossref + Wikipedia,
  sumber yang gak relevan dibuang, kutipan dicocokkan ke isi sumber, daftar pustaka disusun kode dari sumber asli.
- Sub-agent pakai model yang dipilih pengguna kalau `GROQ_API_KEY` kosong. Batas panjang draft dinaikkan ke 8192 token.
- **Penjaga tool** (`services/penjagaTool.ts`): pencarian internet, pindah mode, dan nyala/mati pengingat ditolak
  kalau gak nyambung sama ucapan pengguna, lalu model disuruh jawab ulang.

---

# Yang Masih Jujur Belum Jalan

- `faceRecognition`, `alertMode` — toggle tersimpan, vision-service belum ada modulnya
- `telegramNotif` — toggle tersimpan, bot Telegram belum dibangun
- Sub-agent di Agent Mode belum boleh manggil tool — jawab dari pengetahuan model doang, belum bisa search beneran
- Reminder/event berulang (tiap hari / tiap senin) belum ada
- Office tools & scheduler belum di-runtime-test di sandbox — perlu dicoba langsung di Linux
