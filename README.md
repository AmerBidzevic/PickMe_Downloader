# PickMe Downloader

PickMe Downloader is my desktop music downloader and library organizer for Windows. I built it to keep the full workflow in one place: paste a YouTube or YouTube Music link, pick where the audio should live, organize tracks into folders, move files around, and play local music without leaving the app.

## What It Does

- Downloads audio from user-provided links through a bundled `yt-dlp` executable
- Lets me choose and remember a storage folder
- Scans my local music folder and builds a clean library view
- Creates folders directly inside the app
- Moves tracks between folders with drag and drop
- Shows a download queue with progress, format, and quality controls
- Keeps playlist downloads opt-in, so normal links only download the current song/video unless playlist mode is enabled
- Includes a simple local music player with track details and file-location actions
- Supports playback volume, mute, animated playback bars, and seeking through the current song
- Packages as a Windows `.exe` installer with a custom app icon

## Requirements

- Windows 10 or newer
- Node.js 20 or newer for development
- FFmpeg installed and available on `PATH` for reliable audio conversion and metadata embedding

I only use this with content I have the right to download or archive.

## Development

```powershell
npm install
npm run dev
```

## Build

```powershell
npm run build
```

## Package The Installer

```powershell
npm run package
```

The Windows installer is created in:

```text
release\PickMe Downloader Setup 1.0.0.exe
```

The unpacked app is also available at:

```text
release\win-unpacked\PickMe Downloader.exe
```

## Notes

The app ships with `yt-dlp`, so I do not need to install it separately. FFmpeg still needs to be available on `PATH` because it handles conversion, metadata, and embedded thumbnails. If a download fails during conversion, I check that FFmpeg works from PowerShell first.
