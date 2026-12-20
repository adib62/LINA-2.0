/* Jendela aplikasi LINA/KAITO: menampilkan halaman dari backend lokal, terpisah dari Chrome/Firefox. */
const { app, BrowserWindow, Menu, session, shell } = require('electron');

const URL_APP = process.env.LINA_URL || 'http://localhost:5000';
const ASAL = new URL(URL_APP).origin;
const punyaKita = url => { try { return new URL(url).origin === ASAL; } catch { return false; } };

// Suara jawaban boleh diputar tanpa nunggu klik.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let win = null;

function buatJendela() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 420, minHeight: 520,
    title: 'LINA', backgroundColor: '#1e1f22',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });

  const web = win.webContents;

  // Backend butuh beberapa detik buat nyala, jadi dicoba terus sampai kebuka.
  web.on('did-fail-load', (_e, kode, _d, _url, utama) => {
    if (utama && kode !== -3) setTimeout(() => { if (win) win.loadURL(URL_APP).catch(() => {}); }, 1000);
  });

  // Link luar dibuka di browser biasa, file hasil buatan LINA langsung diunduh.
  web.setWindowOpenHandler(({ url }) => {
    if (punyaKita(url)) web.downloadURL(url);
    else if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  web.on('will-navigate', (e, url) => { if (!punyaKita(url)) e.preventDefault(); });

  web.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown') return;
    if (k.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (k.key === 'F5') { web.reload(); e.preventDefault(); }
  });

  win.on('closed', () => { win = null; });
  win.loadURL(URL_APP).catch(() => {});
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);

    // Cuma mikrofon dan notifikasi, dan cuma buat halaman LINA. Kamera diurus vision-service.
    const boleh = (izin, asal, jenis) =>
      punyaKita(asal) && (izin === 'notifications' || (izin === 'media' && !jenis.includes('video')));
    session.defaultSession.setPermissionRequestHandler((_w, izin, cb, d) =>
      cb(boleh(izin, d.requestingUrl, d.mediaTypes || [])));
    session.defaultSession.setPermissionCheckHandler((_w, izin, asal, d) =>
      boleh(izin, asal, [d.mediaType || '']));

    buatJendela();
  });

  app.on('window-all-closed', () => app.quit());
}
