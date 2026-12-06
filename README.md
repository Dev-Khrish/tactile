# TACTILE

**TACTILE** is an open-source wireless PC control surface, customizable Stream Deck, and multi-widget dashboard. Run it on any phone, tablet, browser, or spare Windows monitor to control your PC in real time.

---

## Key Features

- **Real-Time Multi-Device Sync**: Layouts, widgets, timers, calendar events, to-dos, and deck actions sync live across all connected devices via Server-Sent Events (`/api/state/stream`).
- **Windows Desktop Launcher & Spare-Monitor Kiosk (`Tactile.exe`)**:
  - One-click **Start / Stop Server**, system tray icon, and **Start with Windows**.
  - **Spare-Monitor Kiosk Mode**: Pick any connected monitor and launch TACTILE in borderless fullscreen tablet mode.
- **Android Kiosk App**: Full-screen launcher APK served at `/install`, with USB (`adb reverse`) and Wi-Fi host support.
- **Customizable 6×3 Deck + PicoDeckStudio Sync**:
  - Drag-and-drop keys and image tiles, custom icons/colors/actions, multiple pages & profiles.
  - Live 4×3 **PicoDeckStudio** integration with `1×` / `2×` / `Hold` animations and audio cues.
- **Live Stream & Windows System Control**:
  - **OBS Studio**: Scene switching, live source visibility toggles, drag-and-drop source reordering, stream/record/replay controls.
  - **Twitch Chat**: Live IRC chat with channel emotes, moderation/auth via device login, and quick message sending.
  - **Clips & Soundboard**: Instant replay buffer / ShadowPlay capture, video preview, and one-tap WAV soundboard playback.
  - **Audio Mixer & Spotify**: Master & per-app Windows volume/mute sliders, live track art, playback controls, and synced lyrics.
  - **Clipboard & End Task**: Syncs Windows clipboard history, pastes directly into your active PC window, and manages running apps/processes.

---

## Quick Start

### Prerequisites
- **Node.js** (v18+ / v20+ recommended)
- **pnpm** (`npm` also works)
- **Windows 10/11** (for Windows Audio Mixer, Media Bridge, Clipboard, End Task, and `Tactile.exe`)

### 1. Install, Build & Run
```bash
git clone <your-repo-url>
cd Deck
pnpm install
pnpm build
pnpm serve
```
Open `http://localhost:3000` on your PC, or `http://<your-PC-IP>:3000` on any phone or tablet on the same network.

### 2. Build the Windows Launcher (`Tactile.exe`)
On Windows (uses the built-in .NET Framework `csc.exe`, zero extra installs):
```bash
pnpm build:launcher
```
Double-click **`Tactile.exe`** to manage the server, copy your LAN URL, or launch TACTILE fullscreen on any spare monitor.

---

## Documentation

- **[Getting Started Guide](docs/GETTING_STARTED.md)** — Setup, building from source, `Tactile.exe`, and LAN access.
- **[Widgets & Controls Guide](docs/WIDGETS_GUIDE.md)** — How to use Control Centre, Deck, OBS, Twitch, Clips, Mixer, Spotify, and all widgets.
- **[Android Kiosk Setup](docs/ANDROID_KIOSK.md)** — Installing the APK, USB `adb reverse`, Wi-Fi URL setup, and exiting Kiosk mode.
- **[HTTP & SSE API Reference](docs/API_REFERENCE.md)** — Complete endpoint reference for the Node.js backend (`server/index.mjs`).
- **[Troubleshooting & Help](docs/TROUBLESHOOTING.md)** — Solutions for firewall, OBS WebSocket, Twitch login, audio mixer, and clip capture issues.

---

## Project Structure

```text
├── app/                              # Next.js App Router pages (/, /install, manifest)
├── components/tactile/               # Core UI, store (SSE sync), Control Centre, Registry
│   └── widgets/
│       ├── home.tsx                  # Ambient Home screen & quick shortcuts
│       ├── deck/                     # Customizable 6x3 Deck & PicoDeckStudio mirror
│       ├── media/                    # Spotify, Windows Mixer
│       ├── stream/                   # OBS, Twitch Chat, Clips, Soundboard, Twitch Auth
│       ├── productivity/             # To-Do, Agents (Antigravity / Claude Code / Codex)
│       ├── time/                     # Clock, Calendar, Countdown
│       ├── info/                     # Crypto, Decision
│       └── catalog/                  # News, End Task, Clipboard, Focus, Air Quality
├── lib/                              # Shared utilities (cn, API host resolution)
├── server/
│   ├── index.mjs                     # Zero-dependency Node HTTP + SSE server
│   ├── lib/                          # store, windows, obs, twitch, clips, soundboard, feeds
│   ├── bridges/                      # PowerShell audio, media & Windows worker bridges
│   └── bin/                          # WASAPI loopback helper
├── launcher/TactileApp.cs            # Windows Tray & Spare-Monitor Kiosk launcher
├── android-kiosk/                    # Android WebView Kiosk project
└── docs/                             # User guides, API reference & troubleshooting
```

---

## License

[MIT](LICENSE)
