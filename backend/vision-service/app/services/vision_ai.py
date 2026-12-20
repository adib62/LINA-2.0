import base64
import os
import time

import cv2
import httpx

from app.config import settings

try:
    # Ollama dipakai cuma kalau provider-nya ollama / fallback.
    from ollama import Client as OllamaClient
except Exception:  # pragma: no cover
    OllamaClient = None


# Prompt default: deskripsi umum (dipakai webcam & foto upload).
DETAIL_PROMPT = (
    "Jelaskan gambar ini secara detail dalam Bahasa Indonesia. Sebutkan: "
    "objek/alat/orang yang terlihat, aktivitas atau langkah yang sedang dilakukan, "
    "dan teks/angka yang terlihat di gambar (misal label, hasil pengukuran, tulisan). "
    "Tulis dalam beberapa kalimat, bukan cuma satu kalimat singkat."
)

# Prompt khusus layar monitor (dipakai saat LINA 'melihat' desktop).
SCREEN_PROMPT = (
    "Ini tangkapan layar monitor komputer. Jelaskan dalam Bahasa Indonesia apa yang "
    "sedang ditampilkan: aplikasi/jendela yang terbuka, isi utama di layar, teks penting, "
    "tombol/menu, dan apa yang kemungkinan sedang dikerjakan pengguna. Ringkas tapi informatif."
)

_ollama_client = None


def _get_ollama():
    global _ollama_client
    if _ollama_client is None:
        if OllamaClient is None:
            raise RuntimeError("Paket 'ollama' tidak tersedia.")
        _ollama_client = OllamaClient(host=settings.OLLAMA_HOST)
    return _ollama_client


def _prepare_frame(frame, max_width: int):
    """Resize frame biar payload VLM ringan + inferensi cepat."""
    height, width = frame.shape[:2]
    print(f"[Vision] Resolusi asli : {width}x{height}")

    if width > max_width:
        scale = max_width / width
        frame = cv2.resize(frame, (int(width * scale), int(height * scale)))

    print(f"[Vision] Resolusi kirim : {frame.shape[1]}x{frame.shape[0]}")
    return frame


def _encode_jpeg_b64(frame, quality: int = 80) -> str:
    ok, buffer = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        raise RuntimeError("Gagal encode frame ke JPEG.")
    return base64.b64encode(buffer.tobytes()).decode("ascii")


def _describe_nvidia(frame, prompt: str) -> str:
    """Kirim gambar ke VLM NVIDIA (OpenAI-compatible, format content-array)."""
    # Layar butuh resolusi lebih biar tulisannya kebaca; foto/webcam cukup 640px.
    frame = _prepare_frame(frame, max_width=1280 if prompt == SCREEN_PROMPT else 640)
    image_b64 = _encode_jpeg_b64(frame, quality=80)

    # Format standar OpenAI: array konten teks + image_url data-URI base64.
    # (Nemotron VL NVIDIA pakai format ini, BUKAN tag <img> inline ala Llama lama.)
    payload = {
        "model": settings.NVIDIA_VLM_MODEL,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {
                        "type": "image_url",
                        "image_url": {"url": f"data:image/jpeg;base64,{image_b64}"},
                    },
                ],
            }
        ],
        "max_tokens": 512,
        "temperature": 0.2,
        "top_p": 0.7,
        "stream": False,
        # Nemotron VL = reasoning model; matikan "thinking" biar jawaban langsung keisi.
        "chat_template_kwargs": {"thinking": False},
    }

    headers = {
        "Authorization": f"Bearer {settings.NVIDIA_API_KEY}",
        "Accept": "application/json",
        "Content-Type": "application/json",
    }

    start = time.time()
    resp = None
    # Moderasi gambar NVIDIA kadang balas 5xx sesaat (mis. 503 "content safety screening
    # temporarily unavailable"). Retry singkat biar kedipan transien sembuh sendiri.
    with httpx.Client(timeout=60.0) as client:
        for attempt in range(3):
            resp = client.post(
                f"{settings.NVIDIA_BASE_URL}/chat/completions",
                headers=headers,
                json=payload,
            )
            if resp.status_code < 500:
                break
            print(f"[Vision] NVIDIA {resp.status_code} (coba {attempt + 1}/3), ulangi...")
            time.sleep(2)
    print(f"[Vision] Inferensi NVIDIA : {time.time() - start:.2f} detik")

    if resp.status_code >= 400:
        raise RuntimeError(f"NVIDIA VLM error {resp.status_code}: {resp.text[:300]}")

    data = resp.json()
    msg = data["choices"][0]["message"]
    text = msg.get("content") or msg.get("reasoning_content") or ""
    return text.strip()


def _describe_ollama(frame, prompt: str) -> str:
    """Fallback lokal via Ollama (default qwen2.5vl:3b). Jalan di CPU, jadi lambat —
    model dijaga tetap warm (keep_alive) biar panggilan berikutnya gak reload dari nol."""
    # 448px = kompromi detail vs kecepatan di CPU (lebih besar = lebih lambat).
    frame = _prepare_frame(frame, max_width=448)

    import tempfile

    with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as temp:
        cv2.imwrite(temp.name, frame)
        image_path = temp.name

    start = time.time()
    try:
        response = _get_ollama().chat(
            model=settings.OLLAMA_VLM_MODEL,
            messages=[{"role": "user", "content": prompt, "images": [image_path]}],
            # Jaga model tetap di RAM 30 menit; batasi output biar gak ngelantur/kelamaan.
            keep_alive="30m",
            options={"num_predict": 220, "temperature": 0.2},
        )
    finally:
        os.unlink(image_path)
    print(f"[Vision] Inferensi Ollama : {time.time() - start:.2f} detik")
    return response["message"]["content"]


def describe_image(frame, prompt: str = DETAIL_PROMPT) -> str:
    """
    Deskripsikan sebuah frame (webcam / layar / foto) jadi teks.
    Provider dipilih dari settings (NVIDIA utama, Ollama fallback).
    """
    provider = settings.resolved_vlm_provider()

    if provider == "nvidia":
        try:
            return _describe_nvidia(frame, prompt)
        except Exception as e:
            print(f"[Vision] NVIDIA VLM gagal ({e}); coba fallback Ollama...")
            try:
                return _describe_ollama(frame, prompt)
            except Exception as e2:
                # Dua-duanya gagal: balikin kosong biar OCR (kalau ada) tetap kepakai
                # dan caller bisa kasih pesan yang rapi, bukan nempelin teks error.
                print(f"[Vision] Ollama fallback juga gagal ({e2}).")
                return ""

    try:
        return _describe_ollama(frame, prompt)
    except Exception as e:
        print(f"[Vision] VLM (ollama) gagal ({e}).")
        return ""
