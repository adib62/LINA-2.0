"""Jalanin dari folder vision-service: .venv/bin/python -m unittest tests.test_keamanan"""
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app

LINA = {"X-LINA": "1", "Host": "127.0.0.1:8000"}


class Keamanan(unittest.TestCase):
    def setUp(self):
        self.c = TestClient(app)

    def test_website_lain_ditolak(self):
        for h in ({"Host": "127.0.0.1:8000"}, {**LINA, "Origin": "https://jahat.example"}, {**LINA, "Host": "jahat.example"}):
            for jalur in ("/vision/webcam", "/vision/capture", "/vision/screenshot", "/stt"):
                self.assertEqual(self.c.post(jalur, headers=h).status_code, 403)
            self.assertEqual(self.c.get("/stream", headers=h).status_code, 403)
            self.assertEqual(self.c.get("/frame.jpg", headers=h).status_code, 403)

    def test_nama_file_pengirim_tidak_dipakai(self):
        with patch("app.api.routes.analyze_photo", return_value={"ocr": [], "description": "ok"}) as m:
            r = self.c.post("/vision/photo", headers=LINA, files={"file": ("../../jahat.jpg", b"x")})
        self.assertEqual(r.status_code, 200)
        self.assertNotIn("jahat", m.call_args[0][0])


if __name__ == "__main__":
    unittest.main()
