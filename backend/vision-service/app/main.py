from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.api.routes import router

app = FastAPI(
    title="LINA Vision Service",
    version="1.0.0"
)

LOKAL = {"127.0.0.1", "localhost", "[::1]"}
TERBUKA = {"/", "/health"}


@app.middleware("http")
async def hanya_lina(request: Request, call_next):
    """Cuma backend LINA yang boleh masuk, bukan website yang kebetulan dibuka di browser.

    Website lain gak bisa nambahin header X-LINA tanpa izin CORS (yang gak pernah dikasih),
    dan Host dicek buat nangkal domain luar yang diarahkan ke 127.0.0.1 (DNS rebinding).
    """
    host = request.headers.get("host", "").rsplit(":", 1)[0]
    if host not in LOKAL:
        return JSONResponse({"detail": "Ditolak."}, status_code=403)
    if request.url.path not in TERBUKA and (
        request.headers.get("x-lina") != "1" or "origin" in request.headers
    ):
        return JSONResponse({"detail": "Ditolak."}, status_code=403)
    return await call_next(request)


app.include_router(router)


# Webcam sengaja gak dibuka di sini; nyalanya cuma pas diminta (core/camera.py).
