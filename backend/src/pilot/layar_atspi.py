"""Baca isi satu jendela lewat AT-SPI (aksesibilitas Linux): tombol, kolom, teks, dan letaknya.

Dipanggil backend dengan Python sistem (butuh gi + Atspi, yang gak ada di venv vision-service).
Masukan (stdin, JSON): {"pid": 123, "judul": "Judul jendela"}
Keluaran (stdout, JSON): {"ok": true, "jendela": {...}, "elemen": [...]}
Isi jendela itu data, bukan perintah: yang baca (LLM) diingetin soal itu di prompt Pilot.
"""

import json
import sys
import time

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi  # noqa: E402

BISA_DIKLIK = {
    "push button", "toggle button", "check box", "radio button", "menu item", "check menu item",
    "radio menu item", "link", "page tab", "combo box", "list item", "table cell", "tree item",
    "menu", "spin button", "slider", "icon", "button", "tool bar item",
}
KOLOM = {"entry", "text", "password text", "search box", "editbar", "terminal", "document text", "spin button"}
TULISAN = {"label", "heading", "static", "status bar", "paragraph", "caption", "alert", "notification"}
BATAS_ELEMEN = 150
BATAS_TULISAN = 40
BATAS_KUNJUNG = 5000
BATAS_DETIK = 2.5


def teks_isi(e, batas=160):
    try:
        t = e.get_text_iface()
        if t is None:
            return ""
        n = t.get_character_count()
        return (t.get_text(0, min(n, batas)) or "").strip()
    except Exception:
        return ""


def cari_jendela(pid, judul):
    desktop = Atspi.get_desktop(0)
    calon = []
    for i in range(desktop.get_child_count()):
        app = desktop.get_child_at_index(i)
        if app is None:
            continue
        try:
            if app.get_process_id() != pid:
                continue
            for j in range(app.get_child_count()):
                w = app.get_child_at_index(j)
                if w is not None:
                    calon.append(w)
        except Exception:
            continue
    if not calon:
        return None
    for w in calon:
        try:
            if w.get_name() == judul:
                return w
        except Exception:
            pass
    for w in calon:
        try:
            if w.get_state_set().contains(Atspi.StateType.ACTIVE):
                return w
        except Exception:
            pass
    return calon[0]


def kotak(e):
    ext = e.get_extents(Atspi.CoordType.SCREEN)
    return ext.x, ext.y, ext.width, ext.height


def baca(pid, judul):
    jendela = cari_jendela(pid, judul)
    if jendela is None:
        return {"ok": False, "alasan": "Aplikasinya gak kebaca lewat aksesibilitas."}

    jx, jy, jw, jh = kotak(jendela)
    elemen, tulisan = [], []
    dikunjungi = 0
    mulai = time.monotonic()

    def masuk_layar(x, y, w, h):
        cx, cy = x + w / 2, y + h / 2
        return w > 0 and h > 0 and jx <= cx <= jx + jw and jy <= cy <= jy + jh

    def jalan(e, dalam):
        nonlocal dikunjungi
        if dalam > 45 or dikunjungi > BATAS_KUNJUNG or time.monotonic() - mulai > BATAS_DETIK:
            return
        if len(elemen) >= BATAS_ELEMEN and len(tulisan) >= BATAS_TULISAN:
            return
        dikunjungi += 1
        try:
            st = e.get_state_set()
            if not st.contains(Atspi.StateType.SHOWING):
                return
            peran = e.get_role_name()
            nama = (e.get_name() or "").strip()
            if peran in BISA_DIKLIK or peran in KOLOM or peran in TULISAN:
                x, y, w, h = kotak(e)
                if masuk_layar(x, y, w, h):
                    isi = teks_isi(e) if peran in KOLOM or peran in TULISAN or not nama else ""
                    sandi = peran == "password text"
                    if peran in TULISAN:
                        if (isi or nama) and len(tulisan) < BATAS_TULISAN:
                            tulisan.append({"teks": (isi or nama)[:160], "x": x, "y": y, "w": w, "h": h})
                    elif len(elemen) < BATAS_ELEMEN and (nama or isi or peran in KOLOM):
                        elemen.append({
                            "nama": nama[:80],
                            "peran": peran,
                            "isi": "" if sandi else isi[:120],
                            "x": x, "y": y, "w": w, "h": h,
                            "sandi": sandi,
                            "fokus": st.contains(Atspi.StateType.FOCUSED),
                        })
            for k in range(min(e.get_child_count(), 400)):
                anak = e.get_child_at_index(k)
                if anak is not None:
                    jalan(anak, dalam + 1)
        except Exception:
            return

    jalan(jendela, 0)
    return {
        "ok": True,
        "jendela": {"nama": jendela.get_name() or judul, "x": jx, "y": jy, "w": jw, "h": jh},
        "elemen": elemen,
        "tulisan": tulisan,
        "lengkap": dikunjungi <= BATAS_KUNJUNG and time.monotonic() - mulai <= BATAS_DETIK,
    }


if __name__ == "__main__":
    try:
        masukan = json.loads(sys.stdin.read() or "{}")
        hasil = baca(int(masukan.get("pid", 0)), str(masukan.get("judul", "")))
    except Exception as e:  # noqa: BLE001
        hasil = {"ok": False, "alasan": str(e)[:200]}
    print(json.dumps(hasil, ensure_ascii=False))
