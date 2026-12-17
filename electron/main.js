const { app, BrowserWindow, globalShortcut, ipcMain, Menu, session } = require('electron');
const path = require('path');

const WINDOWED = process.argv.includes('--windowed');
let win = null;

// single instance
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 720,
    show: false,
    fullscreen: !WINDOWED,
    kiosk: !WINDOWED,
    autoHideMenuBar: true,
    backgroundColor: '#070a0e',
    title: 'AIM DEMO',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  Menu.setApplicationMenu(null);
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, '..', 'src', 'renderer', 'index.html'));
  win.once('ready-to-show', () => { win.show(); win.focus(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  // keep pointer lock / fullscreen permissions local only
  win.on('closed', () => { win = null; });
}

function quitApp() { app.quit(); }
ipcMain.on('aimdemo:quit', quitApp);

app.whenReady().then(() => {
  // block any network request that is not local (the app is fully offline)
  session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
    const u = details.url;
    cb({ cancel: !(u.startsWith('file://') || u.startsWith('devtools://') || u.startsWith('data:') || u.startsWith('blob:')) });
  });
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    cb(['pointerLock', 'fullscreen', 'keyboardLock'].includes(permission));
  });
  createWindow();
  // hidden quit shortcut for staff
  globalShortcut.register('Control+Shift+Q', quitApp);
  globalShortcut.register('Alt+F4', quitApp);
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
