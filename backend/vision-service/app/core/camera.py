import glob
import os
import re
import threading
import time
from collections import deque
from contextlib import contextmanager

import cv2

from app.config import settings
from app.core.frame import set_latest_frame

# Webcam cuma bisa dibuka satu pemakai dalam satu waktu.
_lock = threading.Lock()

# Berapa lama kamera nyala sebelum gambarnya diambil. Frame awal gelap karena auto-exposure
# belum stabil, dan orangnya juga butuh waktu buat nyodorin barangnya ke kamera.
WARMUP_SECONDS = settings.CAMERA_WARMUP_SECONDS
# Dari sekian detik terakhir, diambil frame paling tajam (biar gak blur karena tangan gerak).
PILIH_SECONDS = 0.8
# Kalau masih gelap pas waktunya habis, tunggu lagi paling lama segini.
TAMBAHAN_GELAP_SECONDS = 2.0
BATAS_GELAP = 25   # rata-rata kecerahan 0..255
# Pas kamera udah nyala lama: tunggu segini biar yang dilihat frame sesudah ditanya, bukan sebelumnya.
SEGAR_SECONDS = 0.6
# Mode kamera dibiarin nyala, tapi kalau gak ada layar yang nampilin (UI ditutup), dimatiin.
TANPA_PENONTON_SECONDS = 30


def _ketajaman(frame) -> float:
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    return cv2.Laplacian(gray, cv2.CV_64F).var()


def _kecerahan(frame) -> float:
    return float(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY).mean())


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


def _kamera_linux():
    """[(index, nama)] kamera di /sys/class/video4linux, tanpa node metadata (cuma node video utama)."""
    hasil = []
    for d in sorted(glob.glob("/sys/class/video4linux/video*"), key=lambda x: int(re.sub(r"\D", "", x) or 0)):
        try:
            nama = open(os.path.join(d, "name")).read().strip()
            utama = open(os.path.join(d, "index")).read().strip() == "0"
        except OSError:
            continue
        if utama:
            hasil.append((int(re.sub(r"\D", "", os.path.basename(d))), nama))
    return hasil


def _urutan_kamera():
    """Webcam luar (USB) didahulukan; kamera bawaan laptop & IR cuma cadangan.

    Nomor /dev/videoN geser tergantung urutan colok, jadi dipilih dari namanya.
    CAMERA_NAME di .env (sebagian nama, misal "C270") ngalahin semuanya.
    """
    daftar = _kamera_linux()
    if not daftar:
        return [settings.CAMERA_INDEX] + [i for i in range(0, 10) if i != settings.CAMERA_INDEX]

    def skor(item):
        index, nama = item
        n = nama.lower()
        if settings.CAMERA_NAME and settings.CAMERA_NAME.lower() in n:
            return 0
        if " ir " in f" {n} " or "infrared" in n:
            return 4   # kamera IR cuma gambar hitam-putih buat face unlock
        if "integrated" in n or "built-in" in n or "internal" in n:
            return 2
        return 1

    return [index for index, _ in sorted(daftar, key=lambda x: (skor(x), x[0]))]


def _find_camera():
    order = _urutan_kamera()
    for index in order:
        cap = _try_open(index)
        if cap is not None:
            print(f"Webcam nyala (/dev/video{index})")
            return cap

    print(f"⚠  Webcam gak ketemu (dicoba index {order}). "
          f"Cek `v4l2-ctl --list-devices`, atau set CAMERA_NAME / CAMERA_INDEX di .env.")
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


class _Sesi:
    """Kamera yang nyala terus di thread sendiri; frame terbarunya disimpan buat dilihat & disiarkan."""

    def __init__(self):
        self.stop = threading.Event()
        self.siap = threading.Event()
        self.gagal = False
        self.tetap = False   # True: mode kamera (nyala sampai disuruh mati), False: cuma buat sekali jepret
        self.mulai = time.monotonic()
        self.frames = deque()   # (waktu, frame) selama PILIH_SECONDS terakhir
        self.jpeg = None
        self.nomor = 0
        self.penonton = 0
        self.terakhir_ditonton = time.monotonic()
        self.cond = threading.Condition()
        self.thread = threading.Thread(target=self._jalan, daemon=True)

    def _jalan(self):
        try:
            with open_camera() as cap:
                if cap is None:
                    self.gagal = True
                    return
                self.mulai = time.monotonic()
                gagal_baca = 0
                while not self.stop.is_set():
                    ok, frame = cap.read()
                    now = time.monotonic()
                    if not ok:
                        gagal_baca += 1
                        if gagal_baca > 60:   # kamera dicabut / macet
                            print("Webcam gak ngasih gambar lagi")
                            break
                        time.sleep(0.05)
                        continue
                    gagal_baca = 0

                    jpeg = None
                    if self.penonton:
                        self.terakhir_ditonton = now
                        ok_jpg, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 75])
                        jpeg = buf.tobytes() if ok_jpg else None

                    with self.cond:
                        self.frames.append((now, frame))
                        while self.frames[0][0] < now - PILIH_SECONDS:
                            self.frames.popleft()
                        if jpeg:
                            self.jpeg = jpeg
                        self.nomor += 1
                        self.cond.notify_all()
                    self.siap.set()

                    if self.tetap and not self.penonton and now - self.terakhir_ditonton > TANPA_PENONTON_SECONDS:
                        print("Mode kamera gak ditonton siapa-siapa, dimatiin")
                        break
        finally:
            self.stop.set()
            self.siap.set()
            with self.cond:
                self.cond.notify_all()

    def hidup(self) -> bool:
        return not self.stop.is_set()

    def ambil(self):
        """Tunggu kamera stabil & frame baru masuk, lalu balikin frame paling tajam."""
        self.siap.wait(timeout=8)
        siap = max(self.mulai + WARMUP_SECONDS, time.monotonic() + SEGAR_SECONDS)
        batas = siap + TAMBAHAN_GELAP_SECONDS

        with self.cond:
            while not self.stop.is_set():
                now = time.monotonic()
                if now >= siap and self.frames:
                    if now >= batas or _kecerahan(self.frames[-1][1]) >= BATAS_GELAP:
                        break
                elif now >= batas:
                    break
                self.cond.wait(timeout=0.2)
            calon = list(self.frames)

        if not calon:
            return None
        print(f"Webcam: pilih dari {len(calon)} frame")
        return max(calon, key=lambda c: _ketajaman(c[1]))[1]


_sesi = None
_sesi_lock = threading.Lock()


def sesi_kamera():
    """Sesi kamera yang lagi jalan, atau None."""
    s = _sesi
    return s if s is not None and s.hidup() else None


def kamera_aktif() -> bool:
    """Mode kamera (nyala sampai disuruh mati) lagi jalan?"""
    s = sesi_kamera()
    return s is not None and s.tetap


def nyalakan_kamera(tetap: bool = True) -> bool:
    """Nyalain kamera (atau pakai yang udah nyala). tetap=True: mode kamera, gak mati sendiri."""
    global _sesi
    with _sesi_lock:
        s = sesi_kamera()
        if s is None:
            s = _sesi = _Sesi()
            s.thread.start()
        if tetap:
            s.tetap = True
            s.terakhir_ditonton = time.monotonic()
    s.siap.wait(timeout=8)
    return s.hidup() and not s.gagal and bool(s.frames)


def matikan_kamera(hanya_sementara: bool = False):
    """Matiin kamera. hanya_sementara=True: jangan matiin kalau udah jadi mode kamera."""
    global _sesi
    with _sesi_lock:
        s = _sesi
        if s is None or (hanya_sementara and s.tetap):
            return
        _sesi = None
    s.stop.set()
    s.thread.join(timeout=3)


def capture_frame():
    """Ambil satu frame. Mode kamera nyala: pakai kamera itu. Kalau gak: nyala sebentar, lalu mati."""
    s = sesi_kamera()
    if s is None:
        if not nyalakan_kamera(tetap=False):
            matikan_kamera(hanya_sementara=True)
            return None
        s = sesi_kamera()
    try:
        frame = s.ambil() if s is not None else None
    finally:
        matikan_kamera(hanya_sementara=True)

    if frame is not None:
        set_latest_frame(frame)
    return frame
