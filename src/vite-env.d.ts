/// <reference types="vite/client" />

type DownloadRequest = {
  id: string;
  url: string;
  targetDir: string;
  format: "mp3" | "m4a" | "opus";
  quality: "best" | "320" | "256" | "192";
  includePlaylist: boolean;
};

type ScannedTrack = {
  path: string;
  name: string;
  artist: string;
  album: string;
  folder: string;
  size: number;
  modified: number;
  thumbnail?: string;
};

type DownloadMetadata = {
  title: string;
  artist: string;
  album: string;
  duration?: number;
  thumbnail?: string;
  isPlaylist: boolean;
  entries?: number;
};

interface Window {
  pickme: {
    chooseStorage: () => Promise<string | null>;
    getDefaultStorage: () => Promise<string>;
    scanLibrary: (root: string) => Promise<ScannedTrack[]>;
    createFolder: (root: string, folderName: string) => Promise<string>;
    moveTrack: (filePath: string, destinationDir: string) => Promise<string>;
    showTrack: (filePath: string) => Promise<void>;
    cleanTags: (filePath: string, artist: string, title: string) => Promise<string>;
    diagnostics: () => Promise<{ ytdlp: string; ytdlpVersion: string; ffmpegVersion: string }>;
    startDownload: (request: DownloadRequest) => Promise<{ ok: boolean }>;
    cancelDownload: (id: string) => Promise<{ ok: boolean }>;
    onDownloadProgress: (callback: (payload: { id: string; progress: number; speed?: string }) => void) => () => void;
    onDownloadMetadata: (callback: (payload: { id: string; metadata: DownloadMetadata }) => void) => () => void;
    onDownloadPhase: (callback: (payload: { id: string; phase: string }) => void) => () => void;
    onDownloadDone: (callback: (payload: { id: string; ok: boolean; code: number; targetDir?: string }) => void) => () => void;
    onDownloadLog: (callback: (payload: { id: string; message: string }) => void) => () => void;
  };
}
