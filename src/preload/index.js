const { contextBridge, ipcRenderer } = require('electron')
const { electronAPI } = require('@electron-toolkit/preload')

const api = {
  searchAnime: (query, domain) => ipcRenderer.invoke('anime:search', query, domain),
  getAnimeInfo: (url) => ipcRenderer.invoke('anime:info', url),
  getEpisodeLinks: (url, includeMega, excludeServers) => ipcRenderer.invoke('anime:episode', url, includeMega, excludeServers),
  downloadEpisode: (options) => ipcRenderer.invoke('anime:download', options),
  getDownloadStatus: (id) => ipcRenderer.invoke('anime:getDownloadStatus', id),
  listAnimeDownloadedFiles: (data) => ipcRenderer.invoke('anime:listAnimeDownloadedFiles', data),
  getDownloadedFilePath: (data) => ipcRenderer.invoke('anime:getDownloadedFilePath', data),
  deleteDownloadedFile: (data) => ipcRenderer.invoke('anime:deleteDownloadedFile', data),
  openFile: (filename) => ipcRenderer.invoke('anime:openFile', filename),
  openDownloadsDir: () => ipcRenderer.invoke('anime:openDownloadsDir'),
  listAllDownloads: () => ipcRenderer.invoke('anime:listAllDownloads'),
  deleteFileByPath: (targetPath) => ipcRenderer.invoke('anime:deleteFileByPath', targetPath),
  getDownloadsDir: () => ipcRenderer.invoke('anime:getDownloadsDir'),
  chooseDownloadsDir: () => ipcRenderer.invoke('anime:chooseDownloadsDir'),
  getPlayerProgress: () => ipcRenderer.invoke('player:getProgress'),
  seekPlayerTo: (seconds) => ipcRenderer.invoke('player:seekTo', seconds),
  syncFullscreenOverlay: (payload) => ipcRenderer.invoke('player:syncFullscreenOverlay', payload),
  setPlayerPlaybackRate: (rate) => ipcRenderer.invoke('player:setPlaybackRate', rate),
  exportBackup: (jsonString) => ipcRenderer.invoke('backup:export', jsonString),
  importBackup: () => ipcRenderer.invoke('backup:import'),
  detectExternalPlayers: () => ipcRenderer.invoke('player:detectExternalPlayers'),
  chooseExternalPlayer: () => ipcRenderer.invoke('player:chooseExternalPlayer'),
  openExternalPlayer: (options) => ipcRenderer.invoke('player:openExternal', options),
  openExternalUrl: (url) => ipcRenderer.invoke('app:openExternalUrl', url),
  getFillerList: (titles) => ipcRenderer.invoke('meta:getFillerList', titles),
  getAnimeThemes: (malId) => ipcRenderer.invoke('meta:getAnimeThemes', malId),
  updateTaskbarState: (state) => ipcRenderer.invoke('player:updateTaskbarState', state),
  togglePlayerPlayPause: () => ipcRenderer.invoke('player:togglePlayPause'),
  onTaskbarAction: (callback) => {
    ipcRenderer.removeAllListeners('player:taskbarAction');
    ipcRenderer.on('player:taskbarAction', (_, action) => callback(action));
  },
  diagLog: (entry) => ipcRenderer.invoke('diag:log', entry),
  getDiagReport: () => ipcRenderer.invoke('diag:getReport'),
  clearDiagLogs: () => ipcRenderer.invoke('diag:clearLogs'),
  getProviderDomains: () => ipcRenderer.invoke('config:getDomains'),
  saveProviderDomains: (payload) => ipcRenderer.invoke('config:saveDomains', payload),
  resetProviderDomains: () => ipcRenderer.invoke('config:resetDomains'),
  syncRemoteDomains: (url) => ipcRenderer.invoke('config:syncRemoteDomains', url),
  getUpdaterConfig: () => ipcRenderer.invoke('updater:getConfig'),
  saveUpdaterRepo: (repo) => ipcRenderer.invoke('updater:saveRepo', repo),
  checkForUpdates: (repo) => ipcRenderer.invoke('updater:check', repo),
  downloadAndInstallUpdate: (payload) => ipcRenderer.invoke('updater:downloadAndInstall', payload),
  onUpdaterProgress: (callback) => {
    ipcRenderer.removeAllListeners('updater:progress');
    ipcRenderer.on('updater:progress', (_, data) => callback(data));
  }
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  window.electron = electronAPI
  window.api = api
}
