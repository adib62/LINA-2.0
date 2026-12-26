import asyncio
import cv2
import time
import shutil
import tempfile

from contextlib import contextmanager
from pathlib import Path
from fastapi import APIRouter, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi import UploadFile, File
from fastapi.responses import StreamingResponse

from app.core.camera import capture_frame, kamera_aktif, matikan_kamera, nyalakan_kamera, sesi_kamera
from app.core.frame import get_latest_frame
from app.models.vision import AnalyzeResponse
from app.services.vision_service import analyze_frame
from app.services.capture_service import save_frame
from app.services.screenshot_service import analyze_screenshot
from app.services.desktop_ocr_service import analyze_desktop, analyze_desktop_full
from app.services.ocr_formatter import format_ocr_result
from app.services.webcam_service import analyze_webcam
from app.services.vision_ai import describe_image
from app.services.photo_service import analyze_photo
from app.services.stt_service import transcribe

router = APIRouter()


@contextmanager
def simpan_sementara(file: UploadFile):
    """Nama dari pengirim gak dipakai sama sekali, cuma ekstensinya. Dihapus begitu selesai."""
    akhiran = Path(file.filename or "").suffix.lower()
    if akhiran not in {".jpg", ".jpeg", ".png", ".webp", ".bmp"}:
        akhiran = ".img"
    with tempfile.NamedTemporaryFile(suffix=akhiran) as temp:
        shutil.copyfileobj(file.file, temp)
        temp.flush()
        yield temp.name


@router.get("/")
def root():
    return {
        "service": "LINA Vision",
        "status": "running"
    }


@router.get("/health")
def health():
    return {
        "status": "ok"
    }
    

@router.get("/frame")
def frame():

    latest = get_latest_frame()

    if latest is None:
        return {
            "frame": False
        }

    return {
        "frame": True,
        "width": int(latest.shape[1]),
        "height": int(latest.shape[0])
    }
    
    
@router.get("/frame.jpg")
def frame_jpg():

    latest = get_latest_frame()

    if latest is None:
        return Response(
            status_code=404,
            content="No frame"
        )

    success, buffer = cv2.imencode(".jpg", latest)

    if not success:
        return Response(
            status_code=500,
            content="Encode failed"
        )

    return Response(
        content=buffer.tobytes(),
        media_type="image/jpeg"
    )
    
    
async def siaran(request: Request, sesi):
    """Kirim frame dari mode kamera ke layar. Kamera gak dinyalain di sini; cuma nonton yang udah nyala."""
    with sesi.cond:
        sesi.penonton += 1
    try:
        nomor = -1
        while sesi.hidup():
            if await request.is_disconnected():
                break
            jpeg = sesi.jpeg
            if jpeg and sesi.nomor != nomor:
                nomor = sesi.nomor
                yield b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + jpeg + b"\r\n"
            await asyncio.sleep(0.04)
    finally:
        with sesi.cond:
            sesi.penonton -= 1
        sesi.terakhir_ditonton = time.monotonic()


@router.get("/stream")
async def stream(request: Request):
    sesi = sesi_kamera()
    if sesi is None or not sesi.tetap:
        return Response(status_code=409, content="Mode kamera lagi mati")
    return StreamingResponse(
        siaran(request, sesi),
        media_type="multipart/x-mixed-replace; boundary=frame"
    )


@router.post("/kamera/nyala")
async def kamera_nyala():
    ok = await run_in_threadpool(nyalakan_kamera)
    if not ok:
        await run_in_threadpool(matikan_kamera)
    return {"success": ok, "aktif": ok, **({} if ok else {"error": "Webcam gak bisa dibuka."})}


@router.post("/kamera/mati")
async def kamera_mati():
    await run_in_threadpool(matikan_kamera)
    return {"success": True, "aktif": False}


@router.post("/kamera/status")
def kamera_status():
    return {"success": True, "aktif": kamera_aktif()}


@router.post("/pilot/ocr")
async def pilot_ocr(request: Request):
    """Tulisan di satu area layar plus letaknya, buat Pilot ngeklik jendela yang gak kebaca aksesibilitas."""
    import mss
    import numpy as np
    from app.services.ocr_service import read_text

    d = await request.json()
    area = {k: int(d.get(k, 0)) for k in ("x", "y", "w", "h")}
    if area["w"] < 10 or area["h"] < 10:
        return {"success": False, "error": "Area kosong."}

    def baca():
        with mss.mss() as sct:
            gambar = np.array(sct.grab({"left": area["x"], "top": area["y"], "width": area["w"], "height": area["h"]}))[:, :, :3]
        # Diperkecil kalau lebar: di CPU 1920 px makan ~13 dtk, 60%-nya ~5 dtk dengan hasil yang sama.
        skala = min(1.0, 1200 / gambar.shape[1])
        if skala < 1.0:
            gambar = cv2.resize(gambar, None, fx=skala, fy=skala, interpolation=cv2.INTER_AREA)
        hasil = []
        for kotak, teks, yakin in read_text(np.ascontiguousarray(gambar)):
            if yakin < 0.3 or not str(teks).strip():
                continue
            xs = [p[0] / skala for p in kotak]
            ys = [p[1] / skala for p in kotak]
            hasil.append({
                "teks": str(teks).strip(),
                "x": area["x"] + int(min(xs)), "y": area["y"] + int(min(ys)),
                "w": int(max(xs) - min(xs)), "h": int(max(ys) - min(ys)),
            })
        return hasil

    return {"success": True, "tulisan": await run_in_threadpool(baca)}


@router.post("/vision/analyze", response_model=AnalyzeResponse)
def analyze():
    return analyze_frame()

@router.post("/vision/capture")
def capture():
    
    path = save_frame()
    
    return {
        "success": True,
        "path": path
    }
    
@router.post("/vision/screenshot")
def screenshot(file: UploadFile = File(...)):

    with simpan_sementara(file) as file_path:
        result = analyze_screenshot(file_path)

    return {
        "success": True,
        "type": "screenshot",
        "ocr": format_ocr_result(result),
        "description": None
    }
    
@router.post("/vision/desktop")
def desktop():

    result = analyze_desktop_full()

    return {
        "success": True,
        "type": "Desktop",
        "ocr": format_ocr_result(result["ocr"]),
        "description": result["description"]
    }
    
@router.post("/vision/webcam")
def webcam():

    result = analyze_webcam()

    return {
        "success": True,
        "type": "webcam",
        "ocr": format_ocr_result(result["ocr"]),
        "description": result["description"]
    }
    

@router.post("/vision/photo")
def photo(file: UploadFile = File(...)):

    with simpan_sementara(file) as file_path:
        result = analyze_photo(file_path)

    return {
        "success": True,
        "type": "photo",
        "ocr": result["ocr"],
        "description": result["description"]
    }


@router.post("/stt")
async def stt(request: Request):
    return {"success": True, "text": await run_in_threadpool(transcribe, await request.body())}


@router.post("/vision/test-vlm")
def test_vlm():

    frame = capture_frame()

    if frame is None:
        return {
            "success": False,
            "message": "No frame available"
        }

    return {
        "success": True,
        "description": describe_image(frame)
    }