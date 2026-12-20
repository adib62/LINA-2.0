import threading
import time
from contextlib import contextmanager

import cv2

from app.config import settings
from app.core.frame import set_latest_frame

# Webcam cuma bisa dibuka satu pemakai dalam satu waktu.
_lock = threading.Lock()

# Frame-frame awal biasanya gelap karena auto-exposure belum stabil.
WARMUP_SECONDS = 0.8


def _try_open(index: int):
    """Coba buka satu device kamera di index tertentu. Return VideoCapture atau None."""
    cap = cv2.VideoCapture(index)
    if not cap.isOpened():
        cap.release()
        return None

    cap.set(cv2.CAP_PROP_FRAME_WIDTH, settings.FRAME_WIDTH)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, settings.FRAME_HEIGHT)
    cap.set(cv2.CAP_PROP_FPS, settings.FPS)
    return cap


def _find_camera():
    """Coba CAMERA_INDEX dulu, lalu scan index 0..5 (urutan /dev/videoN kadang bergeser)."""
    order = [settings.CAMERA_INDEX] + [i for i in range(0, 6) if i != settings.CAMERA_INDEX]

    for index in order:
        cap = _try_open(index)
        if cap is not None:
            print(f"Webcam nyala (index {index})")
            return cap

    print(f"⚠  Webcam gak ketemu (dicoba index {order}). "
          f"Cek `ls /dev/video*` / `v4l2-ctl --list-devices`, set CAMERA_INDEX di .env.")
    return None


@contextmanager
def open_camera():
    """Nyalain webcam selama blok `with`, lalu pasti dimatiin. None kalau gak ada/lagi dipakai."""
    if not _lock.acquire(timeout=5):
        yield None
        return

    cap = None
    try:
        cap = _find_camera()
        yield cap
    finally:
        if cap is not None:
            cap.release()
            print("Webcam mati")
        _lock.release()


def capture_frame():
    """Nyalain webcam sebentar, ambil satu frame, matiin lagi. None kalau gagal."""
    frame = None

    with open_camera() as cap:
        if cap is None:
            return None

        deadline = time.monotonic() + WARMUP_SECONDS
        while True:
            success, latest = cap.read()
            if success:
                frame = latest
            else:
                time.sleep(0.05)
            if time.monotonic() >= deadline:
                break

    if frame is not None:
        set_latest_frame(frame)
    return frame
