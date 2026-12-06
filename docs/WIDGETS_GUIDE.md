# Widgets & Controls Guide

TACTILE is organized around customizable **Pages**, **Layouts**, a swipe-down **Control Centre**, and modular **Widgets**.

---

## Navigation & Control Centre

- **Swipe down from the top** (or click **Open control centre** on the Home screen) to open the **Control Centre**:
  - Switch between saved **Pages** (`Main`, `Productivity`, `Focus & Info`, or custom pages).
  - Pick a **Layout** (`full`, `left-stack`, `quad`, etc.) and drag dividers to resize columns.
  - Assign any widget to any layout slot.
  - Adjust **Master Volume**, **Wallpaper** (`aurora` / `earth`), **Location**, **Timezone**, and **12h / 24h** clock format.
- **Top Bar Notification Pill**: Live alerts (OBS scene switches, clip saves, status updates) expand smoothly into a notification pill and collapse back when dismissed or expired.

---

## Stream & Control Widgets

### OBS Studio (`obs`)
- Connects to **OBS WebSocket v5** (auto-detects local OBS WebSocket config on Windows when available, or configure port/password in settings).
- **Switch Scenes**: Tap any scene card to switch immediately.
- **Live Sources**: Long-press/open the **Scene Sources** panel to toggle visibility (`eye` icon) or **drag and drop any source row** to reorder sources in OBS. Press `Esc` to close the sources panel.
- **Stream / Record / Replay**: Dedicated live status toggles and audio meter.

### Twitch Chat (`chat`)
- Connects to any Twitch channel's live chat and renders channel emotes.
- **Twitch Auth**: Sign in using Twitch Device Login (`twitch-auth`) to send messages directly from TACTILE.

### Clips (`clips`)
- **Replay Buffer / ShadowPlay**: Start/stop the replay buffer or trigger instant clip saves.
- **Preview & Actions**: Watch saved clips in-place, rename, copy clip file to Windows clipboard, open containing folder, or delete.

### Soundboard (`soundboard`)
- One-tap playback for `.wav` sound effects in `server/data/sfx/` with a Stop button.

### Stream Deck (`deck` / `PicoDeckStudio`)
- Customizable **6×3** grid of keys and tiles with drag-and-drop editing, custom icons, colors, and Windows actions (launch app/game, open URL, send hotkey, run script, power actions, audio output switching).
- Supports **PicoDeckStudio** live 4×3 hardware/software sync with `1×`, `2×`, and `Hold` visual cues.

---

## Media & System Widgets

- **Audio Mixer (`mixer`)**: Live Windows master volume and per-app session volume/mute controls with peak meters.
- **Spotify (`spotify`)**: Live Windows media session integration with album art, play/pause/next/prev, shuffle/repeat, seek bar, and synced lyrics.
- **Video (`video`)**: Quick media/video launcher and playback surface.
- **End Task (`endtask`)**: Lists running Windows apps (with an **Advanced** toggle for background processes) and lets you terminate hung tasks remotely.
- **Clipboard (`clipboard`)**: View Windows clipboard history and paste text directly into the currently focused PC window.

---

## Productivity, Time & Info Widgets

- **To-Do (`todo`)**: Live-synced task manager across `Today`, `Upcoming`, `Anytime`, and custom lists.
- **Calendar (`calendar`)**: Interactive monthly calendar with custom events and auto-cached regional public holidays.
- **Countdown (`countdown`)**: Synced duration timer (presets + custom minutes) and target date/time countdown with optional chime.
- **Clock (`clock`)**: Large-format regional clock respecting 12h/24h and timezone settings.
- **Crypto (`crypto`)**: Live prices & 24h changes with coin search and currency selection.
- **News (`hackernews`)**: Live tech/news feed with an embedded reader view.
- **Decision (`decision`)**: Animated picker for custom options, coin flips, dice rolls, and yes/no prompts.
- **Focus (`focus`)**, **Claude (`claude`)**, **Agents (`agents`)**, **Air Quality (`airquality`)**, **Cards (`cards`)**, **Colours (`colours`)**, **Dev Toolbox (`devtools`)**, **Free & Deals (`deals`)**, **Aim (`aim`)**, **Friends (`friends`)**.
