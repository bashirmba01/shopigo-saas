const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const http = require('http');

// Custom user data directory for School & Madrasa ERP
const customUserData = path.join(app.getPath('appData'), 'SchoolMadrasaDesktopApp');
app.setPath('userData', customUserData);
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
app.commandLine.appendSwitch('disable-http-cache');

// Single instance lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;
const TARGET_URL = process.env.SCHOOL_APP_URL || 'http://localhost:5173/?pack=campus';
const ICON_PATH = path.resolve(__dirname, '../../madrasa_cloud_web/public/assets/app.ico');

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 1024,
    minHeight: 700,
    title: 'School & Islamic Madrasa ERP — MBA Software Hub',
    icon: ICON_PATH,
    backgroundColor: '#0f172a',
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      zoomFactor: 1.0,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  // Polling check to ensure Vite dev server is responsive before showing
  function loadAppWithRetry(retriesLeft = 30) {
    if (!mainWindow) return;

    http.get(TARGET_URL, (res) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.loadURL(TARGET_URL).then(() => {
          mainWindow.show();
          mainWindow.focus();
        }).catch((err) => {
          console.error('loadURL failed, retrying...', err);
          if (retriesLeft > 0) setTimeout(() => loadAppWithRetry(retriesLeft - 1), 600);
        });
      }
    }).on('error', () => {
      if (retriesLeft > 0) {
        setTimeout(() => loadAppWithRetry(retriesLeft - 1), 600);
      } else {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.loadURL(TARGET_URL);
          mainWindow.show();
        }
      }
    });
  }

  loadAppWithRetry();

  // Reset zoom factor on finish load
  mainWindow.webContents.on('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.setZoomFactor(1.0);
    }
  });

  // F12 or Ctrl+Shift+I to open DevTools
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if ((input.control && input.shift && input.key.toLowerCase() === 'i') || input.key === 'F12') {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  // Open external links in default OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      shell.openExternal(url);
    } catch (err) {
      console.error('Failed to open external URL:', err);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers
ipcMain.handle('print-page', async (event, options = {}) => {
  if (!mainWindow) return { success: false, error: 'Window not ready' };
  try {
    mainWindow.webContents.print({
      silent: false,
      printBackground: true,
      ...options,
    });
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('get-app-version', () => app.getVersion());

app.whenReady().then(() => {
  createWindow();

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
