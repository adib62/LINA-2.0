"""Jalanin dari folder vision-service: .venv/bin/python -m unittest tests.test_stt"""
import unittest

from app.services.stt_service import rapikan_nama


class SalahDengar(unittest.TestCase):
    def test_nama_dibenerin(self):
        for t in ("Hello Kak Ito", "kai to, lagi apa", "ka ito."):
            self.assertIn("KAITO", rapikan_nama(t))

    def test_kata_biasa_aman(self):
        for t in ("kayak itu loh", "kaitan itu", "kakak itu baik", "Kak itu bisa?", "kata dia"):
            self.assertEqual(rapikan_nama(t), t)


if __name__ == "__main__":
    unittest.main()
