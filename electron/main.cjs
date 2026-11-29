const {app, BrowserWindow, session, shell} = require('electron');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');

let mainWindow = null;

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      const port = address && typeof address === 'object' ? address.port : 3000;
      srv.close(() => resolve(port));
    });
  });
}

function waitForServer(port, attempts = 30) {
  return new Promise((resolve, reject) => {
    let remaining = attempts;
    const ping = () => {
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
        } else {
          retry();
        }
      });
      req.on('error', retry);
      req.end();
    };
    const retry = () => {
      remaining -= 1;
      if (remaining <= 0) {
        reject(new Error('No se pudo iniciar el servidor local de KRONOS en Windows.'));
      } else {
        setTimeout(ping, 250);
      }
    };
    ping();
  });
}

async function createMainWindow(port) {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowed = ['media', 'mediaKeySystem', 'geolocation', 'notifications', 'clipboard-sanitized-write'];
    callback(allowed.includes(permission));
  });

  const iconPath = path.join(__dirname, '..', 'public', 'kronos-icon-512.png');
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 390,
    minHeight: 680,
    title: 'KRONOS - Control de Flotas',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    backgroundColor: '#f8fafc',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({url}) => {
    const isAuthPopup =
      url.startsWith('https://accounts.google.com') ||
      url.includes('firebaseapp.com/__/auth') ||
      url.startsWith(`http://127.0.0.1:${port}`);

    if (isAuthPopup) {
      return {action: 'allow'};
    }
    shell.openExternal(url);
    return {action: 'deny'};
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}/`);
}

app.whenReady().then(async () => {
  app.setAppUserModelId('com.kronos.flotas');

  const port = await findFreePort();
  process.env.NODE_ENV = 'production';
  process.env.PORT = String(port);
  process.env.KRONOS_DATA_DIR = path.join(app.getPath('userData'), 'kronos-data');
  process.env.KRONOS_DIST_DIR = path.join(__dirname, '..', 'dist');

  const bundlePath = path.join(__dirname, 'server.bundle.cjs');
  if (fs.existsSync(bundlePath)) {
    require(bundlePath);
  } else {
    throw new Error('Falta electron/server.bundle.cjs. Ejecuta npm run build antes de empaquetar.');
  }

  await waitForServer(port);
  await createMainWindow(port);

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createMainWindow(port);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
