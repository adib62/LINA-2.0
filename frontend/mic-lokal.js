/*
 * Pengganti SpeechRecognition buat aplikasi desktop (yang bawaan cuma jalan di Chrome).
 * Suara direkam di sini, dipotong per kalimat, lalu ditulis jadi teks oleh Whisper di
 * vision-service. Semuanya di laptop ini. Bentuknya sengaja sama: start/abort + onresult dkk.
 */
// Seberapa keras suara baru dianggap ngomong. Naikin kalau bisikan masih kebaca,
// turunin kalau omongan biasa malah gak ketangkep.
const MIC_AMBANG = 0.02;      // RMS minimum (0..1)
const MIC_KALI_BISING = 4;    // harus sekian kali lebih keras dari bising ruangan
const MIC_MULAI = 2;          // berapa blok (~0,13 dtk) berturut-turut sebelum mulai merekam

class MicLokal {
  constructor() {
    this.sesi = null;
    this.asistenBicara = false;   // diisi index.html; selama true cuma suara keras yang dianggap memotong
  }

  async start() {
    if (this.sesi) throw new Error('Sudah jalan.');
    const sesi = this.sesi = { mati: false };
    try {
      sesi.stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false }
        // AGC sengaja mati: dia ngegedein bisikan sampai sekeras omongan biasa.
      });
    } catch (e) {
      if (this.sesi === sesi) this.sesi = null;
      this.onerror?.({ error: 'not-allowed' });
      return;
    }
    if (sesi.mati) return sesi.stream.getTracks().forEach(t => t.stop());

    sesi.ctx = new AudioContext({ sampleRate: 16000 });
    const node = sesi.ctx.createScriptProcessor(2048, 1, 1);
    sesi.ctx.createMediaStreamSource(sesi.stream).connect(node);
    node.connect(sesi.ctx.destination);   // keluarannya hening, tapi tanpa ini node-nya gak jalan

    let potongan = [], awal = [], bicara = 0, hening = 0, bising = 0.005, mulai = 0;
    let gema = 0, keras = 0, sejakBicara = 0;
    const detik = 2048 / 16000;

    node.onaudioprocess = e => {
      if (sesi.mati) return;
      const data = new Float32Array(e.inputBuffer.getChannelData(0));
      const rms = Math.sqrt(data.reduce((a, x) => a + x * x, 0) / data.length);
      const adaSuara = rms > Math.max(MIC_AMBANG, bising * MIC_KALI_BISING);

      // Asisten lagi ngomong: suaranya bisa bocor ke mic. Baru dianggap dipotong kalau jauh lebih
      // keras dari bocorannya selama ~0,4 detik; setengah detik pertama dipakai buat ngukur bocoran.
      if (!this.asistenBicara) { gema = keras = sejakBicara = 0; }
      else if (!potongan.length) {
        sejakBicara++;
        awal = [...awal, data].slice(-6);
        keras = sejakBicara > 4 && rms > Math.max(0.04, gema * 2.5) ? keras + 1 : 0;
        if (!keras) gema = Math.max(gema * 0.97, rms);
        if (keras < 3) return;
        potongan = awal; awal = []; bicara = keras * detik; hening = 0; keras = 0;
        this.kirim('…', false);
        return;
      }

      if (!potongan.length) {
        awal = [...awal, data].slice(-(3 + MIC_MULAI));   // biar suku kata pertama gak kepotong
        if (!adaSuara) {
          bising = bising * 0.95 + rms * 0.05;
          mulai = 0;
          return;
        }
        // Satu blok keras doang (ketukan, bisikan, napas) belum dihitung ngomong.
        if (++mulai < MIC_MULAI) return;
        potongan = awal; awal = []; bicara = mulai * detik; hening = 0; mulai = 0;
        this.kirim('…', false);
        return;
      }

      potongan.push(data);
      if (adaSuara) { bicara += detik; hening = 0; } else hening += detik;

      if (hening >= 0.8 || potongan.length * detik >= 25) {
        const rekaman = potongan, cukup = bicara >= 0.4;
        potongan = [];
        if (cukup) this.tulis(rekaman, sesi);
      }
    };

    this.onstart?.();
  }

  abort() {
    const sesi = this.sesi;
    if (!sesi) return;
    sesi.mati = true;
    this.sesi = null;
    sesi.stream?.getTracks().forEach(t => t.stop());
    sesi.ctx?.close();
    setTimeout(() => this.onend?.(), 0);
  }

  async tulis(rekaman, sesi) {
    const total = rekaman.reduce((n, x) => n + x.length, 0);
    const pcm = new Int16Array(total);
    let i = 0;
    for (const x of rekaman) for (const v of x) pcm[i++] = Math.max(-1, Math.min(1, v)) * 32767;

    try {
      const res = await fetch('/api/stt', {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: pcm
      });
      const d = await res.json();
      if (!d.success) throw new Error(d.error);
      // Mic keburu mati (misalnya asistennya lagi ngomong): buang.
      if (d.text && !sesi.mati) this.kirim(d.text, true);
    } catch (e) {
      this.onerror?.({ error: 'stt', message: e.message });
    }
  }

  kirim(transcript, isFinal) {
    this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript }], { isFinal })] });
  }
}
