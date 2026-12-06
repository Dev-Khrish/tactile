# Troubleshooting & Help

---

## 1. Phone or Tablet Cannot Connect to `http://<PC-IP>:3000`
- Confirm `pnpm serve` (or `Tactile.exe` → **Start Server**) is running.
- Verify both devices are on the **same Wi-Fi / LAN** (avoid guest networks with client isolation).
- Allow **Node.js** through Windows Defender Firewall for **Private** networks.
- If using Android over USB, run:
  ```bash
  adb reverse tcp:3000 tcp:3000
  ```

---

## 2. OBS Widget Shows Disconnected
- Open OBS Studio → **Tools → WebSocket Server Settings**.
- Enable **Enable WebSocket server** (default port `4455`).
- If authentication is enabled, enter the WebSocket **Server Password** in TACTILE's OBS widget settings.
- If OBS is running on a custom port, set the same port in the OBS widget settings.

---

## 3. Windows Audio Mixer / Media Controls Not Responding
- Audio Mixer and Spotify/Media controls require **Windows 10/11** and PowerShell (`server/bridges/audio-bridge.ps1`, `server/bridges/media-bridge.ps1`).
- Make sure an audio session is actively playing or open in Windows Volume Mixer so it appears in `/api/mixer`.

---

## 4. Clips / Replay Buffer Not Saving
- Check that either **OBS Replay Buffer** or **NVIDIA ShadowPlay** / configured capture directory is active.
- Ensure `ffmpeg` is available on `PATH` if generating MP4 previews.

---

## 5. `out/` Not Found When Running `pnpm serve`
- `server/index.mjs` serves the static Next.js export from `out/`.
- Run `pnpm build` first before running `pnpm serve`.

---

## 6. Resetting Local State
- Runtime user state is stored in `server/data/profiles.json` and `server/data/todos.json` (both gitignored).
- Stop the server and delete or edit those files if you want a clean slate.
