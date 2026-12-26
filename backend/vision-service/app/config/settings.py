from dotenv import load_dotenv
import os

# Muat .env vision-service kalau ada, lalu fallback ke backend/.env supaya
# NVIDIA_API_KEY cukup diisi sekali di satu tempat (backend/.env).
load_dotenv()  # vision-service/.env
_backend_env = os.path.join(os.path.dirname(__file__), "..", "..", "..", ".env")
if os.path.exists(_backend_env):
    load_dotenv(_backend_env, override=False)

# ======================= WEBCAM =======================
# C720 HD Webcam = perangkat UVC biasa, muncul sebagai /dev/videoN di Linux.
# Biasanya index 0. Kalau salah device (misal ada kamera IR/virtual), ganti CAMERA_INDEX
# di .env. Cek device yang ada: `v4l2-ctl --list-devices` atau `ls /dev/video*`.
CAMERA_INDEX = int(os.getenv("CAMERA_INDEX", 0))
# Pilih kamera dari namanya (sebagian aja cukup, misal "C270"). Kosong: webcam USB didahulukan
# otomatis, kamera bawaan laptop cuma cadangan.
CAMERA_NAME = os.getenv("CAMERA_NAME", "").strip()
FRAME_WIDTH = int(os.getenv("FRAME_WIDTH", 1280))   # C720 native 1280x720
FRAME_HEIGHT = int(os.getenv("FRAME_HEIGHT", 720))
FPS = int(os.getenv("FPS", 30))
# Lama kamera nyala sebelum ambil gambar ("coba liat ini"): kasih waktu buat nyodorin barangnya.
CAMERA_WARMUP_SECONDS = float(os.getenv("CAMERA_WARMUP_SECONDS", 2.5))

# ======================= MIC APLIKASI DESKTOP =======================
# Whisper lokal. "base" lebih cepat tapi lebih sering salah dengar.
WHISPER_MODEL = os.getenv("WHISPER_MODEL", "small")

# ======================= VLM (mata LINA) =======================
# Provider buat deskripsi gambar (apa yang LINA "lihat"):
#   "nvidia" -> pakai NVIDIA NIM (disarankan, ala JARVIS)
#   "ollama" -> pakai model lokal (riven/smolvlm) via Ollama
#   "auto"   -> NVIDIA kalau NVIDIA_API_KEY ada, selain itu Ollama
VLM_PROVIDER = os.getenv("VLM_PROVIDER", "auto").lower()

NVIDIA_API_KEY = os.getenv("NVIDIA_API_KEY", "")
NVIDIA_BASE_URL = os.getenv(
    "NVIDIA_BASE_URL", "https://integrate.api.nvidia.com/v1"
).rstrip("/")
# Vision-language model NVIDIA (multimodal). Nemotron 3.5 Super VL = model VL yang
# tersedia & powerful di katalog NVIDIA saat ini.
NVIDIA_VLM_MODEL = os.getenv("NVIDIA_VLM_MODEL", "nvidia/nemotron-3.5-super-vl-120b-a12b")

# Model VLM lokal (fallback saat NVIDIA gagal/outage, atau provider=ollama).
# qwen2.5vl:3b = multilingual (bagus buat Bahasa Indonesia) & cukup ringan buat CPU.
OLLAMA_HOST = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434")
OLLAMA_VLM_MODEL = os.getenv("OLLAMA_VLM_MODEL", "qwen2.5vl:3b")


def resolved_vlm_provider() -> str:
    """Tentukan provider VLM efektif dari VLM_PROVIDER + ketersediaan key."""
    if VLM_PROVIDER == "nvidia":
        return "nvidia"
    if VLM_PROVIDER == "ollama":
        return "ollama"
    # auto
    return "nvidia" if NVIDIA_API_KEY else "ollama"
