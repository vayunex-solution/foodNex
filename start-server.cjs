#!/usr/bin/env node
'use strict';

/**
 * CafeNex Production Server for cPanel / Node.js Hosting
 * Set this file as the "Application startup file" in cPanel Node.js Selector.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

process.env.NODE_ENV = process.env.NODE_ENV || 'production';

// Load .env if present
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const match = line.match(/^\s*([^#=\s]+)\s*=\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"')) {
      try { value = JSON.parse(value); } catch { value = value.slice(1, -1); }
    } else if (value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }
    if (!process.env[match[1]]) {
      process.env[match[1]] = value;
    }
  }
}

const dataDir = path.resolve(process.env.FLO_DEV_USER_DATA || path.join(__dirname, 'cafenex-data'));
fs.mkdirSync(dataDir, { recursive: true });

// Mock Electron's `app` module so the compiled backend runs in pure Node.js
const mockApp = {
  isPackaged: false,
  getPath: (name) => {
    if (name === 'userData') return dataDir;
    if (name === 'documents') return os.homedir();
    return os.tmpdir();
  },
  getVersion: () => require('./package.json').version,
  getName: () => 'CafeNex',
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') {
    return {
      app: mockApp,
      BrowserWindow: class {},
      ipcMain: { handle: () => {}, on: () => {} },
      dialog: {},
      shell: {},
      Menu: { buildFromTemplate: () => ({}), setApplicationMenu: () => {} },
      Tray: class {},
      nativeImage: { createFromPath: () => ({ resize: () => ({}) }) },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { initDatabase, closeDatabase, beginDatabaseShutdown, waitForDatabaseRequests } = require('./dist/main/db');
const { startServer, stopServer, getServerPort } = require('./dist/main/server');

let shuttingDown = false;
async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  try { await stopServer(); } catch (err) { console.error('[CafeNex] Stop server error:', err); }
  try { beginDatabaseShutdown(); await waitForDatabaseRequests(); } catch {}
  try { closeDatabase(); } catch {}
  Module._load = originalLoad;
  process.exit(code);
}

process.once('SIGINT', () => void shutdown(0));
process.once('SIGTERM', () => void shutdown(0));

(async () => {
  try {
    console.log(`[CafeNex] Initializing database in ${dataDir}...`);
    await initDatabase();
    await startServer();
    console.log(`[CafeNex] Server running on port ${getServerPort()}`);
  } catch (err) {
    console.error('[CafeNex] Failed to start server:', err);
    await shutdown(1);
  }
})();
