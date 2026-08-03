# YumeTune 🎧✧

A cozy, elegant, gender-neutral anime-styled desktop music player. Glassmorphism UI,
a companion character who reacts while your music plays, a real 10-band equalizer,
local MP3/WAV/FLAC playback, and an official YouTube search + embed panel.

---

## 1. Requirements

- [Node.js](https://nodejs.org) 18 or newer (comes with npm)
- Windows, macOS, or Linux

## 2. Run it in development

```bash
cd yumetune
npm install
npm start
```

This installs Electron + electron-builder and launches the app in a window.

## 3. Package it as a real app (.exe / .dmg / AppImage)

```bash
npm run dist:win     # Windows installer (.exe, via NSIS)
npm run dist:mac     # macOS .dmg
npm run dist:linux   # Linux AppImage
npm run dist         # build for your current OS
```

Output lands in `dist/`. Building a Windows `.exe` from macOS/Linux requires
[Wine](https://www.electron.build/multi-platform-build) — easiest is to just run
`npm run dist:win` directly on a Windows machine.

## 4. Adding music

Playlist tab → **Add songs** (pick individual files) or **Add folder** (recursively
scans for `.mp3`, `.wav`, `.flac`). Title/artist/album and embedded cover art are
read directly from file tags where present (ID3v2 for MP3, Vorbis comments for FLAC,
LIST/INFO for WAV); otherwise the filename is used as a fallback title.

Your library and settings are stored locally via Electron's `userData` folder
(nothing is uploaded anywhere) as `library.json` / `settings.json`.

## 5. Playback modes

- **Shuffle** (⤨ icon) — randomizes play order through your whole playlist, no repeats
  until the shuffled order is exhausted.
- **Play Once / Random One** (⏱ icon) — picks one random song, plays it once, then
  stops completely (no auto-advance). Toggling it off returns to normal sequential
  playback.
- Shuffle and Play Once are mutually exclusive — turning one on turns the other off.

## 6. Equalizer

A real 10-band graphic EQ built on the Web Audio API (peaking/shelf `BiquadFilterNode`s
in series), with six presets (Flat, Bass Boost, Vocal, Treble, Pop, Lo-fi) plus manual
per-band sliders (±12 dB). It applies to local playback only — the YouTube panel uses
Google's own embedded player, which YumeTune does not process audio from.

## 7. YouTube search

Settings tab → paste a **YouTube Data API v3** key (free tier from the
[Google Cloud Console](https://console.cloud.google.com/apis/library/youtube.googleapis.com) —
create a project, enable "YouTube Data API v3", create an API key under Credentials).
Search results show official thumbnails/titles/channels, and playback happens through
YouTube's own embedded `<iframe>` player. YumeTune never downloads, extracts, or
separates audio from YouTube videos — this keeps it compliant with YouTube's Terms of
Service and API policies.

## 8. Companion character

Settings tab → **Companion** lets you pick between the four included characters.
Each one idly drifts through a few frames while paused, and animates through its full
motion loop (with a gentle bob + breathing glow) while a song is playing. Frame
sequences are pre-processed WebP images with the green screen removed
(`assets/characters/<id>_final/`), so there's no video decoding at runtime — just
lightweight canvas drawing.

## 9. Theme

Settings tab → four accent palettes (Twilight / Sakura / Mint / Sunset) that
re-tint the glass UI without changing layout.

## 10. Project structure

```
yumetune/
├── main.js              # Electron main process: window, IPC, custom yumefile:// protocol
├── preload.js            # contextBridge: safe API surface exposed to the renderer
├── metadata.js            # dependency-free ID3v2 / FLAC / WAV tag + cover art reader
├── index.html
├── css/style.css          # glassmorphism design system
├── js/
│   ├── app.js              # wires everything together, settings, theming
│   ├── player.js           # playback queue, shuffle/play-once, Web Audio EQ graph
│   ├── library.js           # song list, metadata loading, persistence
│   ├── character.js          # canvas sprite animation for the companion
│   └── youtube.js             # YouTube Data API search + iframe embed
└── assets/
    ├── icons/                  # app icons (.png, .ico)
    └── characters/<id>_final/    # per-character WebP frame sequences + manifest.json
```

## 11. Known limitations / notes

- **FLAC/WAV album art**: FLAC embedded pictures are supported; WAV has no widely-used
  cover-art tag standard, so WAV files fall back to the placeholder note icon.
- **macOS icon**: `assets/icons/icon.png` is used directly; for a pixel-perfect macOS
  icon, generate a proper multi-resolution `.icns` (e.g. with `iconutil` on macOS or
  the `electron-icon-builder` package) and point `build.mac.icon` in `package.json` at it.
- **YouTube playback** requires an internet connection and a valid API key for search;
  the embedded player itself follows YouTube's standard playback rules (ads, region
  restrictions, etc. are controlled by YouTube, not YumeTune).
- The app window is frameless with a custom titlebar (drag the top bar to move it,
  use the ⚊ / ▢ / ✕ buttons top-right to minimize/maximize/close).
