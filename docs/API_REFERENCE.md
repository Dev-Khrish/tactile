# HTTP & SSE API Reference

All endpoints are served by the zero-dependency Node.js server ([server/index.mjs](../server/index.mjs)) on port `3000` (configurable via `PORT`).

---

## State & To-Dos Sync

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/state?profile=default` | Fetch saved device/profile state |
| `POST` | `/api/state?profile=default` | Save device/profile state and broadcast to SSE clients |
| `GET` | `/api/state/stream?profile=default` | Server-Sent Events stream for live state updates |
| `GET` | `/api/todos` | Fetch all to-do lists and tasks |
| `POST` | `/api/todos` | Save to-do lists/tasks and broadcast via SSE |
| `GET` | `/api/todos/stream` | Server-Sent Events stream for live to-do updates |
| `GET` | `/api/version` | Returns current `buildId` (`out/index.html` mtime) |

---

## OBS Studio, Twitch, Soundboard & Clips

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/obs/status?port=&password=` | Current OBS WebSocket status, scenes, and sources |
| `GET` | `/api/obs/stream?port=&password=` | SSE stream of live OBS state changes |
| `POST` | `/api/obs` | Execute an OBS action (switch scene, toggle/reorder source, stream/record) |
| `GET` | `/api/stream/autoconfig` | Auto-detected local OBS WebSocket & Twitch channel config |
| `GET` | `/api/twitch?channel=` | Live Twitch channel status |
| `GET` | `/api/twitch/emotes?channel=` | Channel emote map |
| `GET` | `/api/twitch/auth` | Current Twitch authentication status |
| `POST` | `/api/twitch/auth/config` | Save Twitch client configuration |
| `POST` | `/api/twitch/auth/start` | Start Twitch device code login flow |
| `POST` | `/api/twitch/auth/poll` | Poll Twitch device token |
| `POST` | `/api/twitch/auth/logout` | Log out of Twitch |
| `POST` | `/api/twitch/chat` | Send a Twitch chat message |
| `GET` | `/api/soundboard` | List available soundboard `.wav` items |
| `POST` | `/api/soundboard` | Play or stop a soundboard effect |
| `GET` | `/api/clips` | List saved clips & buffer status |
| `POST` | `/api/clips/buffer` | Start, stop, or toggle replay buffer / ShadowPlay |
| `POST` | `/api/clips/save` | Save a clip (`durationSec`, `mode`) |
| `POST` | `/api/clips/rename` | Rename a clip |
| `POST` | `/api/clips/copy-file` | Copy clip file to Windows clipboard |
| `POST` | `/api/clips/show-in-folder` | Reveal clip in Windows Explorer |
| `POST` | `/api/clips/delete` | Delete a clip |
| `POST` | `/api/clips/activity` | Record clip view/activity |
| `GET` | `/api/clips/meta/:filename` | Fetch clip preview metadata |
| `GET` | `/api/clips/file/:filename` | Stream original clip file (supports HTTP Range) |
| `GET` | `/api/clips/preview/:filename` | Stream generated preview MP4/thumbnail |

---

## Windows System, Audio, Media & PicoDeck

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/system` | CPU, RAM, disk usage, and uptime stats |
| `GET` | `/api/processes?mode=apps\|advanced` | List running Windows apps or all processes |
| `POST` | `/api/processes/kill` | Terminate a non-protected process by name |
| `GET` | `/api/clipboard` | Read current Windows clipboard text |
| `POST` | `/api/clipboard` | Set Windows clipboard text |
| `POST` | `/api/clipboard/paste` | Set clipboard and paste (`Ctrl+V`) into active window |
| `GET` | `/api/active-window` | Get currently focused Windows process |
| `GET` | `/api/mixer` | Master and per-app Windows audio session levels |
| `POST` | `/api/mixer/set` | Set master or app volume/mute |
| `GET` | `/api/audio-outputs` | List Windows audio output devices |
| `POST` | `/api/audio-outputs/switch` | Switch default Windows audio output device |
| `GET` | `/api/spotify` | Current media/Spotify playback state |
| `POST` | `/api/spotify/control` | Play/pause, next/prev, seek, shuffle, repeat |
| `GET` | `/api/apps` | List installed Windows apps |
| `GET` | `/api/games` | List installed games |
| `POST` | `/api/launch` | Launch an app or game target |
| `POST` | `/api/open-url` | Open an `http(s)` URL in the default browser |
| `POST` | `/api/hotkey` | Send a Windows hotkey sequence |
| `POST` | `/api/type` | Type text into the active Windows window |
| `POST` | `/api/script` | Run a PowerShell/shell command on Windows |
| `POST` | `/api/power` | Trigger `lock`, `hibernate`, or `shutdown` |
| `POST` | `/api/sound` | Play or stop a local sound file |
| `GET` | `/api/picodeck` | Fetch PicoDeckStudio layout |
| `GET` | `/api/picodeck/stream` | SSE stream of PicoDeck button presses |

---

## Feeds (Weather, Holidays, Crypto, News)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/weather?place=` | Current weather for configured place |
| `GET` | `/api/holidays?place=&year=` | Public holidays for region and year |
| `GET` | `/api/crypto?ids=&vs=&refresh=` | Live cryptocurrency prices |
| `GET` | `/api/crypto/search?q=` | Search coins by name or symbol |
| `GET` | `/api/news?refresh=` | Top stories feed |
| `GET` | `/api/news/embed?url=` | Clean HTML reader view for an article URL |
