import re
import threading

import numpy as np

from app.config import settings

_model = None
_lock = threading.Lock()


def transcribe(pcm: bytes) -> str:
    """Ubah rekaman (PCM 16-bit mono 16 kHz) jadi teks pakai Whisper lokal."""
    global _model

    audio = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0

    with _lock:
        # Dimuat pas pertama dipakai, biar gak makan RAM kalau mic gak pernah nyala.
        if _model is None:
            from faster_whisper import WhisperModel
            _model = WhisperModel(settings.WHISPER_MODEL, device="cpu", compute_type="int8")

        segments, _ = _model.transcribe(
            audio,
            language="id",
            # beam 5 sedikit lebih lambat (~0,7 detik) tapi jauh lebih jarang salah dengar.
            beam_size=5,
            vad_filter=True,
            condition_on_previous_text=False,
            # Contoh kata yang sering dipakai, biar "KAITO" gak jadi "Kak Ito" dan bahasa gaul kebaca.
            initial_prompt=(
                "Ngobrol santai sama KAITO dan LINA. Gw Dipe. Lu lagi ngapain? Nggak bisa tidur, kocak. "
                "Jam 10 ada kelas. Coba liat ini. Bukain Google, ingetin gw."
            ),
        )
        teks = " ".join(s.text.strip() for s in segments if s.no_speech_prob < 0.6).strip()
        return rapikan_nama(teks)


# Whisper sering dengar "KAITO" jadi "Kak Ito", "Kaito" jadi "Kai to", dst.
SALAH_DENGAR = re.compile(r"\b(?:kak?h?|kay?|kai)[\s-]*(?:ito|to|tou?)\b(?=[\s.,!?]|$)", re.I)


def rapikan_nama(teks: str) -> str:
    return SALAH_DENGAR.sub("KAITO", teks)
