import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from "electron";
import path from "node:path";
import fs from "node:fs/promises";
import { existsSync, mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isDev = !app.isPackaged && !process.env.PICKME_SCREENSHOT;
const jobs = new Map<string, ReturnType<typeof spawn>>();

protocol.registerSchemesAsPrivileged([
  {
    scheme: "media",
    privileges: {
      standard: true,
      secure: true,
      stream: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  }
]);

type DownloadRequest = {
  id: string;
  url: string;
  targetDir: string;
  format: "mp3" | "m4a" | "opus";
  quality: "best" | "320" | "256" | "192";
  includePlaylist: boolean;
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

const ensureDir = (dir: string) => {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
};

const getYtDlpPath = () => {
  const exe = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";
  const unpacked = path.join(process.resourcesPath || "", "app.asar.unpacked", "node_modules", "youtube-dl-exec", "bin", exe);
  const local = path.join(app.getAppPath(), "node_modules", "youtube-dl-exec", "bin", exe);
  if (existsSync(unpacked)) return unpacked;
  if (existsSync(local)) return local;
  return exe;
};

const isPlaylistOnlyUrl = (rawUrl: string) => {
  try {
    const parsed = new URL(rawUrl);
    const hasVideo = parsed.searchParams.has("v");
    const hasPlaylist = parsed.searchParams.has("list") || parsed.pathname.includes("playlist");
    return hasPlaylist && !hasVideo;
  } catch {
    return false;
  }
};

const killProcessTree = (child: ReturnType<typeof spawn>) => {
  if (!child.pid) {
    child.kill();
    return;
  }

  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
    return;
  }

  child.kill("SIGTERM");
};

const collectProcessOutput = (command: string, args: string[]) => {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    let output = "";
    let errorOutput = "";

    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });

    child.stderr.on("data", (chunk: Buffer) => {
      errorOutput += chunk.toString();
    });

    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0 && output.trim()) resolve(output);
      else reject(new Error(errorOutput.trim() || `yt-dlp exited with code ${code}`));
    });
  });
};

const withTimeout = async <T,>(promise: Promise<T>, milliseconds: number, message: string) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), milliseconds);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const getMetadata = async (url: string): Promise<DownloadMetadata> => {
  const ytdlp = getYtDlpPath();
  const raw = await collectProcessOutput(ytdlp, ["--dump-single-json", "--no-warnings", "--skip-download", url]);
  const info = JSON.parse(raw);
  const firstEntry = Array.isArray(info.entries) ? info.entries.find(Boolean) : null;
  const source = firstEntry || info;
  return {
    title: info.title || source?.title || "Untitled download",
    artist: source?.artist || source?.creator || source?.uploader || info.uploader || "Unknown Artist",
    album: source?.album || info.title || "YouTube Music",
    duration: source?.duration || info.duration,
    thumbnail: source?.thumbnail || info.thumbnail,
    isPlaylist: Array.isArray(info.entries),
    entries: Array.isArray(info.entries) ? info.entries.length : undefined
  };
};

const createWindow = async () => {
  const screenshotPath = process.env.PICKME_SCREENSHOT;
  const win = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 1180,
    minHeight: 760,
    show: !screenshotPath,
    backgroundColor: "#071016",
    title: "PickMe Downloader",
    icon: path.join(app.getAppPath(), "build", "icon.png"),
    titleBarStyle: "hidden",
    titleBarOverlay: {
      color: "#071016",
      symbolColor: "#d8f4ff",
      height: 42
    },
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      offscreen: Boolean(screenshotPath)
    }
  });

  let latestPaint: Electron.NativeImage | null = null;
  if (screenshotPath) {
    win.webContents.on("paint", (_event, _dirty, image) => {
      latestPaint = image;
    });
    win.webContents.setFrameRate(30);
  }

  if (isDev) {
    await win.loadURL("http://127.0.0.1:5173");
  } else {
    await win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  if (screenshotPath) {
    setTimeout(async () => {
      await win.webContents.executeJavaScript("document.fonts ? document.fonts.ready.then(() => true) : true");
      const image = await win.webContents.capturePage();
      const paintImage = image.isEmpty() ? latestPaint : image;
      if (paintImage) {
        await fs.writeFile(screenshotPath, paintImage.toPNG());
        app.quit();
      }
    }, 2200);
  }
};

app.whenReady().then(() => {
  protocol.handle("media", async (request) => {
    const url = new URL(request.url);
    const filePath = decodeURIComponent(url.pathname.slice(1));
    return net.fetch(pathToFileURL(filePath).toString());
  });

  void createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

ipcMain.handle("dialog:storage", async () => {
  const result = await dialog.showOpenDialog({
    title: "Choose a music storage folder",
    properties: ["openDirectory", "createDirectory"]
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle("app:default-storage", async () => {
  return app.getPath("music");
});

ipcMain.handle("library:scan", async (_event, root: string) => {
  const audioExt = new Set([".mp3", ".m4a", ".opus", ".ogg", ".wav", ".flac", ".aac"]);
  const imageExt = [".jpg", ".jpeg", ".png", ".webp"];
  const tracks: Array<{ path: string; name: string; artist: string; album: string; folder: string; size: number; modified: number; thumbnail?: string }> = [];

  const walk = async (dir: string) => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    await Promise.all(entries.map(async (entry) => {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
        return;
      }
      if (!audioExt.has(path.extname(entry.name).toLowerCase())) return;
      const stat = await fs.stat(fullPath);
      const parsed = path.parse(fullPath);
      const thumb = imageExt
        .map((ext) => path.join(parsed.dir, `${parsed.name}${ext}`))
        .find((candidate) => existsSync(candidate));
      const relativeFolder = path.relative(root, path.dirname(fullPath)) || "Music";
      const folderParts = relativeFolder.split(path.sep).filter(Boolean);
      tracks.push({
        path: fullPath,
        name: path.basename(entry.name, path.extname(entry.name)),
        artist: folderParts.at(-1) || "Unknown Artist",
        album: folderParts.at(-2) || folderParts.at(0) || "Local Library",
        folder: relativeFolder,
        size: stat.size,
        modified: stat.mtimeMs,
        thumbnail: thumb
      });
    }));
  };

  ensureDir(root);
  await walk(root);
  return tracks.sort((a, b) => b.modified - a.modified);
});

ipcMain.handle("folder:create", async (_event, root: string, folderName: string) => {
  const clean = folderName.replace(/[<>:"/\\|?*]/g, "").trim();
  if (!clean) throw new Error("Folder name is empty.");
  const folderPath = path.join(root, clean);
  ensureDir(folderPath);
  return folderPath;
});

ipcMain.handle("track:move", async (_event, filePath: string, destinationDir: string) => {
  ensureDir(destinationDir);
  const nextPath = path.join(destinationDir, path.basename(filePath));
  await fs.rename(filePath, nextPath);
  return nextPath;
});

ipcMain.handle("track:show", async (_event, filePath: string) => {
  shell.showItemInFolder(filePath);
});

ipcMain.handle("track:clean-tags", async (_event, filePath: string, artist: string, title: string) => {
  const sanitize = (value: string) => value.replace(/[<>:"/\\|?*]/g, "").replace(/\s+/g, " ").trim() || "Unknown";
  const parsed = path.parse(filePath);
  const cleanBase = `${sanitize(artist)} - ${sanitize(title)}`;
  const nextPath = path.join(parsed.dir, `${cleanBase}${parsed.ext}`);
  if (nextPath !== filePath && !existsSync(nextPath)) {
    await fs.rename(filePath, nextPath);
  }

  for (const ext of [".jpg", ".jpeg", ".png", ".webp"]) {
    const oldThumb = path.join(parsed.dir, `${parsed.name}${ext}`);
    if (!existsSync(oldThumb)) continue;
    const newThumb = path.join(parsed.dir, `${cleanBase}${ext}`);
    if (oldThumb !== newThumb && !existsSync(newThumb)) await fs.rename(oldThumb, newThumb);
  }

  return existsSync(nextPath) ? nextPath : filePath;
});

ipcMain.handle("app:diagnostics", async () => {
  const ytdlp = getYtDlpPath();
  const readVersion = async (command: string, args: string[]) => {
    try {
      return (await withTimeout(collectProcessOutput(command, args), 6000, "Timed out")).trim().split(/\r?\n/)[0];
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };

  return {
    ytdlp,
    ytdlpVersion: await readVersion(ytdlp, ["--version"]),
    ffmpegVersion: await readVersion("ffmpeg", ["-version"])
  };
});

ipcMain.handle("download:start", async (event, request: DownloadRequest) => {
  ensureDir(request.targetDir);
  const ytdlp = getYtDlpPath();

  if (isPlaylistOnlyUrl(request.url) && !request.includePlaylist) {
    event.sender.send("download:log", { id: request.id, message: "This is a playlist-only link. Turn on playlist mode if you want to download the playlist." });
    event.sender.send("download:done", { id: request.id, ok: false, code: -2, targetDir: request.targetDir });
    return { ok: false };
  }

  event.sender.send("download:phase", { id: request.id, phase: "Downloading" });

  void withTimeout(getMetadata(request.url), 12000, "Metadata lookup timed out; download is still running.")
    .then((metadata) => event.sender.send("download:metadata", { id: request.id, metadata }))
    .catch((error) => event.sender.send("download:log", { id: request.id, message: error instanceof Error ? error.message : String(error) }));

  const args = [
    "--newline",
    "--no-continue",
    "--restrict-filenames",
    "--extract-audio",
    "--audio-format",
    request.format
  ];

  if (!request.includePlaylist) args.push("--no-playlist");
  if (request.quality !== "best") args.push("--audio-quality", `${request.quality}K`);

  args.push(
    "--write-thumbnail",
    "--convert-thumbnails",
    "jpg",
    "--embed-metadata",
    "--embed-thumbnail",
    "-o",
    path.join(request.targetDir, "%(artist,creator,uploader|Unknown Artist)s", "%(title)s.%(ext)s"),
    request.url
  );

  const child = spawn(ytdlp, args, { windowsHide: true });
  jobs.set(request.id, child);

  const handleOutput = (chunk: Buffer) => {
    const text = chunk.toString();
    const match = text.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
    if (match) event.sender.send("download:progress", { id: request.id, progress: Number(match[1]), speed: text.match(/at\s+([^\s]+\/s)/)?.[1] });
    const itemMatch = text.match(/Downloading item\s+(\d+)\s+of\s+(\d+)/i);
    if (itemMatch) event.sender.send("download:phase", { id: request.id, phase: `Playlist item ${itemMatch[1]} of ${itemMatch[2]}` });
    if (text.includes("[ExtractAudio]")) event.sender.send("download:phase", { id: request.id, phase: "Converting audio" });
    if (text.includes("[EmbedThumbnail]")) event.sender.send("download:phase", { id: request.id, phase: "Embedding thumbnail" });
    if (text.includes("has already been downloaded")) event.sender.send("download:progress", { id: request.id, progress: 100 });
  };

  child.stdout.on("data", handleOutput);

  child.stderr.on("data", (chunk: Buffer) => {
    handleOutput(chunk);
    event.sender.send("download:log", { id: request.id, message: chunk.toString() });
  });

  child.on("error", (error) => {
    jobs.delete(request.id);
    event.sender.send("download:log", { id: request.id, message: error.message });
    event.sender.send("download:done", { id: request.id, ok: false, code: -1 });
  });

  child.on("close", (code) => {
    jobs.delete(request.id);
    event.sender.send("download:done", { id: request.id, ok: code === 0, code, targetDir: request.targetDir });
  });

  return { ok: true };
});

ipcMain.handle("download:cancel", async (_event, id: string) => {
  const job = jobs.get(id);
  if (job) killProcessTree(job);
  jobs.delete(id);
  return { ok: true };
});
