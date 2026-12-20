from app.services.desktop_service import capture_desktop
from app.services.ocr_service import read_text
from app.services.vision_ai import describe_image, SCREEN_PROMPT


def analyze_desktop():
    """OCR saja (kompat lama)."""
    image = capture_desktop()
    return read_text(image)


def analyze_desktop_full():
    """Tangkap layar lalu baca teks (OCR) + deskripsikan isi layar (VLM).

    Dipakai supaya LINA benar-benar 'melihat' monitor, bukan cuma baca teks mentah.
    """
    image = capture_desktop()
    ocr = read_text(image)
    description = describe_image(image, SCREEN_PROMPT)
    return {"ocr": ocr, "description": description}
