const { app, shell, BrowserWindow, ipcMain, nativeImage } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { electronApp, optimizer, is } = require('@electron-toolkit/utils')
const animeService = require('../../core/services/anime.service')
const downloadService = require('../../core/services/download.service')
const { detectSystemBrowser, closeSharedBrowser } = require('../../core/utils/browser')

// Initialize environment variables manually if needed
require('dotenv').config()

// ─── Single Instance Lock (prevents duplicate windows on friends' PCs) ───────
let mainWindowRef = null;
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindowRef && !mainWindowRef.isDestroyed()) {
      if (mainWindowRef.isMinimized()) mainWindowRef.restore();
      mainWindowRef.show();
      mainWindowRef.focus();
    }
  });
}

// ─── Diagnostics & Rolling Error Logs ────────────────────────────────────────
const diagLogs = [];
const MAX_DIAG_LOGS = 200;

function pushDiagLog(level = 'INFO', scope = 'main', message = '') {
  const entry = {
    ts: new Date().toISOString(),
    level: String(level).toUpperCase(),
    scope: String(scope || 'app'),
    message: String(message || '').slice(0, 800)
  };
  diagLogs.push(entry);
  if (diagLogs.length > MAX_DIAG_LOGS) diagLogs.shift();
  try {
    const logPath = path.join(app.getPath('userData'), 'app-logs.txt');
    fs.appendFileSync(logPath, `[${entry.ts}] [${entry.level}] [${entry.scope}] ${entry.message}\n`, 'utf8');
  } catch (_) {}
}

process.on('uncaughtException', (err) => {
  pushDiagLog('ERROR', 'uncaughtException', err?.stack || err?.message || String(err));
});
process.on('unhandledRejection', (reason) => {
  pushDiagLog('ERROR', 'unhandledRejection', reason?.stack || reason?.message || String(reason));
});

// ─── Persisted Provider Domains & Remote Config ──────────────────────────────
function getDomainsConfigPath() {
  return path.join(app.getPath('userData'), 'provider-domains.json');
}

function loadSavedDomainsConfig() {
  try {
    const p = getDomainsConfigPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        if (parsed.domains) animeService.setProviderDomains(parsed.domains);
        return {
          domains: animeService.getProviderDomains(),
          remoteConfigUrl: typeof parsed.remoteConfigUrl === 'string' ? parsed.remoteConfigUrl : ''
        };
      }
    }
  } catch (e) {
    pushDiagLog('WARN', 'domains', `Error loading saved domains: ${e.message}`);
  }
  return { domains: animeService.getProviderDomains(), remoteConfigUrl: '' };
}

function saveDomainsConfig(domains, remoteConfigUrl = '') {
  const applied = animeService.setProviderDomains(domains || {});
  try {
    fs.writeFileSync(
      getDomainsConfigPath(),
      JSON.stringify({ domains: applied, remoteConfigUrl: String(remoteConfigUrl || '').trim() }, null, 2),
      'utf8'
    );
  } catch (e) {
    pushDiagLog('WARN', 'domains', `Error saving domains: ${e.message}`);
  }
  return applied;
}

// ─── GitHub Releases Updater Config ──────────────────────────────────────────
function getUpdaterConfigPath() {
  return path.join(app.getPath('userData'), 'updater-config.json');
}

function loadUpdaterRepo() {
  try {
    const p = getUpdaterConfigPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (parsed?.repo) return String(parsed.repo).trim();
    }
  } catch (_) {}
  try {
    const pkg = require('../../package.json');
    const repoField = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url;
    if (repoField) {
      const m = repoField.match(/github\.com[/:]([^/]+\/[^/.]+)/i);
      if (m) return m[1];
    }
  } catch (_) {}
  return 'AndrikF/Anime';
}

function saveUpdaterRepo(repo) {
  const clean = String(repo || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  try {
    fs.writeFileSync(getUpdaterConfigPath(), JSON.stringify({ repo: clean }, null, 2), 'utf8');
  } catch (_) {}
  return clean;
}

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}

// Set default downloads directory to Videos/Anime1V
const downloadsPath = path.join(app.getPath('videos'), 'Anime1V');
process.env.DOWNLOADS_DIR = downloadsPath;
if (!fs.existsSync(downloadsPath)) {
  fs.mkdirSync(downloadsPath, { recursive: true });
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#070b14',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#070b14',
      symbolColor: '#94a3b8',
      height: 36
    },
    icon: path.join(__dirname, '../../resources/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      webSecurity: false
    }
  })

  mainWindowRef = mainWindow;

  mainWindow.on('closed', () => {
    if (mainWindowRef === mainWindow) mainWindowRef = null;
  });

  mainWindow.on('ready-to-show', () => {
    mainWindow.maximize()
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    const url = details.url.toLowerCase();
    const isSafeLink = url.includes('myanimelist.net') || url.includes('github.com');
    if (isSafeLink) {
      shell.openExternal(details.url);
    }
    return { action: 'deny' };
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

ipcMain.handle('anime:search', async (event, query, domain) => {
  return await animeService.searchAnime(query, domain)
})

ipcMain.handle('anime:info', async (event, url) => {
  return await animeService.getAnimeInfo(url)
})

ipcMain.handle('anime:episode', async (event, url, includeMega, excludeServers) => {
  return await animeService.getEpisodeLinks(url, includeMega, excludeServers)
})

ipcMain.handle('anime:download', async (event, options) => {
  return downloadService.createDownload(options, 'http://localhost')
})

ipcMain.handle('anime:getDownloadStatus', async (event, id) => {
  return downloadService.getDownload(id)
})

ipcMain.handle('anime:listAnimeDownloadedFiles', async (event, { slug, title }) => {
  const fs = require('fs');
  const path = require('path');
  const downloadsDir = process.env.DOWNLOADS_DIR;
  if (!fs.existsSync(downloadsDir)) return [];

  const cleanTitle = title.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  const slugBase = slug.split('-').filter(p => !p.match(/^\d+$/)).join('-'); // Quitar IDs numéricos al final
  
  let allFiles = [];
  
  try {
    const entries = fs.readdirSync(downloadsDir);
    
    for (const name of entries) {
      const fullPath = path.join(downloadsDir, name);
      const stats = fs.statSync(fullPath);
      
      if (stats.isFile()) {
        // Archivo en la raíz
        if (name.toLowerCase().includes(cleanTitle) || name.toLowerCase().includes(slugBase)) {
          allFiles.push(name);
        }
      } else if (stats.isDirectory()) {
        // Es una carpeta, ver si coincide con el anime
        const folderNameLower = name.toLowerCase();
        const isMatch = folderNameLower.includes(cleanTitle) || 
                        cleanTitle.includes(folderNameLower) ||
                        folderNameLower.includes(slugBase) ||
                        slugBase.includes(folderNameLower);
                        
        if (isMatch) {
          const subFiles = fs.readdirSync(fullPath);
          allFiles = allFiles.concat(subFiles.map(f => path.join(name, f)));
        }
      }
    }
  } catch (e) {
    console.error('[Detector] Error:', e);
  }

  const downloadedEpisodes = allFiles
    .filter(f => f.match(/\.(mp4|mkv|avi|webm)$/i))
    .map(f => {
        const basename = path.basename(f);
        const epMatch = basename.match(/ep(\d+)/i);
        return epMatch ? parseInt(epMatch[1]) : null;
    })
    .filter(n => n !== null);
  
  const uniqueEps = [...new Set(downloadedEpisodes)];
  return uniqueEps;
})
ipcMain.handle('anime:getDownloadedFilePath', async (event, { slug, title, epNum }) => {
  const fs = require('fs');
  const path = require('path');
  const downloadsDir = process.env.DOWNLOADS_DIR;
  if (!fs.existsSync(downloadsDir)) return null;

  const cleanTitle = title.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  const slugBase = slug.split('-').filter(p => !p.match(/^\d+$/)).join('-');
  
  let targetFile = null;
  const entries = fs.readdirSync(downloadsDir);
  
  for (const name of entries) {
    const fullPath = path.join(downloadsDir, name);
    const stats = fs.statSync(fullPath);
    
    if (stats.isFile()) {
      if (name.toLowerCase().includes(cleanTitle) || name.toLowerCase().includes(slugBase)) {
        if (name.match(/\.(mp4|mkv|avi|webm)$/i)) {
          const epMatch = name.match(/ep(\d+)/i);
          if (epMatch && parseInt(epMatch[1]) === parseInt(epNum)) {
            return fullPath;
          }
        }
      }
    } else if (stats.isDirectory()) {
      const folderNameLower = name.toLowerCase();
      if (folderNameLower.includes(cleanTitle) || cleanTitle.includes(folderNameLower) || folderNameLower.includes(slugBase) || slugBase.includes(folderNameLower)) {
        const subFiles = fs.readdirSync(fullPath);
        const match = subFiles.find(f => {
          if (f.match(/\.(mp4|mkv|avi|webm)$/i)) {
            const epMatch = f.match(/ep(\d+)/i);
            return epMatch && parseInt(epMatch[1]) === parseInt(epNum);
          }
          return false;
        });
        if (match) return path.join(fullPath, match);
      }
    }
  }
  return null;
});

ipcMain.handle('anime:deleteDownloadedFile', async (event, { slug, title, epNum }) => {
  const fs = require('fs');
  const path = require('path');
  const downloadsDir = process.env.DOWNLOADS_DIR;
  if (!fs.existsSync(downloadsDir)) return false;

  const cleanTitle = title.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  const slugBase = slug.split('-').filter(p => !p.match(/^\d+$/)).join('-');
  
  const entries = fs.readdirSync(downloadsDir);
  for (const name of entries) {
    const fullPath = path.join(downloadsDir, name);
    const stats = fs.statSync(fullPath);
    
    if (stats.isFile()) {
      if (name.toLowerCase().includes(cleanTitle) || name.toLowerCase().includes(slugBase)) {
        if (name.match(/\.(mp4|mkv|avi|webm)$/i)) {
          const epMatch = name.match(/ep(\d+)/i);
          if (epMatch && parseInt(epMatch[1]) === parseInt(epNum)) {
            try { fs.unlinkSync(fullPath); return true; } catch(e) { return false; }
          }
        }
      }
    } else if (stats.isDirectory()) {
      const folderNameLower = name.toLowerCase();
      if (folderNameLower.includes(cleanTitle) || cleanTitle.includes(folderNameLower) || folderNameLower.includes(slugBase) || slugBase.includes(folderNameLower)) {
        const subFiles = fs.readdirSync(fullPath);
        const match = subFiles.find(f => {
          if (f.match(/\.(mp4|mkv|avi|webm)$/i)) {
            const epMatch = f.match(/ep(\d+)/i);
            return epMatch && parseInt(epMatch[1]) === parseInt(epNum);
          }
          return false;
        });
        if (match) {
          try { fs.unlinkSync(path.join(fullPath, match)); return true; } catch(e) { return false; }
        }
      }
    }
  }
  return false;
});

ipcMain.handle('anime:openFile', async (event, filename) => {
  const { shell } = require('electron');
  const path = require('path');
  const fullPath = path.isAbsolute(filename) ? filename : path.join(process.env.DOWNLOADS_DIR, filename);
  shell.openPath(fullPath);
})

ipcMain.handle('anime:openDownloadsDir', async () => {
  const { shell } = require('electron');
  const dir = process.env.DOWNLOADS_DIR || path.join(app.getPath('videos'), 'Anime1V');
  if (!require('fs').existsSync(dir)) {
    require('fs').mkdirSync(dir, { recursive: true });
  }
  return shell.openPath(dir);
})

ipcMain.handle('anime:listAllDownloads', async () => {
  const fs = require('fs');
  const downloadsDir = process.env.DOWNLOADS_DIR || path.join(app.getPath('videos'), 'Anime1V');
  if (!fs.existsSync(downloadsDir)) return [];

  const results = [];
  const videoRegex = /\.(mp4|mkv|avi|webm)$/i;

  const scanDir = (dirPath, groupName) => {
    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          scanDir(fullPath, entry.name);
        } else if (entry.isFile() && videoRegex.test(entry.name)) {
          try {
            const stat = fs.statSync(fullPath);
            const epMatch = entry.name.match(/ep(\d+)/i);
            results.push({
              name: entry.name,
              group: groupName || 'General',
              fullPath,
              size: stat.size,
              mtime: stat.mtimeMs,
              episode: epMatch ? parseInt(epMatch[1], 10) : null
            });
          } catch (_) {}
        }
      }
    } catch (_) {}
  };

  scanDir(downloadsDir, null);
  results.sort((a, b) => b.mtime - a.mtime);
  return results;
})

ipcMain.handle('anime:deleteFileByPath', async (event, targetPath) => {
  const fs = require('fs');
  const downloadsDir = path.resolve(process.env.DOWNLOADS_DIR || path.join(app.getPath('videos'), 'Anime1V'));
  const resolved = path.resolve(targetPath || '');
  if (!resolved.startsWith(downloadsDir)) return false;
  try {
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
      const parentDir = path.dirname(resolved);
      if (parentDir !== downloadsDir) {
        try {
          if (fs.readdirSync(parentDir).length === 0) {
            fs.rmdirSync(parentDir);
          }
        } catch (_) {}
      }
      return true;
    }
  } catch (e) {
    console.error('[DeleteFile] Error:', e);
  }
  return false;
})

ipcMain.handle('anime:getDownloadsDir', async () => {
  return process.env.DOWNLOADS_DIR || path.join(app.getPath('videos'), 'Anime1V');
})

ipcMain.handle('anime:chooseDownloadsDir', async () => {
  const { dialog } = require('electron');
  const result = await dialog.showOpenDialog({
    title: 'Seleccionar carpeta de descargas',
    defaultPath: process.env.DOWNLOADS_DIR,
    properties: ['openDirectory', 'createDirectory']
  });
  if (!result.canceled && result.filePaths.length > 0) {
    const newDir = result.filePaths[0];
    process.env.DOWNLOADS_DIR = newDir;
    const fs = require('fs');
    if (!fs.existsSync(newDir)) fs.mkdirSync(newDir, { recursive: true });
    return newDir;
  }
  return null;
})

ipcMain.handle('player:getProgress', async (event) => {
  try {
    const mainFrame = event.sender.mainFrame;
    if (!mainFrame) return null;
    const subframes = mainFrame.framesInSubtree.filter((f) => f !== mainFrame);

    for (const frame of subframes) {
      try {
        const result = await frame.executeJavaScript(`(() => {
          try {
            const extra = () => {
              const req = window.__a1vRequestedAction || null;
              if (req) window.__a1vRequestedAction = null;
              const dismissed = window.__a1vDismissedSkips ? Object.keys(window.__a1vDismissedSkips) : [];
              const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
              return { requestedAction: req, dismissedSkips: dismissed, isFullscreen: isFs };
            };
            if (typeof window.jwplayer === 'function') {
              const p = window.jwplayer();
              if (p && typeof p.getPosition === 'function' && typeof p.getDuration === 'function') {
                const d = Number(p.getDuration());
                const t = Number(p.getPosition());
                if (Number.isFinite(d) && d > 30 && Number.isFinite(t)) {
                  return { currentTime: t, duration: d, paused: p.getState ? p.getState() !== 'playing' : false, engine: 'jwplayer', ...extra() };
                }
              }
            }
            const videos = Array.from(document.querySelectorAll('video'));
            for (const v of videos) {
              if (v && Number.isFinite(v.duration) && v.duration > 30) {
                return { currentTime: Number(v.currentTime) || 0, duration: Number(v.duration), paused: Boolean(v.paused), engine: 'html5', ...extra() };
              }
            }
          } catch (_) {}
          return null;
        })()`, false);
        if (result && result.duration > 30) {
          return result;
        }
      } catch (_) {
        // Frame may be navigating or destroyed; skip
      }
    }
  } catch (_) {}
  return null;
})

ipcMain.handle('player:seekTo', async (event, seconds) => {
  const target = Number(seconds);
  if (!Number.isFinite(target) || target < 0) return false;

  try {
    const mainFrame = event.sender.mainFrame;
    if (!mainFrame) return false;
    const subframes = mainFrame.framesInSubtree.filter((f) => f !== mainFrame);

    for (const frame of subframes) {
      try {
        const ok = await frame.executeJavaScript(`(() => {
          try {
            const sec = ${JSON.stringify(target)};
            if (typeof window.jwplayer === 'function') {
              const p = window.jwplayer();
              if (p && typeof p.seek === 'function' && Number(p.getDuration?.()) > 30) {
                p.seek(sec);
                return true;
              }
            }
            const videos = Array.from(document.querySelectorAll('video'));
            for (const v of videos) {
              if (v && Number.isFinite(v.duration) && v.duration > 30) {
                v.currentTime = Math.min(sec, v.duration - 5);
                return true;
              }
            }
          } catch (_) {}
          return false;
        })()`, false);
        if (ok) return true;
      } catch (_) {}
    }
  } catch (_) {}
  return false;
})

ipcMain.handle('player:syncFullscreenOverlay', async (event, payload = {}) => {
  try {
    const mainFrame = event.sender.mainFrame;
    if (!mainFrame) return false;
    const subframes = mainFrame.framesInSubtree.filter((f) => f !== mainFrame);

    for (const frame of subframes) {
      try {
        const applied = await frame.executeJavaScript(`(() => {
          try {
            const hasPlayer = (typeof window.jwplayer === 'function') || document.querySelectorAll('video').length > 0;
            if (!hasPlayer) return false;

            const state = ${JSON.stringify(payload)};
            if (state.resetDismissed) {
              window.__a1vDismissedSkips = {};
              window.__a1vNextDismissed = false;
            }
            window.__a1vOverlayState = { ...(window.__a1vOverlayState || {}), ...state };
            window.__a1vDismissedSkips = window.__a1vDismissedSkips || {};

            const doSeek = (targetSec) => {
              const sec = Math.max(0, Number(targetSec) || 0);
              try {
                if (typeof window.jwplayer === 'function') {
                  const p = window.jwplayer();
                  if (p && typeof p.seek === 'function') { p.seek(sec); return true; }
                }
              } catch (_) {}
              const vids = Array.from(document.querySelectorAll('video'));
              for (const v of vids) {
                if (v && Number.isFinite(v.duration) && v.duration > 10) {
                  v.currentTime = Math.min(sec, Math.max(0, v.duration - 2));
                  return true;
                }
              }
              return false;
            };

            const removeEl = (id) => {
              const el = document.getElementById(id);
              if (el && el.parentNode) el.parentNode.removeChild(el);
            };

            window.__a1vRenderFsOverlay = () => {
              const st = window.__a1vOverlayState || {};
              const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
              if (!fsEl || fsEl.tagName === 'VIDEO') {
                removeEl('a1v-fs-skip-wrap');
                removeEl('a1v-fs-next-wrap');
                return;
              }

              // 1. Skip OP / ED Pill inside Fullscreen
              const showSkip = Boolean(st.skipActive && st.skipType && !window.__a1vDismissedSkips[st.skipType]);
              if (!showSkip) {
                removeEl('a1v-fs-skip-wrap');
              } else {
                let wrap = document.getElementById('a1v-fs-skip-wrap');
                if (!wrap) {
                  wrap = document.createElement('div');
                  wrap.id = 'a1v-fs-skip-wrap';
                  wrap.style.cssText = [
                    'position:fixed !important',
                    'left:28px !important',
                    'bottom:88px !important',
                    'z-index:2147483647 !important',
                    'display:flex !important',
                    'align-items:center !important',
                    'gap:6px !important',
                    'padding:5px 8px 5px 6px !important',
                    'border-radius:999px !important',
                    'background:rgba(15,23,42,0.92) !important',
                    'border:1px solid rgba(255,255,255,0.25) !important',
                    'backdrop-filter:blur(12px) !important',
                    'box-shadow:0 12px 32px rgba(0,0,0,0.65) !important',
                    'pointer-events:auto !important',
                    'font-family:system-ui,-apple-system,Segoe UI,sans-serif !important'
                  ].join(';');

                  const btn = document.createElement('button');
                  btn.id = 'a1v-fs-skip-btn';
                  btn.type = 'button';
                  btn.style.cssText = [
                    'background:linear-gradient(135deg,#8b5cf6,#6366f1) !important',
                    'color:#ffffff !important',
                    'border:none !important',
                    'border-radius:999px !important',
                    'padding:8px 18px !important',
                    'font-size:14px !important',
                    'font-weight:700 !important',
                    'cursor:pointer !important',
                    'line-height:1.2 !important'
                  ].join(';');
                  btn.onclick = (ev) => {
                    ev.stopPropagation();
                    const cur = window.__a1vOverlayState || {};
                    if (cur.skipType) window.__a1vDismissedSkips[cur.skipType] = true;
                    doSeek(Math.ceil(Number(cur.skipEndTime) || 0));
                    removeEl('a1v-fs-skip-wrap');
                  };

                  const closeBtn = document.createElement('button');
                  closeBtn.type = 'button';
                  closeBtn.textContent = '×';
                  closeBtn.title = 'Ocultar';
                  closeBtn.style.cssText = [
                    'background:transparent !important',
                    'border:none !important',
                    'color:#cbd5e1 !important',
                    'font-size:18px !important',
                    'width:28px !important',
                    'height:28px !important',
                    'border-radius:50% !important',
                    'cursor:pointer !important',
                    'display:inline-flex !important',
                    'align-items:center !important',
                    'justify-content:center !important'
                  ].join(';');
                  closeBtn.onclick = (ev) => {
                    ev.stopPropagation();
                    const cur = window.__a1vOverlayState || {};
                    if (cur.skipType) window.__a1vDismissedSkips[cur.skipType] = true;
                    removeEl('a1v-fs-skip-wrap');
                  };

                  wrap.appendChild(btn);
                  wrap.appendChild(closeBtn);
                }
                if (wrap.parentNode !== fsEl) fsEl.appendChild(wrap);
                const btnEl = document.getElementById('a1v-fs-skip-btn');
                if (btnEl) btnEl.textContent = '⏭ ' + (st.skipLabel || 'Saltar Opening');
              }

              // 2. Next Episode Pill inside Fullscreen
              const showNext = Boolean(st.nextActive && !window.__a1vNextDismissed);
              if (!showNext) {
                removeEl('a1v-fs-next-wrap');
              } else {
                let nWrap = document.getElementById('a1v-fs-next-wrap');
                if (!nWrap) {
                  nWrap = document.createElement('div');
                  nWrap.id = 'a1v-fs-next-wrap';
                  nWrap.style.cssText = [
                    'position:fixed !important',
                    'right:28px !important',
                    'bottom:88px !important',
                    'z-index:2147483647 !important',
                    'display:flex !important',
                    'align-items:center !important',
                    'gap:8px !important',
                    'padding:8px 10px 8px 14px !important',
                    'border-radius:14px !important',
                    'background:rgba(15,23,42,0.92) !important',
                    'border:1px solid rgba(255,255,255,0.22) !important',
                    'backdrop-filter:blur(12px) !important',
                    'box-shadow:0 12px 32px rgba(0,0,0,0.65) !important',
                    'pointer-events:auto !important',
                    'font-family:system-ui,-apple-system,Segoe UI,sans-serif !important'
                  ].join(';');

                  const nBtn = document.createElement('button');
                  nBtn.id = 'a1v-fs-next-btn';
                  nBtn.type = 'button';
                  nBtn.style.cssText = [
                    'background:linear-gradient(135deg,#8b5cf6,#38bdf8) !important',
                    'color:#ffffff !important',
                    'border:none !important',
                    'border-radius:10px !important',
                    'padding:8px 16px !important',
                    'font-size:13px !important',
                    'font-weight:700 !important',
                    'cursor:pointer !important'
                  ].join(';');
                  nBtn.onclick = (ev) => {
                    ev.stopPropagation();
                    window.__a1vRequestedAction = 'next';
                    removeEl('a1v-fs-next-wrap');
                  };

                  const nClose = document.createElement('button');
                  nClose.type = 'button';
                  nClose.textContent = '×';
                  nClose.style.cssText = [
                    'background:transparent !important',
                    'border:none !important',
                    'color:#cbd5e1 !important',
                    'font-size:18px !important',
                    'width:28px !important',
                    'height:28px !important',
                    'border-radius:50% !important',
                    'cursor:pointer !important'
                  ].join(';');
                  nClose.onclick = (ev) => {
                    ev.stopPropagation();
                    window.__a1vNextDismissed = true;
                    window.__a1vRequestedAction = 'cancel-next';
                    removeEl('a1v-fs-next-wrap');
                  };

                  nWrap.appendChild(nBtn);
                  nWrap.appendChild(nClose);
                }
                if (nWrap.parentNode !== fsEl) fsEl.appendChild(nWrap);
                const nBtnEl = document.getElementById('a1v-fs-next-btn');
                if (nBtnEl) nBtnEl.textContent = '▶ Siguiente: ' + (st.nextLabel || 'Episodio');
              }
            };

            if (!window.__a1vFsListenerInstalled) {
              window.__a1vFsListenerInstalled = true;
              const onFsChange = () => window.__a1vRenderFsOverlay && window.__a1vRenderFsOverlay();
              document.addEventListener('fullscreenchange', onFsChange);
              document.addEventListener('webkitfullscreenchange', onFsChange);
              document.addEventListener('keydown', (e) => {
                if (e.key && e.key.toLowerCase() === 's') {
                  const st = window.__a1vOverlayState || {};
                  if (st.skipActive && st.skipEndTime) {
                    e.preventDefault();
                    if (st.skipType) window.__a1vDismissedSkips[st.skipType] = true;
                    doSeek(Math.ceil(Number(st.skipEndTime)));
                    removeEl('a1v-fs-skip-wrap');
                  }
                }
              });
            }

            window.__a1vRenderFsOverlay();
            return true;
          } catch (_) {}
          return false;
        })()`, false);
        if (applied) return true;
      } catch (_) {}
    }
  } catch (_) {}
  return false;
})

ipcMain.handle('player:setPlaybackRate', async (event, rate) => {
  const targetRate = Number(rate);
  if (!Number.isFinite(targetRate) || targetRate < 0.25 || targetRate > 4) return false;

  try {
    const mainFrame = event.sender.mainFrame;
    if (!mainFrame) return false;
    const subframes = mainFrame.framesInSubtree.filter((f) => f !== mainFrame);

    for (const frame of subframes) {
      try {
        const ok = await frame.executeJavaScript(`(() => {
          try {
            const r = ${JSON.stringify(targetRate)};
            let applied = false;
            if (typeof window.jwplayer === 'function') {
              const p = window.jwplayer();
              if (p && typeof p.setPlaybackRate === 'function') {
                p.setPlaybackRate(r);
                applied = true;
              }
            }
            const videos = Array.from(document.querySelectorAll('video'));
            for (const v of videos) {
              if (v) {
                v.playbackRate = r;
                applied = true;
              }
            }
            return applied;
          } catch (_) {}
          return false;
        })()`, false);
        if (ok) return true;
      } catch (_) {}
    }
  } catch (_) {}
  return false;
})

ipcMain.handle('player:togglePlayPause', async (event) => {
  try {
    const mainFrame = event.sender.mainFrame;
    if (!mainFrame) return { ok: false };
    const subframes = mainFrame.framesInSubtree.filter((f) => f !== mainFrame);

    for (const frame of subframes) {
      try {
        const res = await frame.executeJavaScript(`(() => {
          try {
            if (typeof window.jwplayer === 'function') {
              const p = window.jwplayer();
              if (p && typeof p.getState === 'function') {
                const st = String(p.getState() || '').toLowerCase();
                if (st === 'playing') { p.pause(true); return { ok: true, isPaused: true }; }
                p.play(true);
                return { ok: true, isPaused: false };
              }
            }
            const videos = Array.from(document.querySelectorAll('video'));
            for (const v of videos) {
              if (v && Number.isFinite(v.duration) && v.duration > 10) {
                if (v.paused) { v.play(); return { ok: true, isPaused: false }; }
                v.pause();
                return { ok: true, isPaused: true };
              }
            }
          } catch (_) {}
          return null;
        })()`, false);
        if (res && res.ok) return res;
      } catch (_) {}
    }
  } catch (_) {}
  return { ok: false };
})

// ─── Windows Taskbar Thumbnail Toolbar Controls ──────────────────────────────
let taskbarIconsCache = null;

function createTaskbarIcon(kind) {
  const size = 24;
  const buf = Buffer.alloc(size * size * 4, 0);
  const setPx = (x, y, r = 248, g = 250, b = 252, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = (y * size + x) * 4;
    // BGRA byte order on Windows createFromBitmap
    buf[idx] = b;
    buf[idx + 1] = g;
    buf[idx + 2] = r;
    buf[idx + 3] = a;
  };
  const fillRect = (x0, y0, w, h) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) setPx(x, y);
    }
  };
  const fillRightTriangle = (x0, y0, w, h) => {
    const mid = y0 + (h - 1) / 2;
    for (let y = y0; y < y0 + h; y++) {
      const ratio = 1 - Math.abs(y - mid) / (h / 2);
      const span = Math.max(1, Math.round(w * ratio));
      for (let x = x0; x < x0 + span; x++) setPx(x, y);
    }
  };
  const fillLeftTriangle = (xRight, y0, w, h) => {
    const mid = y0 + (h - 1) / 2;
    for (let y = y0; y < y0 + h; y++) {
      const ratio = 1 - Math.abs(y - mid) / (h / 2);
      const span = Math.max(1, Math.round(w * ratio));
      for (let x = xRight - span + 1; x <= xRight; x++) setPx(x, y);
    }
  };

  if (kind === 'play') {
    fillRightTriangle(7, 4, 12, 16);
  } else if (kind === 'pause') {
    fillRect(6, 4, 4, 16);
    fillRect(14, 4, 4, 16);
  } else if (kind === 'prev') {
    fillRect(4, 5, 3, 14);
    fillLeftTriangle(19, 5, 11, 14);
  } else if (kind === 'next') {
    fillRightTriangle(5, 5, 11, 14);
    fillRect(17, 5, 3, 14);
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function getTaskbarIcons() {
  if (!taskbarIconsCache) {
    taskbarIconsCache = {
      prev: createTaskbarIcon('prev'),
      play: createTaskbarIcon('play'),
      pause: createTaskbarIcon('pause'),
      next: createTaskbarIcon('next')
    };
  }
  return taskbarIconsCache;
}

ipcMain.handle('player:updateTaskbarState', (event, state = {}) => {
  if (process.platform !== 'win32') return false;
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return false;

  if (!state.active) {
    try { win.setThumbarButtons([]); } catch (_) {}
    return true;
  }

  const icons = getTaskbarIcons();
  const hasPrev = Boolean(state.hasPrev);
  const hasNext = Boolean(state.hasNext);
  const isPaused = Boolean(state.isPaused);

  try {
    win.setThumbarButtons([
      {
        tooltip: 'Episodio anterior',
        icon: icons.prev,
        flags: hasPrev ? [] : ['disabled'],
        click: () => {
          if (!win.isDestroyed()) win.webContents.send('player:taskbarAction', 'prev');
        }
      },
      {
        tooltip: isPaused ? 'Reanudar' : 'Pausar',
        icon: isPaused ? icons.play : icons.pause,
        click: () => {
          if (!win.isDestroyed()) win.webContents.send('player:taskbarAction', 'toggle');
        }
      },
      {
        tooltip: 'Siguiente episodio',
        icon: icons.next,
        flags: hasNext ? [] : ['disabled'],
        click: () => {
          if (!win.isDestroyed()) win.webContents.send('player:taskbarAction', 'next');
        }
      }
    ]);
    return true;
  } catch (e) {
    console.warn('[TaskbarButtons] Error:', e.message);
    return false;
  }
})

ipcMain.handle('backup:export', async (event, jsonString) => {
  const { dialog } = require('electron');
  const fs = require('fs');
  const win = BrowserWindow.fromWebContents(event.sender);
  const dateStr = new Date().toISOString().slice(0, 10);
  const res = await dialog.showSaveDialog(win, {
    title: 'Exportar respaldo de Anime1v',
    defaultPath: path.join(app.getPath('documents'), `anime1v-respaldo-${dateStr}.json`),
    filters: [{ name: 'Archivo JSON', extensions: ['json'] }]
  });
  if (res.canceled || !res.filePath) return { canceled: true };
  fs.writeFileSync(res.filePath, jsonString, 'utf8');
  return { canceled: false, filePath: res.filePath };
})

ipcMain.handle('backup:import', async (event) => {
  const { dialog } = require('electron');
  const fs = require('fs');
  const win = BrowserWindow.fromWebContents(event.sender);
  const res = await dialog.showOpenDialog(win, {
    title: 'Importar respaldo de Anime1v',
    defaultPath: app.getPath('documents'),
    properties: ['openFile'],
    filters: [{ name: 'Archivo JSON', extensions: ['json'] }]
  });
  if (res.canceled || !res.filePaths?.length) return { canceled: true };
  const content = fs.readFileSync(res.filePaths[0], 'utf8');
  return { canceled: false, content, filePath: res.filePaths[0] };
})

// ─── External Player (VLC / MPV) ─────────────────────────────────────────────
function detectExternalPlayersSync() {
  const fs = require('fs');
  const { execFileSync } = require('child_process');
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const pfx86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const localApp = process.env.LOCALAPPDATA || '';
  const userProfile = process.env.USERPROFILE || '';

  const findInPaths = (candidates, binName) => {
    for (const p of candidates) {
      if (p && fs.existsSync(p)) return p;
    }
    try {
      const out = execFileSync('where', [binName], { encoding: 'utf8', timeout: 1500, windowsHide: true });
      const first = out.split(/\r?\n/).map(s => s.trim()).find(Boolean);
      if (first && fs.existsSync(first)) return first;
    } catch (_) {}
    return null;
  };

  const vlc = findInPaths([
    path.join(pf, 'VideoLAN', 'VLC', 'vlc.exe'),
    path.join(pfx86, 'VideoLAN', 'VLC', 'vlc.exe'),
    path.join(localApp, 'Programs', 'VLC', 'vlc.exe')
  ], 'vlc.exe');

  const mpv = findInPaths([
    path.join(pf, 'mpv', 'mpv.exe'),
    path.join(pfx86, 'mpv', 'mpv.exe'),
    path.join(localApp, 'Programs', 'mpv', 'mpv.exe'),
    path.join(userProfile, 'scoop', 'shims', 'mpv.exe'),
    path.join(userProfile, 'scoop', 'apps', 'mpv', 'current', 'mpv.exe'),
    'C:\\mpv\\mpv.exe'
  ], 'mpv.exe');

  return { vlc, mpv };
}

ipcMain.handle('player:detectExternalPlayers', async () => {
  return detectExternalPlayersSync();
})

ipcMain.handle('player:chooseExternalPlayer', async (event) => {
  const { dialog } = require('electron');
  const win = BrowserWindow.fromWebContents(event.sender);
  const res = await dialog.showOpenDialog(win, {
    title: 'Seleccionar reproductor externo (vlc.exe / mpv.exe)',
    properties: ['openFile'],
    filters: [{ name: 'Ejecutables', extensions: ['exe'] }]
  });
  if (res.canceled || !res.filePaths?.length) return { canceled: true };
  return { canceled: false, filePath: res.filePaths[0] };
})

ipcMain.handle('player:openExternal', async (_, options = {}) => {
  const fs = require('fs');
  const { spawn } = require('child_process');
  const { target, preferred = 'auto', customPath = '', title = '', referer = '' } = options;
  if (!target) return { ok: false, error: 'No se especificó archivo o enlace.' };

  const detected = detectExternalPlayersSync();
  let exe = null;
  let kind = 'custom';

  if (preferred === 'custom' && customPath && fs.existsSync(customPath)) {
    exe = customPath;
    const low = path.basename(customPath).toLowerCase();
    kind = low.includes('mpv') ? 'mpv' : (low.includes('vlc') ? 'vlc' : 'custom');
  } else if (preferred === 'mpv' && detected.mpv) {
    exe = detected.mpv;
    kind = 'mpv';
  } else if (preferred === 'vlc' && detected.vlc) {
    exe = detected.vlc;
    kind = 'vlc';
  } else {
    if (detected.mpv) { exe = detected.mpv; kind = 'mpv'; }
    else if (detected.vlc) { exe = detected.vlc; kind = 'vlc'; }
    else if (customPath && fs.existsSync(customPath)) { exe = customPath; kind = 'custom'; }
  }

  if (!exe) {
    // Fallback for local files: OS default player
    if (!/^https?:\/\//i.test(target) && fs.existsSync(target)) {
      const errMsg = await shell.openPath(target);
      return errMsg ? { ok: false, error: errMsg } : { ok: true, player: 'Reproductor del sistema' };
    }
    return {
      ok: false,
      error: 'No se encontró VLC ni MPV instalado. Instálalos o configura su ruta en Ajustes.'
    };
  }

  const args = [];
  if (kind === 'mpv') {
    if (title) args.push(`--force-media-title=${title}`);
    if (referer) args.push(`--referrer=${referer}`);
    args.push(target);
  } else if (kind === 'vlc') {
    if (title) args.push(`--meta-title=${title}`);
    if (referer) args.push(`--http-referrer=${referer}`);
    args.push(target);
  } else {
    args.push(target);
  }

  try {
    const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false });
    child.unref();
    return { ok: true, player: kind === 'mpv' ? 'MPV' : (kind === 'vlc' ? 'VLC' : path.basename(exe)) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
})

ipcMain.handle('app:openExternalUrl', async (_, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
    await shell.openExternal(url);
    return true;
  }
  return false;
})

// ─── AnimeFillerList & MAL Themes Metadata (Main-process fetch, no CORS) ────
let fillerDirectoryCache = null;
const fillerShowCache = new Map();
const malThemesCache = new Map();

function slugifyFillerName(name) {
  return (name || '')
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

async function getFillerDirectory() {
  if (fillerDirectoryCache) return fillerDirectoryCache;
  const cheerio = require('cheerio');
  const res = await fetch('https://www.animefillerlist.com/shows', {
    headers: { 'User-Agent': 'Mozilla/5.0' },
    signal: AbortSignal.timeout(7000)
  });
  if (!res.ok) return [];
  const html = await res.text();
  const $ = cheerio.load(html);
  const items = [];
  $('#ShowList a[href^="/shows/"]').each((_, el) => {
    const href = $(el).attr('href') || '';
    const slug = href.replace(/^\/shows\//, '').replace(/\/$/, '').trim();
    const label = $(el).text().trim();
    if (slug && label) {
      items.push({ slug, label, norm: slugifyFillerName(label) });
    }
  });
  fillerDirectoryCache = items;
  return items;
}

ipcMain.handle('meta:getFillerList', async (_, titles = []) => {
  const candidates = (Array.isArray(titles) ? titles : [titles])
    .filter(Boolean)
    .map((t) => String(t).trim())
    .filter((t) => t.length >= 2);
  if (candidates.length === 0) return { found: false, map: {} };

  const cacheKey = candidates.map(slugifyFillerName).join('|');
  if (fillerShowCache.has(cacheKey)) return fillerShowCache.get(cacheKey);

  try {
    const dir = await getFillerDirectory();
    const normCandidates = candidates.map(slugifyFillerName).filter(Boolean);
    let matchedSlug = null;

    // 1. Exact slug or normalized label match
    for (const nc of normCandidates) {
      const exact = dir.find((d) => d.slug === nc || d.norm === nc);
      if (exact) { matchedSlug = exact.slug; break; }
    }
    // 2. Relaxed match (strip season/shippuuden spelling differences)
    if (!matchedSlug) {
      for (const nc of normCandidates) {
        const relaxed = nc.replace(/shippuuden/g, 'shippuden').replace(/-tv$/, '');
        const hit = dir.find((d) => d.slug === relaxed || d.norm === relaxed);
        if (hit) { matchedSlug = hit.slug; break; }
      }
    }

    if (!matchedSlug) {
      const empty = { found: false, map: {} };
      fillerShowCache.set(cacheKey, empty);
      return empty;
    }

    const res = await fetch(`https://www.animefillerlist.com/shows/${matchedSlug}`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(7000)
    });
    if (!res.ok) {
      const empty = { found: false, map: {} };
      fillerShowCache.set(cacheKey, empty);
      return empty;
    }

    const cheerio = require('cheerio');
    const html = await res.text();
    const $ = cheerio.load(html);
    const map = {};
    let fillerCount = 0;

    $('table.EpisodeList tbody tr').each((_, el) => {
      const numStr = $(el).find('td.Number').text().trim();
      const num = parseInt(numStr, 10);
      if (!Number.isFinite(num)) return;
      const epTitle = $(el).find('td.Title').text().trim();
      const rawType = $(el).find('td.Type').text().trim();
      const lowType = rawType.toLowerCase();
      const isMixed = lowType.includes('mixed');
      const isFiller = !isMixed && lowType.includes('filler');
      const isRecap = lowType.includes('recap');
      if (isFiller || isRecap) fillerCount++;
      map[num] = {
        type: rawType,
        title: epTitle,
        isFiller,
        isMixed,
        isRecap
      };
    });

    const result = {
      found: Object.keys(map).length > 0,
      slug: matchedSlug,
      fillerCount,
      map
    };
    fillerShowCache.set(cacheKey, result);
    return result;
  } catch (e) {
    console.warn('[FillerList] Error:', e.message);
    return { found: false, map: {} };
  }
})

ipcMain.handle('meta:getAnimeThemes', async (_, malId) => {
  const id = parseInt(malId, 10);
  if (!Number.isFinite(id) || id <= 0) return { openings: [], endings: [] };
  if (malThemesCache.has(id)) return malThemesCache.get(id);

  try {
    const res = await fetch(`https://myanimelist.net/anime/${id}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      signal: AbortSignal.timeout(7000)
    });
    if (!res.ok) return { openings: [], endings: [] };
    const cheerio = require('cheerio');
    const html = await res.text();
    const $ = cheerio.load(html);

    const parseThemeRows = (selector) => {
      const list = [];
      const seen = new Set();
      $(selector).each((_, el) => {
        const raw = $(el).text().replace(/\s+/g, ' ').trim();
        if (!raw || /^(Spotify|Apple Music|Amazon Music|Youtube Music)/i.test(raw)) return;
        if (!raw.includes('"') && !/^\d+:/.test(raw)) return;
        const clean = raw
          .replace(/^(Spotify|Apple Music|Amazon Music|Youtube Music|\s)+/gi, '')
          .replace(/\s*(Spotify|Apple Music|Amazon Music|Youtube Music).*$/i, '')
          .trim();
        if (!clean || seen.has(clean)) return;
        seen.add(clean);

        // Parse: 1: "Song Title" by Artist (eps 1-13)
        const m = clean.match(/^(?:(\d+)\s*:\s*)?"([^"]+)"\s*(?:by\s+(.+?))?(?:\s*\((eps?[^)]+)\))?$/i);
        if (m) {
          list.push({
            index: m[1] ? parseInt(m[1], 10) : list.length + 1,
            title: m[2].trim(),
            artist: (m[3] || '').trim(),
            eps: (m[4] || '').trim(),
            raw: clean
          });
        } else {
          list.push({
            index: list.length + 1,
            title: clean.replace(/^\d+\s*:\s*/, ''),
            artist: '',
            eps: '',
            raw: clean
          });
        }
      });
      return list;
    };

    const openings = parseThemeRows('.theme-songs.opnening tr, .theme-songs.js-theme-songs.opnening tr');
    const endings = parseThemeRows('.theme-songs.ending tr, .theme-songs.js-theme-songs.ending tr');
    const result = { openings, endings };
    malThemesCache.set(id, result);
    return result;
  } catch (e) {
    console.warn('[MAL Themes] Error:', e.message);
    return { openings: [], endings: [] };
  }
})

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.electron.anime1v')

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  const { session } = require('electron')
  
  const adDomains = [
    'googlesyndication.com', 'doubleclick.net', 'google-analytics.com',
    'adservice.google.com', 'adnxs.com', 'a-ads.com', 'propellerads.com',
    'adsterra.com', 'popads.net', 'popcash.net', 'exoclick.com',
    'juicyads.com', 'realsrv.com', 'plugrush.com', 'onclickads.net',
    'ad-maven.com', 'adcash.com', 'yandex.ru', 'mail.ru', 'onesignal.com',
    'clarium.io', 'onclickperformance.com', 'creativecdn.com', 'taboola.com',
    'mgid.com', 'outbrain.com', 'revcontent.com', 'adblade.com', 'openx.net',
    'pubmatic.com', 'rubiconproject.com', 'smartadserver.com', 'criteo.com',
    'bidswitch.net', 'casalemedia.com', 'dotomi.com', 'everesttech.net'
  ];

  const adKeywords = [
    'googleads', 'onclick', 'sponsor', 'telemetry', 'analytics', 'tracking'
  ];

  const playerAllowList = [
    'zilla-networks.com', 'jwpcdn.com', 'yourupload.com', 'mega.nz', 'streamwish.com',
    'filemoon.sx', 'mp4upload.com', 'voe.sx', 'doodstream.com',
    'mixdrop.co', 'pixeldrain.com', 'upstream.to', 'streamtape.com',
    'vidhide.com', 'luluvideo.com', '1fichier.com', 'ok.ru', 'vidoza.net',
    'animeflv', 'animeav1', 'tioanime', 'jkanime', 'monoschinos',
    'vidsrc.me', 'vidplay.site', 'vizcloud.online', 'uns.bio', 'upnshare',
    'wolfstream.tv', 'gounlimited.to', 'clipwatching.com',
    'api.jikan.moe', 'graphql.anilist.co', 'api.myanimelist.net', 'myanimelist.net',
    'anilist.co', 's4.anilist.co', 'cdn.myanimelist.net', 'trace.moe',
    'api.aniskip.com', 'aniskip.com', 'api.ani.zip', 'ani.zip',
    'api.github.com', 'github.com', 'raw.githubusercontent.com', 'objects.githubusercontent.com', 'localhost'
  ];

  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      const url = details.url.toLowerCase();
      const dynamicDomains = Object.values(animeService.getProviderDomains() || {});
      const isPlayer = playerAllowList.some(domain => url.includes(domain)) ||
                       dynamicDomains.some(domain => domain && url.includes(domain.toLowerCase()));
      if (isPlayer) return callback({ cancel: false });

      const isAd = adDomains.some(domain => url.includes(domain)) ||
                   adKeywords.some(keyword => url.includes(keyword));

      if (isAd) callback({ cancel: true });
      else callback({ cancel: false });
    }
  );

  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['*://*/*'] },
    (details, callback) => {
      const url = details.url.toLowerCase();
      const headers = details.requestHeaders;

      if (url.includes('zilla-networks.com/play')) {
        headers['Referer'] = 'https://animeav1.com/';
      } else if (url.includes('zilla-networks.com')) {
        headers['Referer'] = 'https://player.zilla-networks.com/';
      } else if (url.includes('animeav1') || url.includes('cdn.animeav1.com')) {
        headers['Referer'] = 'https://animeav1.com/';
      } else if (url.includes('animeflv')) {
        headers['Referer'] = 'https://www3.animeflv.net/';
      } else if (url.includes('tioanime')) {
        headers['Referer'] = 'https://tioanime.com/';
      } else if (url.includes('jkanime')) {
        headers['Referer'] = 'https://jkanime.net/';
      } else if (url.includes('monoschinos')) {
        headers['Referer'] = 'https://monoschinos.st/';
      } else if (url.includes('yourupload.com')) {
        headers['Referer'] = 'https://www.yourupload.com/';
      } else if (url.includes('mp4upload.com')) {
        headers['Referer'] = 'https://www.mp4upload.com/';
      } else if (url.includes('filemoon') || url.includes('dood') || url.includes('voe.sx') || url.includes('streamwish') || url.includes('streamtape') || url.includes('vidhide') || url.includes('ok.ru') || url.includes('uns.bio') || url.includes('upnshare')) {
        try {
          const origin = new URL(details.url).origin;
          headers['Referer'] = `${origin}/`;
        } catch (_) {}
      }

      callback({ requestHeaders: headers });
    }
  );

  session.defaultSession.webRequest.onHeadersReceived(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      const url = details.url.toLowerCase();
      if (url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1')) {
        return callback({ responseHeaders: details.responseHeaders });
      }

      const responseHeaders = { ...details.responseHeaders };
      for (const key of Object.keys(responseHeaders)) {
        const lower = key.toLowerCase();
        if (
          lower === 'x-frame-options' ||
          lower === 'frame-options' ||
          lower === 'cross-origin-resource-policy' ||
          lower === 'cross-origin-embedder-policy'
        ) {
          delete responseHeaders[key];
        } else if (lower === 'content-security-policy') {
          const filtered = (responseHeaders[key] || [])
            .map((policy) =>
              policy
                .split(';')
                .filter((part) => !part.trim().toLowerCase().startsWith('frame-ancestors'))
                .join(';')
            )
            .filter(Boolean);
          if (filtered.length > 0) {
            responseHeaders[key] = filtered;
          } else {
            delete responseHeaders[key];
          }
        }
      }

      callback({ responseHeaders });
    }
  );

  // Load saved custom provider domains before opening window
  const loadedDomains = loadSavedDomainsConfig();
  pushDiagLog('INFO', 'startup', `App v${app.getVersion()} iniciada | Navegador sistema: ${detectSystemBrowser()?.name || 'Ninguno'} | Dominios: ${JSON.stringify(loadedDomains.domains)}`);

  // If a remote config URL is configured, silently sync domains in background
  if (loadedDomains.remoteConfigUrl) {
    fetch(loadedDomains.remoteConfigUrl, { signal: AbortSignal.timeout(6000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        const remoteMap = json?.domains || json;
        if (remoteMap && typeof remoteMap === 'object') {
          saveDomainsConfig(remoteMap, loadedDomains.remoteConfigUrl);
          pushDiagLog('INFO', 'domains', `Dominios remotos sincronizados desde ${loadedDomains.remoteConfigUrl}`);
        }
      })
      .catch((e) => pushDiagLog('WARN', 'domains', `Sync remoto falló: ${e.message}`));
  }

  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// ─── Diagnostics, Editable Domains & GitHub Releases Updater IPC ────────────
ipcMain.handle('diag:log', (_, { level = 'ERROR', scope = 'renderer', message = '' } = {}) => {
  pushDiagLog(level, scope, message);
  return true;
});

ipcMain.handle('diag:getReport', () => {
  const browser = detectSystemBrowser();
  const domains = animeService.getProviderDomains();
  const header = [
    `=== Anime1v Desktop — Reporte de Diagnóstico ===`,
    `Versión: v${app.getVersion()}`,
    `Sistema: ${os.type()} ${os.release()} (${process.arch})`,
    `Electron: ${process.versions.electron} | Node: ${process.versions.node}`,
    `Navegador respaldo (Puppeteer): ${browser ? `${browser.name} (${browser.executablePath})` : 'No detectado (usará Chromium interno)'}`,
    `Dominios activos: ${JSON.stringify(domains)}`,
    `Fecha: ${new Date().toISOString()}`,
    ``,
    `--- Últimos ${diagLogs.length} eventos ---`,
    ...diagLogs.map((l) => `[${l.ts}] [${l.level}] [${l.scope}] ${l.message}`)
  ].join('\n');

  return {
    version: app.getVersion(),
    electron: process.versions.electron,
    osLabel: `${os.type()} ${os.release()} (${process.arch})`,
    browser,
    domains,
    logs: diagLogs.slice(-80),
    formattedReport: header
  };
});

ipcMain.handle('diag:clearLogs', () => {
  diagLogs.length = 0;
  try {
    const logPath = path.join(app.getPath('userData'), 'app-logs.txt');
    if (fs.existsSync(logPath)) fs.writeFileSync(logPath, '', 'utf8');
  } catch (_) {}
  pushDiagLog('INFO', 'diag', 'Registro limpiado por el usuario');
  return true;
});

ipcMain.handle('config:getDomains', () => {
  const saved = loadSavedDomainsConfig();
  return {
    domains: animeService.getProviderDomains(),
    defaults: animeService.getDefaultProviderDomains(),
    remoteConfigUrl: saved.remoteConfigUrl || ''
  };
});

ipcMain.handle('config:saveDomains', (_, { domains = {}, remoteConfigUrl = '' } = {}) => {
  const applied = saveDomainsConfig(domains, remoteConfigUrl);
  pushDiagLog('INFO', 'domains', `Dominios actualizados manualmente: ${JSON.stringify(applied)}`);
  return { ok: true, domains: applied };
});

ipcMain.handle('config:resetDomains', () => {
  const defaults = animeService.resetProviderDomains();
  saveDomainsConfig(defaults, '');
  pushDiagLog('INFO', 'domains', 'Dominios restablecidos a valores por defecto');
  return { ok: true, domains: defaults };
});

ipcMain.handle('config:syncRemoteDomains', async (_, remoteUrl) => {
  const url = String(remoteUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) {
    return { ok: false, error: 'Ingresa una URL válida (https://...)' };
  }
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Anime1v-Desktop' },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const map = json?.domains && typeof json.domains === 'object' ? json.domains : json;
    if (!map || typeof map !== 'object') throw new Error('Formato JSON inválido');
    const applied = saveDomainsConfig(map, url);
    pushDiagLog('INFO', 'domains', `Sincronizados dominios remotos: ${JSON.stringify(applied)}`);
    return { ok: true, domains: applied };
  } catch (e) {
    pushDiagLog('ERROR', 'domains', `Error sync remoto (${url}): ${e.message}`);
    return { ok: false, error: e.message };
  }
});

ipcMain.handle('updater:getConfig', () => {
  return {
    currentVersion: app.getVersion(),
    repo: loadUpdaterRepo()
  };
});

ipcMain.handle('updater:saveRepo', (_, repo) => {
  const clean = saveUpdaterRepo(repo);
  return { ok: true, repo: clean };
});

ipcMain.handle('updater:check', async (_, repoOverride) => {
  const repo = repoOverride ? saveUpdaterRepo(repoOverride) : loadUpdaterRepo();
  const currentVersion = app.getVersion();
  if (!repo || !repo.includes('/')) {
    return { ok: false, unconfigured: true, currentVersion, error: 'Configura tu repositorio GitHub (ej. usuario/anime1v) en Ajustes.' };
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        'User-Agent': `Anime1v-Desktop/${currentVersion}`,
        'Accept': 'application/vnd.github+json'
      },
      signal: AbortSignal.timeout(8000)
    });
    if (res.status === 404) {
      return { ok: true, hasUpdate: false, currentVersion, latestVersion: currentVersion, message: 'Aún no hay Releases publicados en ese repositorio.' };
    }
    if (!res.ok) throw new Error(`GitHub API HTTP ${res.status}`);
    const rel = await res.json();
    const latestVersion = String(rel.tag_name || rel.name || '').replace(/^v/i, '').trim() || currentVersion;
    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;
    const assets = Array.isArray(rel.assets) ? rel.assets : [];
    const exeAsset =
      assets.find((a) => /setup.*\.exe$/i.test(a.name || '')) ||
      assets.find((a) => /\.exe$/i.test(a.name || '')) ||
      null;

    return {
      ok: true,
      hasUpdate,
      currentVersion,
      latestVersion,
      releaseName: rel.name || `v${latestVersion}`,
      notes: String(rel.body || '').slice(0, 600),
      downloadUrl: exeAsset?.browser_download_url || '',
      fileName: exeAsset?.name || `Anime1v-Setup-${latestVersion}.exe`,
      htmlUrl: rel.html_url || `https://github.com/${repo}/releases`
    };
  } catch (e) {
    pushDiagLog('WARN', 'updater', `Error buscando actualizaciones (${repo}): ${e.message}`);
    return { ok: false, currentVersion, error: e.message };
  }
});

ipcMain.handle('updater:downloadAndInstall', async (event, { downloadUrl, fileName } = {}) => {
  if (!downloadUrl || !/^https?:\/\//i.test(downloadUrl)) {
    return { ok: false, error: 'No hay un enlace .exe válido en este Release.' };
  }
  try {
    const axios = require('axios');
    const { spawn } = require('child_process');
    const safeName = path.basename(fileName || 'Anime1v-Update.exe').replace(/[^a-zA-Z0-9._ -]/g, '_');
    const destPath = path.join(app.getPath('temp'), safeName);

    const response = await axios({
      method: 'GET',
      url: downloadUrl,
      responseType: 'stream',
      timeout: 30000,
      headers: { 'User-Agent': `Anime1v-Desktop/${app.getVersion()}` }
    });

    const totalBytes = parseInt(response.headers['content-length'] || '0', 10) || 0;
    let downloadedBytes = 0;
    let lastEmit = 0;
    const writer = fs.createWriteStream(destPath);

    await new Promise((resolve, reject) => {
      response.data.on('data', (chunk) => {
        downloadedBytes += chunk.length;
        const now = Date.now();
        if (now - lastEmit > 250 || (totalBytes > 0 && downloadedBytes >= totalBytes)) {
          lastEmit = now;
          const percent = totalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : 0;
          if (!event.sender.isDestroyed()) {
            event.sender.send('updater:progress', {
              percent,
              downloadedMB: (downloadedBytes / (1024 * 1024)).toFixed(1),
              totalMB: totalBytes > 0 ? (totalBytes / (1024 * 1024)).toFixed(1) : '?'
            });
          }
        }
      });
      response.data.pipe(writer);
      writer.on('finish', resolve);
      writer.on('error', reject);
      response.data.on('error', reject);
    });

    pushDiagLog('INFO', 'updater', `Actualización descargada en ${destPath}, lanzando instalador...`);
    const child = spawn(destPath, [], { detached: true, stdio: 'ignore' });
    child.unref();
    setTimeout(() => app.quit(), 700);
    return { ok: true, destPath };
  } catch (e) {
    pushDiagLog('ERROR', 'updater', `Error descargando actualización: ${e.message}`);
    return { ok: false, error: e.message };
  }
});

app.on('before-quit', () => {
  closeSharedBrowser();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
