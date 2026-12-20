#!/usr/bin/env bash
# Jalanin backend (Node/TS) + vision-service (Python) + VoiceVox bareng dalam satu perintah.
# Jalan di Windows (Git Bash) maupun Linux tanpa perubahan.
#
# Pemakaian:
#   ./start.sh              -> semuanya
#   ./start.sh --no-vision  -> tanpa vision-service
#   ./start.sh --no-voice   -> tanpa VoiceVox (LINA gak bersuara)
#   ./start.sh --no-app     -> tanpa jendela aplikasi (buka sendiri di browser)
# Opsi di atas bisa digabung. Lokasi VoiceVox bisa diganti lewat env VOICEVOX_DIR.
#
# Ctrl+C sekali, atau nutup jendela aplikasinya, bakal matiin semuanya.

set -e

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
VISION_DIR="$BACKEND_DIR/vision-service"

SKIP_VISION=0
SKIP_VOICE=0
SKIP_APP=0
for arg in "$@"; do
    case "$arg" in
        --no-vision) SKIP_VISION=1 ;;
        --no-voice)  SKIP_VOICE=1 ;;
        --no-app)    SKIP_APP=1 ;;
        *) echo "Opsi gak dikenal: $arg (yang ada: --no-vision, --no-voice, --no-app)"; exit 1 ;;
    esac
done

VOICEVOX_DIR="${VOICEVOX_DIR:-$HOME/.voicevox/engine/linux-cpu-x64}"

PYTHON_BIN="python3"
command -v python3 >/dev/null 2>&1 || PYTHON_BIN="python"

pids=()

# Matiin proses beserta anak-anaknya (npx dan run.py punya proses anak sendiri).
matikan() {
    local anak
    for anak in $(pgrep -P "$1" 2>/dev/null); do matikan "$anak"; done
    kill "$1" 2>/dev/null || true
}

cleanup() {
    echo ""
    echo "Menghentikan semua servis..."
    for pid in "${pids[@]}"; do
        matikan "$pid"
    done
    exit 0
}
trap cleanup INT TERM

echo "== LINA =="

if [ ! -d "$BACKEND_DIR/node_modules" ]; then
    echo "[!] backend/node_modules belum ada. Jalanin dulu: cd backend && npm install"
    exit 1
fi

if [ "$SKIP_VISION" -eq 0 ]; then
    if [ -d "$VISION_DIR" ]; then
        # Pakai virtualenv vision-service kalau ada (.venv), jatuh balik ke python sistem.
        VISION_PY="$PYTHON_BIN"
        if [ -x "$VISION_DIR/.venv/bin/python" ]; then
            VISION_PY="$VISION_DIR/.venv/bin/python"
            echo "[vision-service] pakai venv: $VISION_DIR/.venv"
        else
            echo "[!] venv vision-service belum ada. Bikin dulu:"
            echo "    cd vision-service && python3.13 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt"
        fi

        # VLM utama LINA = NVIDIA (butuh NVIDIA_API_KEY di backend/.env). Ollama cuma fallback opsional.
        if ! curl -s -o /dev/null "http://127.0.0.1:11434" 2>/dev/null; then
            echo "[i] Ollama gak jalan di :11434 (gak masalah — LINA pakai NVIDIA buat VLM;"
            echo "    Ollama cuma dipakai sebagai fallback kalau NVIDIA gagal/gak ada key)."
        fi

        echo "[vision-service] starting on :8000 ..."
        (cd "$VISION_DIR" && "$VISION_PY" run.py) &
        pids+=($!)
        sleep 1
    else
        echo "[!] Folder vision-service gak ketemu, dilewati."
    fi
else
    echo "[vision-service] dilewati (--no-vision)"
fi

if [ "$SKIP_VOICE" -eq 1 ]; then
    echo "[voicevox] dilewati (--no-voice)"
elif curl -s -m 2 -o /dev/null "http://127.0.0.1:50021/version"; then
    echo "[voicevox] udah jalan di :50021, dipakai yang itu"
elif [ -x "$VOICEVOX_DIR/run" ]; then
    echo "[voicevox] starting on :50021 ..."
    (cd "$VOICEVOX_DIR" && exec ./run --host 127.0.0.1 --port 50021) &
    pids+=($!)
else
    echo "[!] VoiceVox gak ketemu di $VOICEVOX_DIR, LINA jalan tanpa suara."
fi

echo "[backend] starting on :5000 ..."
(cd "$BACKEND_DIR" && npx ts-node src/main.ts) &
pids+=($!)

echo ""
if [ "$SKIP_APP" -eq 0 ] && [ -d "$ROOT_DIR/desktop/node_modules/electron" ]; then
    echo "Jendela aplikasi kebuka bentar lagi. Tutup jendelanya (atau Ctrl+C) buat matiin semua."
    echo ""
    (cd "$ROOT_DIR/desktop" && exec node_modules/.bin/electron .) &
    APP_PID=$!
    pids+=($APP_PID)
    wait "$APP_PID" || true
    cleanup
fi

[ "$SKIP_APP" -eq 1 ] || echo "[!] Aplikasi desktop belum dipasang. Jalanin: cd desktop && npm install"
echo "Semua servis jalan. Buka http://localhost:5000 - Ctrl+C buat matiin semua."
echo ""

wait
