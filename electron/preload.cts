import { contextBridge, ipcRenderer } from "electron";

type DownloadRequest = {
  id: string;
  url: string;
  targetDir: string;
  format: "mp3" | "m4a" | "opus";
  quality: "best" | "320" | "256" | "192";
  includePlaylist: boolean;
};

contextBridge.exposeInMainWorld("pickme", {
  chooseStorage: () => ipcRenderer.invoke("dialog:storage"),
  getDefaultStorage: () => ipcRenderer.invoke("app:default-storage"),
  scanLibrary: (root: string) => ipcRenderer.invoke("library:scan", root),
  createFolder: (root: string, folderName: string) => ipcRenderer.invoke("folder:create", root, folderName),
  moveTrack: (filePath: string, destinationDir: string) => ipcRenderer.invoke("track:move", filePath, destinationDir),
  showTrack: (filePath: string) => ipcRenderer.invoke("track:show", filePath),
  cleanTags: (filePath: string, artist: string, title: string) => ipcRenderer.invoke("track:clean-tags", filePath, artist, title),
  diagnostics: () => ipcRenderer.invoke("app:diagnostics"),
  startDownload: (request: DownloadRequest) => ipcRenderer.invoke("download:start", request),
  cancelDownload: (id: string) => ipcRenderer.invoke("download:cancel", id),
  onDownloadProgress: (callback: (payload: { id: string; progress: number }) => void) => {
    const listener = (_: unknown, payload: { id: string; progress: number; speed?: string }) => callback(payload);
    ipcRenderer.on("download:progress", listener);
    return () => ipcRenderer.removeListener("download:progress", listener);
  },
  onDownloadMetadata: (callback: (payload: { id: string; metadata: unknown }) => void) => {
    const listener = (_: unknown, payload: { id: string; metadata: unknown }) => callback(payload);
    ipcRenderer.on("download:metadata", listener);
    return () => ipcRenderer.removeListener("download:metadata", listener);
  },
  onDownloadPhase: (callback: (payload: { id: string; phase: string }) => void) => {
    const listener = (_: unknown, payload: { id: string; phase: string }) => callback(payload);
    ipcRenderer.on("download:phase", listener);
    return () => ipcRenderer.removeListener("download:phase", listener);
  },
  onDownloadDone: (callback: (payload: { id: string; ok: boolean; code: number }) => void) => {
    const listener = (_: unknown, payload: { id: string; ok: boolean; code: number }) => callback(payload);
    ipcRenderer.on("download:done", listener);
    return () => ipcRenderer.removeListener("download:done", listener);
  },
  onDownloadLog: (callback: (payload: { id: string; message: string }) => void) => {
    const listener = (_: unknown, payload: { id: string; message: string }) => callback(payload);
    ipcRenderer.on("download:log", listener);
    return () => ipcRenderer.removeListener("download:log", listener);
  }
});
