# Getting Started with TACTILE

This guide walks you through setting up TACTILE from source, running the server, and launching TACTILE on a Windows PC, spare monitor, or mobile device.

---

## 1. Requirements

- **Node.js** v18 or newer (v20 LTS recommended)
- **pnpm** (`corepack enable` or `npm install -g pnpm`)
- **Windows 10 / 11** for native Windows integrations (Audio Mixer, Media/Spotify Bridge, Clipboard, End Task, Hotkeys, and `Tactile.exe`).

---

## 2. Install & Build

```bash
pnpm install
pnpm build
```

`pnpm build` generates the static production frontend in `out/`, which `server/index.mjs` serves alongside all `/api/*` endpoints.

To start the server:

```bash
pnpm serve
```

By default, the server listens on **`http://0.0.0.0:3000`**.
You can override the port with the `PORT` environment variable:

```powershell
$env:PORT = "3005"
pnpm serve
```

For frontend development with hot reload:

```bash
pnpm dev
```

---

## 3. Windows Desktop Launcher (`Tactile.exe`)

TACTILE includes a lightweight C# WinForms launcher (`launcher/TactileApp.cs`) compiled with the built-in .NET Framework compiler (`csc.exe`)—no Visual Studio required.

Build it once:

```bash
pnpm build:launcher
```

This creates **`Tactile.exe`** in the project root. Double-clicking it gives you:
- **Start / Stop Server** button with live status
- **Tray Icon** so it stays out of your way
- **Start with Windows** toggle
- **LAN URL** display for quick phone/tablet connection
- **Spare-Monitor Kiosk Mode**: select any connected display and launch TACTILE in borderless fullscreen mode.

---

## 4. Connecting Other Devices on Your Network

1. Make sure your PC and phone/tablet are on the **same Wi-Fi / LAN**.
2. Find your PC's local IPv4 address (`ipconfig` on Windows).
3. Open `http://<your-PC-IP>:3000` in your tablet or phone browser (or add it to your Home Screen as a PWA).
4. If Windows Defender Firewall prompts on first launch, allow Node.js on **Private networks**.

> **Tip:** All connected devices share live state in real time via Server-Sent Events (`/api/state/stream`). Changes to layouts, pages, to-dos, countdowns, and deck tiles appear everywhere immediately.
