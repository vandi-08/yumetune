const { app, BrowserWindow, ipcMain, dialog, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { readMetadata } = require('./metadata.js');

const SUPPORTED_EXT = ['.mp3', '.wav', '.flac'];

let mainWindow;

function getUserDataFile(name) {
  return path.join(app.getPath('userData'), name);
}

function loadJSON(file, fallback) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    return JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}

function saveJSON(file, data) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (e) {
    return false;
  }
}

// Register a privileged custom protocol so the renderer can safely
// stream local audio/image files without exposing raw file:// access.
protocol.registerSchemesAsPrivileged([
  { scheme: 'yumefile', privileges: { standard: true, stream: true, bypassCSP: true, supportFetchAPI: true } }
]);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#00000000',
    transparent: true,
    icon: path.join(__dirname, 'assets/icons/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile('index.html');
  // mainWindow.webContents.openDevTools({ mode: 'detach' });
}

app.whenReady().then(() => {
  // yumefile://local/<url-encoded-absolute-path> -> streams the local file
  protocol.handle('yumefile', (request) => {
    try {
      const url = new URL(request.url);
      const encodedPath = url.pathname.startsWith('/') ? url.pathname.slice(1) : url.pathname;
      const filePath = decodeURIComponent(encodedPath);
      return net.fetch(pathToFileURL(filePath).href);
    } catch (e) {
      return new Response('Not found', { status: 404 });
    }
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// --- Window controls (custom titlebar, since frame:false) ---
ipcMain.on('win:minimize', () => mainWindow && mainWindow.minimize());
ipcMain.on('win:maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('win:close', () => mainWindow && mainWindow.close());

// --- File dialogs ---
ipcMain.handle('dialog:openFiles', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Add music to YumeTune',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'flac'] }]
  });
  if (result.canceled) return [];
  return result.filePaths;
});

ipcMain.handle('dialog:openFolder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Add a folder of music to YumeTune',
    properties: ['openDirectory']
  });
  if (result.canceled) return [];
  const dir = result.filePaths[0];
  const found = [];
  function walk(d) {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const entry of entries) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (SUPPORTED_EXT.includes(path.extname(entry.name).toLowerCase())) found.push(full);
    }
  }
  walk(dir);
  return found;
});

// --- Metadata ---
ipcMain.handle('meta:read', async (event, filePath) => {
  return readMetadata(filePath);
});

ipcMain.handle('meta:readBatch', async (event, filePaths) => {
  return filePaths.map((p) => ({ path: p, meta: readMetadata(p) }));
});

// --- File URL helper ---
ipcMain.handle('file:toURL', async (event, filePath) => {
  return 'yumefile://local/' + encodeURIComponent(filePath).replace(/%2F/g, '/');
});

// --- Persistence: library + settings ---
ipcMain.handle('store:loadLibrary', async () => {
  return loadJSON(getUserDataFile('library.json'), { songs: [], playlists: [] });
});
ipcMain.handle('store:saveLibrary', async (event, data) => {
  return saveJSON(getUserDataFile('library.json'), data);
});
ipcMain.handle('store:loadSettings', async () => {
  return loadJSON(getUserDataFile('settings.json'), {});
});
ipcMain.handle('store:saveSettings', async (event, data) => {
  return saveJSON(getUserDataFile('settings.json'), data);
});
