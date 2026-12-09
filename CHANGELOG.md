# Changelog

All notable changes to **TACTILE** are documented in this file.

This project follows [Semantic Versioning](https://semver.org/):
- **MAJOR (`X.0.0`)**: Breaking architecture changes or full platform overhauls.
- **MINOR (`1.X.0`)**: New widgets, major widget rebuilds, or significant new capabilities.
- **PATCH (`1.1.X`)**: Bug fixes, small UI/UX tweaks, and performance improvements.

---

## [1.14.4] — 2026-12-09
### Fixed (Smooth 60fps Clip Recording)
- **Zero-Copy CUDA / Direct-BGRA GPU Pipeline (`server/lib/clips.mjs`)**: Removed CPU `scale` and CPU `format=yuv420p` bottlenecks from hardware-encoded `ddagrab` capture (`ddagrab_cuda` zero-copy on NVENC or direct `bgra` hardware conversion on AMF/QSV/NVENC).
- **60fps Constant Frame Rate & Segment Alignment**: Upgraded hardware capture to `60fps` with `dup_frames=1`, `-fps_mode cfr -r 60`, aligned 3s IDR keyframes (`-g 180 -force_key_frames expr:gte(t,n_forced*3)`), `12M` VBR bitrate, `-fflags +genpts` + `-avoid_negative_ts make_zero` concat, and bypassed redundant CPU preview re-encoding for `clip_*.mp4` files.

## [1.14.3] — 2026-12-09
### Fixed
- **FFmpeg 9+ Audio Input Flags & Startup Verification (`server/lib/clips.mjs`)**: Removed `-thread_queue_size` from `tcp://` and `dshow` audio inputs (which caused FFmpeg 9+ to exit with `cannot be applied to input url`), and made `startClipBuffer()` verify the recorder remains alive before reporting `buffering: true`.

## [1.14.2] — 2026-12-09
### Fixed
- **FFmpeg 9.1 Input Flag Compatibility (`server/lib/clips.mjs`)**: Removed unsupported `-thread_queue_size` from desktop capture inputs (`gdigrab` / `ddagrab`) so background replay starts cleanly on FFmpeg 9+.

## [1.14.1] — 2026-12-09
### Fixed
- **Top Bar Buffer Toggle Endpoint (`top-bar.tsx`)**: Fixed `toggleClipBuffer` to post `{ action: 'start' | 'stop' }` to `POST /api/clips/buffer` matching `server/index.mjs`.

## [1.14.0] — 2026-12-09
### Added & Improved (Lightweight Cross-GPU Clipping)
- **Hardware-Accelerated Rolling Buffer (`server/lib/clips.mjs`)**: Added `probeVideoProfile` to auto-detect NVIDIA (`h264_nvenc`), AMD (`h264_amf`), and Intel (`h264_qsv`) hardware encoders plus `ddagrab` Desktop Duplication capture (with `gdigrab`/`libx264` fallback) and 1080p fast-bilinear scaling cap for low-bloat 90s background recording.
- **Global Background Rec & Clip Anywhere (`top-bar.tsx`)**: Added a `Start Rec` / `Rec` toggle pill right beside `Clip` in `WidgetsTopBar` (always available on desktop, tablet, and phone `compact` mode via `getApiCandidates()`).

## [1.13.7] — 2026-12-08
### Fixed (Antigravity Child Branches)
- **Unified Child-Node Rule (`server/lib/agents.mjs`, `agents.tsx`)**: Updated `buildRuleBlock` and `buildConnectPrompt` so `antigravity` receives the same shell-ready POST template and mandatory `action: "log"` child-branch requirement on every read/edit/command/test as `claude` and `codex`.

## [1.13.6] — 2026-12-08
### Improved (Git Pulse UI)
- **Panel-Worthy Visual Polish (`git-pulse.tsx`)**: Added adaptive atmospheric hero glow (sync/dirty/ahead/behind/error states), clickable repository dropdown title (`Deck ▾`), segmented Fetch/Pull/Push pill control strip, vertical commit history timeline with conventional-commit color nodes & HEAD glow, and directory/filename contrast in Working Tree.

## [1.13.5] — 2026-12-08
### Added & Fixed
- **Git Pulse Inline Commit & Push (`server/lib/git.mjs`, `git-pulse.tsx`)**: Added `commit` and `commit_push` actions with an inline commit-message bar whenever `dirtyCount > 0`, and guarded `push` when `dirtyCount > 0 && ahead === 0` (`"Uncommitted changes — commit first"`) so uncommitted edits are never mistaken for pushed commits.
- **Verified E2E**: Verified `fetch`, `pull`, `push`, `commit`, and `commit_push` end-to-end against a real local bare remote + dual clones.

## [1.13.4] — 2026-12-08
### Fixed & Improved
- **Git Pulse Push/Pull/Fetch Reliability (`server/lib/git.mjs`, `git-pulse.tsx`)**: Added `GIT_TERMINAL_PROMPT=0` and `GCM_INTERACTIVE=never` to `runGit` so git commands never hang waiting for interactive prompts, added automatic `git push -u origin HEAD` fallback when a branch has no upstream, extracted crisp error messages, prevented banner timer collisions, and removed banner text truncation.
- **Agents & Waypoints Small-Device Readability (`agents.tsx`, `waypoints-card.tsx`)**: Scaled up Waypoints Shadow DOM typography (`15px` base, `22px` step nodes, larger kind/code/detail badges, `38px` touch buttons) and `AgentsWidget` header/tab pills (`40px` height, `13px–18px` labels).

## [1.13.3] — 2026-12-08
### Fixed & Improved (Agents App)
- **Persistent Agent State & Auto-Init (`server/lib/agents.mjs`)**: Persisted `agentsStore` to `server/data/agents.json` so active/recent runs survive server restarts, added `ensureActiveRun` so `step`/`log`/`progress`/`confirm`/`ask` events never get silently dropped if `begin` was skipped, and dynamically extended `steps` when jumping indices.
- **Reliable SSE Reconnect, Tab Recovery & Demo Cancellation (`agents.tsx`)**: Added auto-reconnecting `EventSource` with backoff + `visibilitychange`/`focus` resync, `Live`/`Syncing` indicator + manual Refresh button, persistent selected tab with auto-switch to active running agents on mount, live status badges (`%`, `Ask`, `Done`, `Err`) on agent tabs, and tracked `demoTimersRef` cleanup so closing/stopping/starting real runs never collides with demo timers.
- **No Skipped Child Logs (`waypoints-card.tsx`)**: Flushed pending logs from the previous step before advancing to `currentStep`.

## [1.13.2] — 2026-12-08
### Performance (Agents / Waypoints Tablet Fix)
- **Removed Mask/Drop-Shadow/Blend Shader Bottlenecks (`waypoints-card.tsx`)**:
  - Replaced `conic-gradient` + `mask: radial-gradient` on the active orbiting step ring (`wp-orbit`) with a pure GPU border-arc rotation.
  - Replaced infinite `box-shadow` spread animation on active child nodes (`wp-child-pulse`) with a GPU `transform: scale` + `opacity` pseudo-element ring.
  - Removed SVG `filter: drop-shadow` on `.trail-head`, `mix-blend-mode: screen` readbacks on `.wp-sweep`/`.wp-flash`, and `filter: blur(4px)` on `.wp-sweep` rays.

## [1.13.1] — 2026-12-08
### Performance
- **Compositor-Only Pill & Pico Glows (`globals.css`)**: Replaced Dynamic Island `max-width`/`padding` layout animations (`tc-pill-stretch`/`tc-pill-shrink`) with `scaleX` + `opacity`, removed per-frame `box-shadow` repaints from `tc-pico-single`/`tc-pico-double`/`tc-pico-hold-pulse`, and promoted `tc-shimmer-bar::after`, `tc-flow-up`, `tc-flow-down`, `tc-page-next`, and `tc-page-prev` with `will-change`.
- **Waypoints SVG & Height Reflow Elimination (`waypoints-card.tsx`)**: Removed `article` CSS `height` WAAPI animation, throttled `#motionFrame` SVG `#trail()` updates to ~30fps, and added `will-change: transform` on the orbiting step ring.
- **Off-Screen Page Freeze (`device.tsx`)**: Paused animations (`tc-page-paused`) and skipped off-screen layout/paint (`contentVisibility: hidden`) on non-adjacent pages/slides, and replaced `transition-all` on root/slot/ring elements (`device.tsx`, `todo.tsx`).

## [1.13.0] — 2026-12-08
### Performance (Hybrid Pre-Rendered Engine)
- **Pre-Rendered Hardware-Decoded Ambient Loops (`public/assets/aurora-loop.mp4`, `earth-loop.mp4`)**: Pre-rendered 720p30 H.264 Ken Burns loops on PC via `ffmpeg` and wired `<video>` playback in `HomeWidget` and `DisplayModeBackdrop` (`device.tsx`, with `.mp4` MIME support in `server/index.mjs`) so ambient motion runs on the device's hardware video decoder instead of CSS transforms over PNGs.
- **Pre-Baked Glass Textures & Adaptive Hybrid Lite Mode (`tc-hybrid-lite`)**: Generated `aurora-glass.webp` and `earth-glass.webp` and automatically disabled heavy real-time `backdrop-filter: blur(...)` shader passes on coarse-pointer / Android Kiosk / low-CPU/RAM devices (`<= 4` cores or `<= 4 GB` RAM) while keeping live DOM crisp on top.
- **Compositor & Layout Fixes**: Replaced `filter: blur(3px)` widget entrance animation (`globals.css`) with GPU `translate3d` + `opacity`, added `contain: layout paint style` on `<Widget>` (`ui.tsx`), and replaced per-frame `getBoundingClientRect()` calls in `WaypointsCard.#renderProgress` with `offsetLeft`/`offsetWidth`.

## [1.12.0] — 2026-12-08
### Fixed & Improved
- **Per-Agent Bridge Isolation (`server/lib/agents.mjs`)**: Expanded `normalizeAgentId` for Claude Code (`claude_code`, `claude-code`, `claudecode`) and Codex (`codex-cli`, `openai-codex`) aliases so CLI agents never fall back to `antigravity`, and isolated `stop` status updates cleanly per agent.
- **Claude Code & Codex Standing Prompts (`agents.mjs`, `agents.tsx`)**: Upgraded installed rules (`~/.gemini/GEMINI.md`, `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`) and `buildConnectPrompt` with shell-ready PowerShell/`curl` snippets, explicit `agent` ID locking, and rich child-node logging schemas.
- **Detailed Animated Child Nodes (`waypoints-card.tsx`)**: Unhid child node markers, added pulsing ring animations (`wp-child-pulse`) and slide-in entrances (`wp-child-in`), auto-inferred/explicit `kind` badges (`READ`, `EDIT`, `CMD`, `TEST`, `STEP`), relative `+Ns` timestamps, and optional `detail` subtitles.

## [1.11.4] — 2026-12-08
### Fixed
- **Git Pulse Pull & Error Feedback (`gitpulse`)**: Removed `dirtyCount > 0` from disabling the **Pull** button so Fetch, Pull, and Push are all clickable whenever a valid repository is loaded, and surfaced HTTP/network failures cleanly in the status banner.
- **Container-Responsive Layout**: Used `@container` (`@[560px]:`) breakpoints, larger `13px–16px` typography, and `40px` (`h-10`) touch targets for clearer layout across narrow and wide slots.

## [1.11.3] — 2026-12-08
### Added
- **Git Pulse Push Action (`git push`)**: Added `push` support in `runGitPulseAction` (`server/lib/git.mjs`) and a **Push** button in `GitPulseWidget` (highlighted in emerald when the current branch is ahead of remote).

## [1.11.2] — 2026-12-08
### Changed
- **Git Pulse Mobile-First Redesign (`gitpulse`)**: Replaced cramped micro-text layout with a readable `12px–15px` hierarchy, `36px` (`h-9`) touch targets, a prominent highlighted **Fetch** button alongside **Pull** in a dedicated sync bar, and a segmented **Commits / Changes** tab switcher on smaller screens (preserving the two-column view on `md:`+ screens).

## [1.11.1] — 2026-12-08
### Changed
- **Global Location Auto-Detection (`auto`)**: Replaced hardcoded `'New Delhi'` default with `'auto'` across `store.tsx`, `WeatherWidget`, `AirQualityWidget`, `CalendarWidget`, `Home`, and `server/lib/feeds.mjs` (`resolvePlaceQuery` using IP geolocation + `Intl` timezone fallback) with a one-tap `Auto` reset in Weather.
- **Git Pulse Repo Auto-Discovery (`GET /api/git/repos`)**: Added cross-OS local repository discovery (`server/lib/git.mjs`) and one-click repo selector pills inside `GitPulseWidget` so users running TACTILE from any install directory can pick any local repository.
- **Universal Scratchpad Defaults**: Replaced streamer-specific starter note text with a general welcome note and enabled sticky-note color dots on all screen sizes.

## [1.11.0] — 2026-12-08
### Added
- **Git & Repo Pulse Widget (`gitpulse`)**: Live repository branch, latest tag, ahead/behind counts, staged/modified/untracked file badges, recent commit feed, inline repo path switcher, and quick Fetch / Pull / Refresh controls backed by `GET /api/git` and `POST /api/git/action` (`server/lib/git.mjs`).
- **Quick Scratchpad Widget (`scratchpad`)**: Color-coded multi-tab sticky notes with instant live cross-device sync via profile state (`scratchpadNotes`, `scratchpadActiveId`), copy-to-clipboard, word/character counter, and note creation/deletion.

## [1.10.0] — 2026-12-08
### Added
- **Weather & Forecast Widget (`weather`)**: Dedicated weather and forecast widget with live temperature, feels-like, humidity, wind speed, inline city editor, next-12h hourly forecast strip, and 7-day min/max temperature range bars.
- **Extended Weather Feed (`server/lib/feeds.mjs`)**: Extended `getWeatherState` Open-Meteo query with `apparent_temperature`, `relative_humidity_2m`, `wind_speed_10m`, 12-hour `hourly`, and 7-day `daily` forecast arrays.

## [1.9.4] — 2026-12-08

### Removed
- **Servers Widget (`ports`)** ([registry.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/registry.tsx), [store.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/store.tsx), [server/index.mjs](file:///C:/Users/Khrish/Downloads/Deck/server/index.mjs)):
  - Removed the `Servers` (`ports`) widget and `/api/ports` routes per user request.

---

## [1.9.3] — 2026-12-08

### Fixed
- **Show Only Visible Open Apps in Memory List** ([system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx)):
  - Filtered `/api/processes` to entries with an active window `title`, excluding background services (`CrossDeviceService`, `PhoneExperienceHost`, etc.).

---

## [1.9.2] — 2026-12-08

### Fixed
- **Show Full Running App List in Memory** ([system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx)):
  - Removed the 4-item cap on the Memory process list (now shows up to 25 open apps in the scrollable list).

---

## [1.9.1] — 2026-12-08

### Fixed
- **Move App RAM List into Memory Card** ([system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx)):
  - Moved the top running apps memory usage list (`MB`/`GB`) out of the **CPU** section and into the **Memory** section where it belongs.

---

## [1.9.0] — 2026-12-08

### Added
- **Local Servers & Ports Widget** (`ports`, [ports.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/ports.tsx), [windows.mjs](file:///C:/Users/Khrish/Downloads/Deck/server/lib/windows.mjs), [server/index.mjs](file:///C:/Users/Khrish/Downloads/Deck/server/index.mjs)):
  - Added `GET /api/ports` and `POST /api/ports/kill` to list active listening TCP ports mapped to Windows process names & PIDs.
  - Built **Servers** widget with **Dev | All** filter, search, 1-tap **Open** in host browser (`/api/open-url`), **Copy URL**, and safe **Kill** (protecting critical system PIDs and TACTILE itself).

---

## [1.8.3] — 2026-12-08

### Improved
- **60fps Continuous Canvas Waveforms & Radial Gauges** ([system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx)):
  - Replaced muddy tinted card backgrounds with sleek uniform dark glass cards (`bg-white/[0.03]`) paired with crisp cyan, emerald, violet, teal, and orange accents.
  - Added continuous 60fps interpolated Canvas waveforms (`LiveWaveCanvas`) with pulsing live head dots and animated SVG `RadialGauge` rings on CPU, Memory, and GPU.

---

## [1.8.2] — 2026-12-08

### Added & Improved
- **Colorful & Kinetic `eul` System Monitor** ([system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx), [globals.css](file:///C:/Users/Khrish/Downloads/Deck/app/globals.css)):
  - Added color-coded ambient section themes (`Cyan/Blue` CPU, `Emerald` Memory, `Violet/Sky` Network, `Teal/Amber/Coral` Disks, `Amber/Orange` GPU) with dynamic load-based threshold colors and temperature badges.
  - Added smooth `requestAnimationFrame` number interpolation (`useAnimatedValue`), glowing gradient sparklines with pulsing live cursor dots, shimmering progress bars (`tc-shimmer-bar`), animated network flow arrows (`tc-flow-up` / `tc-flow-down`), and process memory heat bars.

---

## [1.8.1] — 2026-12-08

### Improved
- **Dynamic Full-Height `eul` Card Scaling** ([system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx)):
  - Added `flex-1` proportional stretching across all 5 `eul` sections (`CPU`, `Memory`, `Network`, `Disk`, `GPU`) and container-responsive `clamp(..., cqw, ...)` typography/sparklines so the boxes fill the entire widget cleanly at every size.

---

## [1.8.0] — 2026-12-08

### Added & Changed
- **`gao-sun/eul`-Style System Monitor** ([system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx), [windows.mjs](file:///C:/Users/Khrish/Downloads/Deck/server/lib/windows.mjs)):
  - Replicated the clean `eul` minimalist status monitor UI with translucent section cards:
    - **CPU**: load `%`, crisp white filled silhouette graph, `System` / `User` / `Idle` / `Threads` breakdown, and top running processes.
    - **Memory**: pill progress bar + `Usage` / `Free` / `Total` / `Used %` readouts.
    - **Network**: live `↑ Out` and `↓ In` speeds (`KB/s` / `MB/s`).
    - **Disk**: mounted drives with `U` (used) and `F` (free) GB readouts and thin progress bars.
    - **GPU**: white silhouette graph, temperature `°C`, VRAM, and model name.

---

## [1.7.2] — 2026-12-07

### Fixed
- **OBS Go Live & Record State Lock** ([obs.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/stream/obs.tsx), [obs.mjs](file:///C:/Users/Khrish/Downloads/Deck/server/lib/obs.mjs)):
  - Added explicit `Starting…` / `Stopping…` in-flight lock + 5-second SSE overwrite protection and double-tap prevention so OBS's encoder flush delay never flips the button back to `Live` or accidentally restarts streaming/recording.
  - Scheduled follow-up OBS state refreshes (`1.1s` and `2.6s`) after stream/record actions.
- **Control Centre Quick Toggles** ([control-centre.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/control-centre.tsx)):
  - Removed the `Go live` and `Record` buttons from Control Centre.

---

## [1.7.1] — 2026-12-07

### Fixed & Improved
- **Real Backend Wiring in Control Centre** ([control-centre.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/control-centre.tsx)):
  - Replaced hardcoded placeholder toggles (`Wi-Fi Home 5G`, `Bluetooth WH-1000XM5`, `Game mode`) with real Windows/OBS controls: **Switch Audio Output** (`/api/audio-outputs/switch`), **Mute PC** (`/api/mixer/set`), **Go Live / Record** (`/api/obs`), **Ambient Display**, and **Lock / Sleep PC** (`/api/power`).
  - Wired the Settings master volume slider directly to `/api/mixer/set`.
- **Fast `/api/news` Caching & Timeout** ([server/lib/feeds.mjs](file:///C:/Users/Khrish/Downloads/Deck/server/lib/feeds.mjs)):
  - Added 2.5s per-feed timeout and 120s stale-while-revalidate caching so `/api/news` responds promptly instead of timing out on slow feeds.

---

## [1.7.0] — 2026-12-07

### Changed & Improved
- **Native 4-Card System Monitor (`CPU`, `RAM`, `GPU`, `Disks`)** ([system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx)):
  - Replaced the external `storage-components.html` canvas inside System Monitor with clean native TACTILE **Disks** progress bars matching the **CPU**, **RAM**, and **GPU** cards, adapting automatically between 1-col, 2×2, and 4-col layouts via `@container` queries.
- **Global Tactile Widget & Button Micro-Animations** ([ui.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/ui.tsx), [globals.css](file:///C:/Users/Khrish/Downloads/Deck/app/globals.css)):
  - Added smooth `tc-widget-enter` entrance and subtle border-hover glow on all widgets, plus tactile spring press (`scale(0.965)`) transitions across buttons and interactive controls.

---

## [1.6.9] — 2026-12-07

### Changed
- **Balanced 4-Block System Monitor Layout** ([system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx)):
  - Redesigned **System Monitor** into a clean 2×2 grid of 4 equal blocks: **CPU**, **RAM**, **GPU** (with live sparklines and telemetry), and **Storage** (with **Tiles**, **Columns**, and **Ring** seamlessly integrated into Block 4).

---

## [1.6.8] — 2026-12-07

### Fixed
- **Visual Verification Polish** ([storage.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/storage.tsx), [storage-engines.ts](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/storage-engines.ts)):
  - Increased Ring viewport frame height (`325px` -> `365px`) so the Ring footer row and **Clear caches** button are completely unclipped.
  - Top-anchored (`items-start`, `origin: top center`) the Storage canvas directly below the drive bar to eliminate vertical dead space.
  - Fixed anchor-based script slicing for `StorageTiles` / `StorageColumns` so there are zero JS syntax errors and zero nested outer cards.

---

## [1.6.7] — 2026-12-07

### Fixed
- **Auto-Fit Storage Scaling** ([storage.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/storage.tsx)):
  - Locked **Tiles**, **Columns**, and **Ring** to a fixed `620px` design width and applied `ResizeObserver` uniform proportional scaling (`Math.min(bw / 620, bh / targetH, 1.08)`) so the Storage UI never balloons out of proportion or overflows any widget slot size.

---

## [1.6.6] — 2026-12-07

### Changed
- **Single-Screen Dynamic System Monitor** ([system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx), [storage.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/storage.tsx)):
  - Removed the redundant Drives bar list since the Storage visualizer already covers drives.
  - Compacted CPU / RAM / GPU into a single responsive top row and sized the Storage container (`min-h-0 flex-1`) dynamically so the entire widget fits on one screen across resolutions without overflowing.

---

## [1.6.5] — 2026-12-07

### Improved & Fixed
- **Storage Inside Drives Section** ([system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx)):
  - Removed the separate `Overview` / `Storage` top tabs and placed the 3-style **Storage** visualizer (**Tiles**, **Columns**, **Ring**) directly inside the **Drives & Storage** section.
- **Mobile Canvas Performance Optimization** ([storage-engines.ts](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/storage-engines.ts), [storage.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/storage.tsx)):
  - Capped mobile/touch Canvas DPR at `1.5x` (cutting fill rate 4x–6x on 3x screens with no loss in LED crispness), paused off-screen/hidden drawing via `IntersectionObserver`, and paced idle-only twinkle at ~28fps on mobile while keeping all active transitions, scans, spring physics, and hover effects at full 60fps.

---

## [1.6.4] — 2026-12-07

### Fixed & Changed
- **Storage Inside System Monitor & Exact Canvas Colors** ([system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx), [storage.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/storage.tsx), [registry.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/registry.tsx)):
  - Moved the 3-style **Storage** panel (**Tiles**, **Columns**, **Ring**) into the **System Monitor** widget (`Overview` | `Storage` tabs) and removed the separate `storage` widget entry.
  - Fixed the `outlineDark` invalid `rgba(...)` color string (replaced with valid `#26292e` hex for `colour()`) and stopped recreating the `<storage-tiles>` / `<storage-columns>` custom element on poll ticks so the exact `storage-components.html` animations run cleanly uninterrupted.

---

## [1.6.3] — 2026-12-07

### Fixed
- **Twitch Status Pill Overlap** ([twitch.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/stream/twitch.tsx)):
  - Moved the `Offline / Live` + followers pill out of `position: absolute` into a non-overlapping header row above the chat message feed.
- **Logical Viewport Scaling** ([device.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/device.tsx)):
  - Preserved minimum `1440px` logical width so multi-widget layouts never crush or overlap on phones while keeping the identical PC/tablet UI.

---

## [1.6.2] — 2026-12-07

### Changed
- **Unified PC / Tablet / Phone UI** ([device.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/device.tsx)):
  - Removed the separate `compact` phone bottom-nav layout so phones render the exact same multi-widget, Home, TopBar, and Control Centre UI as tablets and PCs, scaled cleanly for portrait and landscape phone aspect ratios.

---

## [1.6.1] — 2026-12-06

### Fixed
- **Phone & Landscape Compact Sizing** ([device.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/device.tsx)):
  - Trigger compact single-widget slide mode for landscape phones (`max-width: 960px` and `max-height: 540px`) instead of scaling down the multi-column desktop canvas.
  - Enabled clean vertical scrolling (`overflow-y-auto tc-noscroll`) inside compact slides so tall widgets never clip on short phone screens.

---

## [1.6.0] — 2026-12-06

### Added
- **System Monitor Widget** (`sysmon`, [system-monitor.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/system-monitor.tsx), [windows.mjs](file:///C:/Users/Khrish/Downloads/Deck/server/lib/windows.mjs)):
  - Live CPU %, RAM usage, SVG sparkline history, optional NVIDIA GPU utilization/temperature/VRAM, and fixed drive capacity bars (`C:`, `D:`, etc.) via `/api/system`.
- **Storage Widget — 3 Switchable UIs** (`storage`, [storage.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/storage.tsx), [storage-engines.ts](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/system/storage-engines.ts)):
  - Ported all 3 storage panels from `storage-components.html` (**Tiles**, **Columns**, and **Ring**) behind a single 3-way switcher, backed by real fixed-drive capacity.

---

## [1.5.5] — 2026-12-06

### Fixed & Improved
- **1-Click Install All for Permanent Auto-Setup** ([server/lib/agents.mjs](file:///C:/Users/Khrish/Downloads/Deck/server/lib/agents.mjs), [agents.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/productivity/agents.tsx)):
  - Clicking **Install All** / **Update All** in **Connect AI** now configures Antigravity (`~/.gemini/GEMINI.md`), Claude Code (`~/.claude/CLAUDE.md`), and Codex (`~/.codex/AGENTS.md`) globally in one click, and surfaces clear error feedback if the server route is unreachable.

---

## [1.5.4] — 2026-12-06

### Added
- **1-Click Permanent Rule Installer** ([server/lib/agents.mjs](file:///C:/Users/Khrish/Downloads/Deck/server/lib/agents.mjs), [server/index.mjs](file:///C:/Users/Khrish/Downloads/Deck/server/index.mjs), [agents.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/productivity/agents.tsx)):
  - Added `GET/POST /api/agents/setup` to safely install or update a fenced `tactile-agent-bridge` rule block into `~/.gemini/GEMINI.md` (Antigravity), `~/.claude/CLAUDE.md` (Claude Code), or `~/.codex/AGENTS.md` (Codex).
  - Added a **Permanent Setup (No Prompt Needed)** card inside the **Connect AI** view showing the target config path, live `Installed ✓` badge, and a 1-click **Install Rule** / **Update Rule** button.

---

## [1.5.3] — 2026-12-06

### Fixed
- **Waypoints Animation Smoothness** ([waypoints-card.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/productivity/waypoints-card.tsx), [agents.tsx](file:///C:/Users/Khrish/Downloads/Deck/components/tactile/widgets/productivity/agents.tsx)):
  - Eliminated redundant `wp.settings` redraws on every render/poll so active WAAPI, SVG trail, and progress animations are never interrupted.
  - Replaced synchronous `finishStep()` + `step()` double-redraw with single-pass retiring branch capture inside `step()`.
  - Restored active step trail drawing (`if (dots.length)`) and staggered batched logs cleanly after step transitions.
  - Deduplicated 3-second poll snapshots in `AgentsWidget` so unchanged state never triggers re-renders.

---

## [1.5.2] — 2026-12-06

### Added & Improved
- **Full Animated Waypoints Engine** (`components/tactile/widgets/productivity/waypoints-card.tsx`, `components/tactile/widgets/productivity/agents.tsx`):
  - Ported the complete `agent-waypoints` Shadow DOM animation engine with orbiting active node rings, SVG cubic-bezier branch trails, animated trail growth & retiring step folds, typewriter log character reveal with moving caret, smooth segmented progress bar with glowing lead dot, step completion sweep & flash effects, and interactive inline `Approve`/`Deny`/`Ask`/custom-input prompts.
  - Upgraded the **Connect AI** prompt template so pasting it at the start of any AI chat instructs the model to stream even, live `begin`, `log`, `progress`, `step`, `ask`/`confirm`, `fail`, and `done` updates.

---

## [1.5.1] — 2026-12-06

### Fixed
- **Agents Widget Auto-Reveal & Sync** (`components/tactile/widgets/productivity/agents.tsx`):
  - Automatically closes the **Connect AI** prompt overlay when a live run or approval request arrives so Waypoints and Approve/Deny buttons appear immediately.
  - Added a 3-second fallback poll alongside SSE `/api/agents/stream` for resilience across server restarts.

---

## [1.5.0] — 2026-12-06

### Added
- **Unified AI Agents Widget + Waypoints Progress UI** (`components/tactile/widgets/productivity/agents.tsx`, `server/lib/agents.mjs`, `server/index.mjs`):
  - Switch between **Antigravity**, **Claude Code**, and **Codex** sessions with live SSE sync (`/api/agents`, `/api/agents/stream`).
  - Integrated **Waypoints** progress-run UI: live elapsed timer, progress bar, collapsible step logs, inline approval/choice prompts (`Other…` custom reply), and Stop / Resume / Retry controls (`/api/agents/reply`).
  - Added **Connect AI** panel with a ready-to-copy prompt for connecting any AI agent directly to TACTILE's bridge API + Demo Run mode.

### Removed
- Removed unused mock widgets: **Free & Deals** (`deals`), **Aim Trainer** (`aim`), **Dev Toolbox** (`devtools`), **Friends** (`friends.tsx`), and standalone **Claude Code** (`claude.tsx`).

---

## [1.4.1] — 2026-12-06

### Removed
- Removed the **Cards** widget (`cards.tsx`) and its registry/store/doc references.

---

## [1.4.0] — 2026-12-06

### Added
- **Real Quick-Launch Cards Widget** (`components/tactile/widgets/catalog/cards.tsx`):
  - Auto-populates from installed PC games (`/api/games`), lets you search and add any installed PC game or app (`/api/apps`), and launches them on Windows via `/api/launch`.

---

## [1.3.2] — 2026-12-06

### Removed
- Removed the **Video** widget (`video.tsx`), its `/api/videos` server routes, and its registry/home/doc references.

---

## [1.3.1] — 2026-12-06

### Fixed & Improved
- **Clips 20-Clip 10s Pre-Cache & Continuous Streaming** (`components/tactile/widgets/stream/clips.tsx`):
  - Fixed a bug where the 4-second clips poll aborted background pre-caching (`top20Key` dependency instead of `clips`).
  - Expanded background 10-second head pre-caching to the **first 20 clips** with 2 concurrent workers.
  - Set playback chunk steps to ~10 seconds (`tenSecStep`) so the next 10 seconds cache continuously while the current 10 seconds play, and immediately clear the `TideLoader` overlay when pre-cached playback starts.

---

## [1.3.0] — 2026-12-06

### Added
- **Instant Clips Playback & 10s Head Pre-Cache** (`components/tactile/widgets/stream/clips.tsx`):
  - Background pre-caches the first ~10 seconds of clips in tab RAM for immediate playback on click.
  - Continues adaptive MSE chunk caching while playing, and evicts tail cache after 5 minutes closed (`CACHE_EVICT_MS`).
- **PC Videos Browser & Android File Chooser** (`server/index.mjs`, `components/tactile/widgets/media/video.tsx`, `android-kiosk/.../MainActivity.kt`):
  - Added `GET /api/videos` and `GET /api/videos/file/:id` (with Range streaming) to pick and play videos directly from your PC's `Videos` folder.
  - Added `WebChromeClient.onShowFileChooser` in `MainActivity.kt` so device file picking works inside the Android Kiosk tab.

---

## [1.2.0] — 2026-12-06

### Added
- **Live Air Quality Widget** (`components/tactile/widgets/catalog/air-quality.tsx`, `server/lib/feeds.mjs`):
  - Auto-fetches US AQI, EU AQI, PM2.5, PM10, Ozone, and NO₂ from Open-Meteo synced to your Settings city (`GET /api/airquality`).
- **Server Restart Controls** (`server/index.mjs`, `components/tactile/control-centre.tsx`, `launcher/TactileApp.cs`):
  - Added `POST /api/server/restart` and a **Server → Restart** button in Control Centre Settings.
  - Added **Restart Server** to the `Tactile.exe` system tray menu and launcher window.
- **Tide Loader in Clips** (`components/tactile/ui.tsx`, `components/tactile/widgets/stream/clips.tsx`):
  - Added `<TideLoader />` overlay while clip previews cache their initial segment.
- **Video Player Widget** (`components/tactile/widgets/media/video.tsx`):
  - Replaced static slideshow with a real HTML5 `<video>` player supporting local file selection and direct video URLs.

### Removed
- Removed the unused **Colours** widget from `catalog.tsx`, `registry.tsx`, and `store.tsx`.

---

## [1.1.0] — 2026-12-06

### Added
- **Rebuilt Twitch Control & Chat Widget** (`components/tactile/widgets/stream/twitch.tsx`, `server/lib/twitch.mjs`):
  - **Followed Live Channels Switcher**: View live followed streamers and switch channels in one tap (`GET /api/twitch/followed`).
  - **Stream & Chat Moderation Controls**: Update stream title & category (`/api/twitch/channel`, `/api/twitch/categories`), create Twitch clips (`/api/twitch/clip`), add stream markers (`/api/twitch/marker`), run ads (`/api/twitch/commercial`), clear chat (`/api/twitch/chat/clear`), and toggle Slow / Emote-Only / Follower-Only / Sub-Only modes (`/api/twitch/chat-settings`).
  - **One-Tap Emote Picker & `@reply`**: Search and insert 7TV / BTTV / FFZ emotes without triggering the on-screen keyboard; tap any chatter's name to reply.
  - **Chat History & Cross-Device Sync**: Loads recent channel history (`GET /api/twitch/history`) plus local cache on reload, and syncs sent messages live across all connected devices via SSE (`GET /api/twitch/chat/stream`).
  - **Live Viewers & Followers Box**: Dedicated floating status pill in the chat box showing live viewer count and follower count.
- **Notification Modes** (`components/tactile/top-bar.tsx`):
  - Split top-bar notifications into **`quick`** (instant pill for UI feedback/errors) and **`process`** (full 4-stage circle animation for clips, stream live/ended, and recording events).
- **Versioning**: Added `APP_VERSION` to `/api/version`, synced `package.json`, `android-kiosk/app/build.gradle.kts`, and `CHANGELOG.md`.

### Fixed
- Eliminated duplicate chat messages when sending from the widget.
- Prevented tapping **Send** or **Emote** buttons from losing focus/shifting the viewport on touch screens, and automatically dismissed the on-screen keyboard on message send and widget/page swipe.

---

## [1.0.0] — 2026-12-06

### Added
- Initial **TACTILE** release: rebranded from legacy names with custom 2×2 keycap logo, cleaned codebase, modular widget layout, Windows tray/kiosk launcher (`Tactile.exe`), Android Kiosk app (`com.tactile.kiosk`), and full `docs/` suite.
