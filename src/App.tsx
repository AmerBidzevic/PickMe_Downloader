import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  AudioLines,
  Check,
  ChevronDown,
  CirclePause,
  Download,
  Folder,
  FolderPlus,
  Heart,
  ListFilter,
  Loader2,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Plus,
  RotateCw,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  X
} from "lucide-react";
import { defaultFolders } from "./data/seed";

type QueueItem = {
  id: string;
  url: string;
  targetFolder: string;
  title: string;
  artist: string;
  album: string;
  thumbnail?: string;
  status: "Reading link" | "Queued" | "Downloading" | "Converting audio" | "Embedding thumbnail" | "Complete" | "Failed" | string;
  progress: number;
  speed?: string;
  error?: string;
  entries?: number;
  includePlaylist: boolean;
};

type Track = {
  id: string;
  name: string;
  artist: string;
  album: string;
  duration: string;
  folder: string;
  status: string;
  path?: string;
  size?: number;
  modified?: number;
  thumbnail?: string;
  favorite?: boolean;
};

type Diagnostics = {
  ytdlp: string;
  ytdlpVersion: string;
  ffmpegVersion: string;
};

const formatBytes = (size = 0) => {
  if (!size) return "-";
  const units = ["B", "KB", "MB", "GB"];
  let value = size;
  let unit = 0;
  while (value > 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit > 1 ? 1 : 0)} ${units[unit]}`;
};

const formatDuration = (seconds?: number) => {
  if (!seconds) return "--:--";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};

const mediaUrl = (filePath?: string) => (filePath ? `media://track/${encodeURIComponent(filePath)}` : "");
const topFolder = (folder: string) => folder.split(/[\\/]/)[0] || "Music";

export default function App() {
  const [storage, setStorage] = useState(() => localStorage.getItem("pickme-storage") || "");
  const [folders, setFolders] = useState(defaultFolders);
  const [activeFolder, setActiveFolder] = useState("Music");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [url, setUrl] = useState("");
  const [format, setFormat] = useState<DownloadRequest["format"]>("mp3");
  const [quality, setQuality] = useState<DownloadRequest["quality"]>("320");
  const [includePlaylist, setIncludePlaylist] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [playing, setPlaying] = useState(false);
  const [newFolder, setNewFolder] = useState("");
  const [toast, setToast] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [diagnostics, setDiagnostics] = useState<Diagnostics | null>(null);
  const [favorites, setFavorites] = useState<string[]>(() => JSON.parse(localStorage.getItem("pickme-favorites") || "[]") as string[]);
  const [volume, setVolume] = useState(() => Number(localStorage.getItem("pickme-volume") || "0.55"));
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);

  const selectedTrack = tracks.find((track) => track.id === selectedId) || tracks[0];
  const activeDownloads = queue.filter((item) => !["Complete", "Failed", "Cancelled"].includes(item.status));
  const currentSpeed = activeDownloads.find((item) => item.speed)?.speed || "-";
  const primaryDownload = activeDownloads[0];

  const visibleTracks = useMemo(() => {
    return tracks.filter((track) => {
      const folderMatch = activeFolder === "Music" || (activeFolder === "Favorites" ? track.favorite : topFolder(track.folder) === activeFolder);
      const queryMatch = [track.name, track.artist, track.album, track.folder].join(" ").toLowerCase().includes(query.toLowerCase());
      return folderMatch && queryMatch;
    });
  }, [tracks, activeFolder, query]);

  const scan = async (root = storage) => {
    if (!root) return;
    const scanned = await window.pickme.scanLibrary(root);
    const nextTracks = scanned.map((track) => ({
      id: track.path,
      name: track.name,
      artist: track.artist,
      album: track.album,
      duration: "--:--",
      folder: track.folder,
      status: "Ready",
      path: track.path,
      size: track.size,
      modified: track.modified,
      thumbnail: track.thumbnail,
      favorite: favorites.includes(track.path)
    }));

    setTracks(nextTracks);
    setFolders((items) => Array.from(new Set([...defaultFolders, ...nextTracks.map((track) => topFolder(track.folder))])));
    setSelectedId((current) => current && nextTracks.some((track) => track.id === current) ? current : nextTracks[0]?.id || "");
  };

  useEffect(() => {
    localStorage.setItem("pickme-favorites", JSON.stringify(favorites));
    setTracks((items) => items.map((track) => ({ ...track, favorite: favorites.includes(track.id) })));
  }, [favorites]);

  useEffect(() => {
    const safeVolume = Math.min(1, Math.max(0, volume));
    localStorage.setItem("pickme-volume", String(safeVolume));
    if (audioRef.current) audioRef.current.volume = safeVolume;
  }, [volume, selectedTrack?.path]);

  useEffect(() => {
    if (storage) {
      localStorage.setItem("pickme-storage", storage);
      void scan(storage);
      return;
    }

    void window.pickme.getDefaultStorage().then((defaultStorage) => {
      setStorage(defaultStorage);
      localStorage.setItem("pickme-storage", defaultStorage);
      void scan(defaultStorage);
    });
  }, [storage]);

  useEffect(() => {
    const offProgress = window.pickme.onDownloadProgress(({ id, progress, speed }) => {
      setQueue((items) => items.map((item) => (item.id === id && !["Complete", "Failed", "Cancelled"].includes(item.status) ? { ...item, progress, speed, status: "Downloading" } : item)));
    });
    const offMetadata = window.pickme.onDownloadMetadata(({ id, metadata }) => {
      setQueue((items) => items.map((item) => (item.id === id ? {
        ...item,
        title: metadata.title,
        artist: metadata.artist,
        album: metadata.album,
        thumbnail: metadata.thumbnail,
        entries: metadata.entries,
        status: ["Complete", "Failed"].includes(item.status) ? item.status : "Downloading"
      } : item)));
    });
    const offPhase = window.pickme.onDownloadPhase(({ id, phase }) => {
      setQueue((items) => items.map((item) => (item.id === id && !["Complete", "Failed", "Cancelled"].includes(item.status) ? { ...item, status: phase } : item)));
    });
    const offDone = window.pickme.onDownloadDone(async ({ id, ok }) => {
      setQueue((items) => items.map((item) => (item.id === id ? { ...item, progress: ok ? 100 : item.progress, status: item.status === "Cancelled" ? "Cancelled" : ok ? "Complete" : "Failed" } : item)));
      await scan();
    });
    const offLog = window.pickme.onDownloadLog(({ id, message }) => {
      if (!/error|failed|not found|unable|ffmpeg/i.test(message)) return;
      setQueue((items) => items.map((item) => (item.id === id ? { ...item, error: message.trim().slice(0, 220) } : item)));
    });
    return () => {
      offProgress();
      offMetadata();
      offPhase();
      offDone();
      offLog();
    };
  }, [storage]);

  const chooseStorage = async () => {
    const next = await window.pickme.chooseStorage();
    if (!next) return;
    setStorage(next);
    await scan(next);
  };

  const addDownload = () => {
    const trimmed = url.trim();
    if (!trimmed) return;
    if (!storage) {
      setToast("Choose a storage folder before starting a download.");
      return;
    }
    const id = crypto.randomUUID();
    const item: QueueItem = {
      id,
      url: trimmed,
      targetFolder: activeFolder,
      title: "Reading link...",
      artist: "Starting download",
      album: activeFolder,
      status: "Starting",
      progress: 0,
      includePlaylist
    };
    setQueue((items) => [item, ...items]);
    setUrl("");
    void window.pickme.startDownload({
      id,
      url: trimmed,
      targetDir: `${storage}\\${activeFolder}`,
      format,
      quality,
      includePlaylist
    }).catch((error) => {
      setQueue((items) => items.map((queueItem) => queueItem.id === id ? { ...queueItem, status: "Failed", error: String(error) } : queueItem));
      setToast("Download failed to start. Check the link and try again.");
    });
  };

  const createFolder = async () => {
    const name = newFolder.trim();
    if (!name || folders.includes(name) || !storage) return;
    await window.pickme.createFolder(storage, name);
    setFolders((items) => [...items, name]);
    setActiveFolder(name);
    setNewFolder("");
  };

  const moveTrack = async (trackId: string, folder: string) => {
    const track = tracks.find((item) => item.id === trackId);
    if (!track?.path || !storage) return;
    const nextPath = await window.pickme.moveTrack(track.path, `${storage}\\${folder}`);
    setTracks((items) => items.map((item) => (item.id === trackId ? { ...item, id: nextPath, path: nextPath, folder } : item)));
    setSelectedId(nextPath);
  };

  const openSettings = async () => {
    setSettingsOpen(true);
    setDiagnostics(await window.pickme.diagnostics());
  };

  const toggleFavorite = (track = selectedTrack) => {
    if (!track?.id) return;
    setFavorites((items) => items.includes(track.id) ? items.filter((id) => id !== track.id) : [...items, track.id]);
  };

  const selectRelativeTrack = (offset: number) => {
    if (!visibleTracks.length) return;
    const currentIndex = Math.max(0, visibleTracks.findIndex((track) => track.id === selectedTrack?.id));
    const nextTrack = visibleTracks[(currentIndex + offset + visibleTracks.length) % visibleTracks.length];
    setSelectedId(nextTrack.id);
    setPlaying(false);
  };

  const shuffleTrack = () => {
    if (!visibleTracks.length) return;
    const candidates = visibleTracks.filter((track) => track.id !== selectedTrack?.id);
    const nextTrack = candidates[Math.floor(Math.random() * candidates.length)] || visibleTracks[0];
    setSelectedId(nextTrack.id);
    setPlaying(false);
  };

  const cleanTags = async () => {
    if (!selectedTrack?.path) {
      setToast("Select a local track before cleaning tags.");
      return;
    }
    const nextPath = await window.pickme.cleanTags(selectedTrack.path, selectedTrack.artist, selectedTrack.name);
    await scan();
    setSelectedId(nextPath);
    setToast("File name and thumbnail sidecar cleaned.");
  };

  const pauseAll = () => {
    activeDownloads.forEach((item) => void window.pickme.cancelDownload(item.id));
    setQueue((items) => items.map((item) => activeDownloads.some((download) => download.id === item.id) ? { ...item, status: "Cancelled", error: "Cancelled by user." } : item));
  };

  const playSelected = async () => {
    if (!selectedTrack?.path) return;
    if (playing) {
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    await audioRef.current?.play();
    setPlaying(true);
  };

  const seekTo = (nextTime: number) => {
    if (!audioRef.current || !Number.isFinite(nextTime)) return;
    audioRef.current.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark"><Music2 size={18} /></div>
          <span>PickMe Downloader</span>
        </div>
        <div className="command-strip">
          <div className="link-input">
            <Plus size={16} />
            <input value={url} onChange={(event) => setUrl(event.target.value)} onKeyDown={(event) => event.key === "Enter" && addDownload()} placeholder="Paste a YouTube or YouTube Music link" />
            <button onClick={addDownload}>Add Link</button>
          </div>
          <select value={format} onChange={(event) => setFormat(event.target.value as DownloadRequest["format"])}>
            <option value="mp3">MP3</option>
            <option value="m4a">M4A</option>
            <option value="opus">Opus</option>
          </select>
          <select value={quality} onChange={(event) => setQuality(event.target.value as DownloadRequest["quality"])}>
            <option value="320">320 kbps</option>
            <option value="256">256 kbps</option>
            <option value="192">192 kbps</option>
            <option value="best">Best</option>
          </select>
          <label className="playlist-toggle" title="Off downloads only the current song/video from links that include a playlist. On allows full playlist downloads.">
            <input checked={includePlaylist} onChange={(event) => setIncludePlaylist(event.target.checked)} type="checkbox" />
            <span>Playlist</span>
          </label>
        </div>
      </header>

      <main className="workspace">
        <aside className="sidebar">
          <section>
            <div className="section-title">Library</div>
            {["Music", "Recently Added", "Favorites"].map((item, index) => (
              <button className={`nav-row ${activeFolder === item ? "active" : ""}`} key={item} onClick={() => setActiveFolder(item)}>
                {index === 0 ? <Music2 size={17} /> : index === 1 ? <RotateCw size={17} /> : <Heart size={17} />}
                <span>{item}</span>
                <strong>{index === 0 ? tracks.length : index === 1 ? tracks.filter((track) => Date.now() - (track.modified || 0) < 86400000).length : favorites.length}</strong>
              </button>
            ))}
          </section>

          <section className="folder-section">
            <div className="section-title with-action">Folders <FolderPlus size={16} /></div>
            {folders.map((folder) => (
              <button
                className={`folder-row ${activeFolder === folder ? "active" : ""}`}
                key={folder}
                onClick={() => setActiveFolder(folder)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => void moveTrack(event.dataTransfer.getData("track-id"), folder)}
              >
                <Folder size={17} />
                <span>{folder}</span>
                <strong>{tracks.filter((track) => folder === "Music" || topFolder(track.folder) === folder).length}</strong>
              </button>
            ))}
            <div className="new-folder">
              <input value={newFolder} onChange={(event) => setNewFolder(event.target.value)} placeholder="New folder" onKeyDown={(event) => event.key === "Enter" && void createFolder()} />
              <button onClick={createFolder}><Plus size={15} /></button>
            </div>
          </section>

          <section className="storage-card">
            <div className="card-heading">Storage Location <MoreHorizontal size={16} /></div>
            <strong>{storage || "Choose a folder"}</strong>
            <span>{tracks.length} local track{tracks.length === 1 ? "" : "s"} indexed</span>
            <div className="meter"><i style={{ width: tracks.length ? "64%" : "8%" }} /></div>
            <button onClick={chooseStorage}>Change...</button>
          </section>

          <div className="utility-row">
            <button title="Settings" onClick={() => void openSettings()}><Settings size={18} /></button>
            <button title="Refresh library" onClick={() => void scan()}><RotateCw size={18} /></button>
            <button title="Choose storage folder" onClick={() => void chooseStorage()}><FolderPlus size={18} /></button>
          </div>
        </aside>

        <section className="center-stage">
          <div className="queue-panel">
            <div className="panel-head">
              <h2>Download Queue <span>{queue.length}</span></h2>
              <div>
                <button onClick={pauseAll}><Pause size={15} /> Cancel Active</button>
                <button onClick={() => setQueue((items) => items.filter((item) => !["Complete", "Failed", "Cancelled"].includes(item.status)))}><Trash2 size={15} /> Clear Finished</button>
              </div>
            </div>
            <div className="queue-list">
              {queue.length === 0 && (
                <div className="empty-state">
                  <Download size={34} />
                  <strong>No downloads yet</strong>
                  <span>Paste a real link above and the queue will fill from live metadata.</span>
                </div>
              )}
              {queue.map((item) => (
                <article className="queue-item" key={item.id}>
                  <div className="album-tile">
                    {item.thumbnail ? <img src={item.thumbnail} alt="" /> : item.status === "Reading link" ? <Loader2 className="spin" size={22} /> : <AudioLines size={22} />}
                  </div>
                  <div>
                    <strong>{item.title}</strong>
                  <span>{item.artist} - {item.includePlaylist ? "Playlist mode" : item.album} - {format.toUpperCase()} - {quality === "best" ? "best audio" : `${quality} kbps`}</span>
                    {item.error && <small>{item.error}</small>}
                  </div>
                  <div className="progress-zone">
                    <b>{["Failed", "Complete", "Cancelled"].includes(item.status) ? item.status : `${Math.round(item.progress)}%`}</b>
                    <span>{item.status}{item.speed ? ` at ${item.speed}` : ""}</span>
                    <div className="progress"><i style={{ width: `${item.progress}%` }} /></div>
                  </div>
                  <button className="icon-button" onClick={() => {
                    if (activeDownloads.some((download) => download.id === item.id)) {
                      void window.pickme.cancelDownload(item.id);
                      setQueue((items) => items.map((queueItem) => queueItem.id === item.id ? { ...queueItem, status: "Cancelled", error: "Cancelled by user." } : queueItem));
                    } else {
                      setQueue((items) => items.filter((queueItem) => queueItem.id !== item.id));
                    }
                  }}>{activeDownloads.some((download) => download.id === item.id) ? <CirclePause size={18} /> : <X size={18} />}</button>
                </article>
              ))}
            </div>
          </div>

          <div className="track-panel">
            <div className="tabs">
              {["All Tracks", "Completed", "Downloading", "Failed"].map((tab) => (
                <button className={tab === "All Tracks" ? "active" : ""} key={tab}>{tab}<span>{tab === "All Tracks" ? tracks.length : tab === "Completed" ? queue.filter((item) => item.status === "Complete").length : queue.filter((item) => item.status === tab).length}</span></button>
              ))}
              <label className="search">
                <Search size={16} />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search tracks" />
              </label>
              <SlidersHorizontal size={18} />
            </div>
            <div className="table">
              <div className="table-row table-head">
                <span>#</span><span>Title</span><span>Artist</span><span>Album</span><span>Duration</span><span>Size</span><span>Status</span><span>Folder</span><span />
              </div>
              {visibleTracks.length === 0 && (
                <div className="empty-state table-empty">
                  <Music2 size={34} />
                  <strong>No real tracks in this folder</strong>
                  <span>Download something or choose a storage folder that already contains audio files.</span>
                </div>
              )}
              {visibleTracks.map((track, index) => (
                <button
                  className={`table-row ${selectedId === track.id ? "selected" : ""}`}
                  key={track.id}
                  draggable
                  onDragStart={(event) => event.dataTransfer.setData("track-id", track.id)}
                  onClick={() => setSelectedId(track.id)}
                >
                  <span>{index + 1}</span>
                  <span className="song-title"><Heart size={15} fill={track.favorite ? "currentColor" : "none"} onClick={(event) => { event.stopPropagation(); toggleFavorite(track); }} />{track.name}</span>
                  <span>{track.artist}</span>
                  <span>{track.album}</span>
                  <span>{track.duration}</span>
                  <span>{formatBytes(track.size)}</span>
                  <span><em>{track.status}</em></span>
                  <span>{topFolder(track.folder)}</span>
                  <MoreHorizontal size={16} />
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside className="player">
          <div className="player-head"><Activity size={18} /> Now Playing <ChevronDown size={18} /></div>
          <div className="cover">
            {selectedTrack?.thumbnail && <img className="cover-art" src={mediaUrl(selectedTrack.thumbnail)} alt="" />}
            {!selectedTrack?.thumbnail && (
              <>
                <div className="cover-grid">
                  {Array.from({ length: 40 }).map((_, index) => <i key={index} style={{ height: `${18 + (index * 13) % 62}%` }} />)}
                </div>
                <div className="cover-mark"><Music2 size={72} /></div>
              </>
            )}
          </div>
          <div className="track-meta">
            <h1>{selectedTrack?.name || "No track selected"}</h1>
            <p>{selectedTrack?.artist || "Download or select a local song"}</p>
            <span>{selectedTrack ? `${selectedTrack.album} - ${formatBytes(selectedTrack.size)}` : "The player only uses real local audio files."}</span>
          </div>
          <audio
            ref={audioRef}
            src={mediaUrl(selectedTrack?.path)}
            onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
            onEnded={() => setPlaying(false)}
            onError={() => selectedTrack?.path && setToast("This file could not be played. Try another format or file.")}
            onLoadedMetadata={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
            onPause={() => setPlaying(false)}
            onPlay={() => setPlaying(true)}
            onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
          />
          <div className={`wave ${playing ? "is-playing" : ""}`}>
            {Array.from({ length: 54 }).map((_, index) => <i key={index} style={{ height: `${16 + (index * 11) % 74}%` }} />)}
          </div>
          <div className="seek-control">
            <span>{formatDuration(currentTime)}</span>
            <input
              aria-label="Seek"
              disabled={!selectedTrack?.path || duration <= 0}
              max={duration || 0}
              min="0"
              step="0.1"
              type="range"
              value={duration ? Math.min(currentTime, duration) : 0}
              onChange={(event) => seekTo(Number(event.target.value))}
              style={{ "--progress": `${duration ? (currentTime / duration) * 100 : 0}%` } as React.CSSProperties}
            />
            <span>{formatDuration(duration)}</span>
          </div>
          <div className="volume-control">
            <button onClick={() => setVolume((current) => current > 0 ? 0 : 0.55)} title={volume > 0 ? "Mute" : "Unmute"}>
              {volume === 0 ? <VolumeX size={18} /> : volume < 0.55 ? <Volume1 size={18} /> : <Volume2 size={18} />}
            </button>
            <input
              aria-label="Volume"
              max="1"
              min="0"
              step="0.01"
              type="range"
              value={volume}
              onChange={(event) => setVolume(Number(event.target.value))}
              style={{ "--volume": `${volume * 100}%` } as React.CSSProperties}
            />
            <span>{Math.round(volume * 100)}%</span>
          </div>
          <div className="transport">
            <button className="transport-icon" onClick={shuffleTrack} disabled={visibleTracks.length < 2}><Shuffle size={18} /></button>
            <button className="transport-icon" onClick={() => selectRelativeTrack(-1)} disabled={visibleTracks.length < 2}><SkipBack size={22} /></button>
            <button onClick={playSelected} disabled={!selectedTrack?.path}>{playing ? <Pause size={30} /> : <Play size={30} />}</button>
            <button className="transport-icon" onClick={() => selectRelativeTrack(1)} disabled={visibleTracks.length < 2}><SkipForward size={22} /></button>
            <button className="transport-icon" onClick={() => { if (audioRef.current) audioRef.current.currentTime = 0; }} disabled={!selectedTrack?.path}><RotateCw size={18} /></button>
          </div>
          <div className="smart-actions">
            <button onClick={() => toggleFavorite()}><Heart size={18} fill={selectedTrack?.favorite ? "currentColor" : "none"} /> {selectedTrack?.favorite ? "Unfavorite" : "Favorite"}</button>
            <button onClick={() => selectedTrack?.path && void window.pickme.showTrack(selectedTrack.path)}><Folder size={18} /> Locate</button>
            <button onClick={() => void cleanTags()}><ListFilter size={18} /> Clean Tags</button>
          </div>
          <div className="details">
            <div><span>Folder</span><strong>{selectedTrack ? topFolder(selectedTrack.folder) : "-"}</strong></div>
            <div><span>Added</span><strong>{selectedTrack?.modified ? new Date(selectedTrack.modified).toLocaleString() : "-"}</strong></div>
            <div><span>Path</span><strong>{selectedTrack?.path || "-"}</strong></div>
          </div>
        </aside>
      </main>

      {toast && <div className="toast"><AlertCircle size={16} /> {toast}</div>}

      {settingsOpen && (
        <div className="modal-backdrop" onClick={() => setSettingsOpen(false)}>
          <section className="settings-modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-head">
              <strong>Settings</strong>
              <button onClick={() => setSettingsOpen(false)}><X size={18} /></button>
            </div>
            <label>
              Storage folder
              <span>{storage || "Not selected"}</span>
              <button onClick={() => void chooseStorage()}>Change Folder</button>
            </label>
            <label>
              Default format
              <select value={format} onChange={(event) => setFormat(event.target.value as DownloadRequest["format"])}>
                <option value="mp3">MP3</option>
                <option value="m4a">M4A</option>
                <option value="opus">Opus</option>
              </select>
            </label>
            <label>
              Default quality
              <select value={quality} onChange={(event) => setQuality(event.target.value as DownloadRequest["quality"])}>
                <option value="320">320 kbps</option>
                <option value="256">256 kbps</option>
                <option value="192">192 kbps</option>
                <option value="best">Best</option>
              </select>
            </label>
            <div className="diagnostics">
              <strong>Downloader diagnostics</strong>
              <span>yt-dlp: {diagnostics?.ytdlpVersion || "Checking..."}</span>
              <span>FFmpeg: {diagnostics?.ffmpegVersion || "Checking..."}</span>
            </div>
          </section>
        </div>
      )}

      <footer className="statusbar">
        <span><Download size={15} /> {primaryDownload ? `${primaryDownload.title} - ${Math.round(primaryDownload.progress)}%` : "No active download"}</span>
        <span className="accent"><Activity size={15} /> Speed: {currentSpeed}</span>
        <span className="success"><Check size={15} /> Finished: {tracks.length} tracks</span>
      </footer>
    </div>
  );
}
