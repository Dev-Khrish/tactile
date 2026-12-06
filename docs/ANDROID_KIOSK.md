# Android Kiosk Setup Guide

TACTILE includes a dedicated Android Kiosk Launcher app (`android-kiosk/`) that locks a tablet or phone into full-screen landscape mode and opens TACTILE automatically on boot or Home press.

---

## 1. Installing the APK

1. Start the TACTILE server (`pnpm serve` or via `Tactile.exe`).
2. On your Android tablet/phone, open `http://<your-PC-IP>:3000/install`.
3. Tap **Download APK** and allow **Install unknown apps** if prompted.
4. Open the **TACTILE** app, press **Home**, and choose **Always** when asked to set the default Home launcher.

---

## 2. Connecting to Your PC

### Option A: Wi-Fi (LAN)
1. Ensure the Android device and PC are on the same Wi-Fi network.
2. In Kiosk settings (or when prompted for PC Host URL), enter your PC's LAN URL, e.g.:
   `http://192.168.1.100:3000`

### Option B: USB Cable (`adb reverse`)
For zero-latency wired operation over USB:
1. Enable **USB Debugging** on your Android device.
2. Connect the device via USB and run:
   ```bash
   adb reverse tcp:3000 tcp:3000
   ```
3. Leave the custom host URL blank (it automatically uses `http://127.0.0.1:3000`).

---

## 3. Exiting Kiosk Mode

To prevent accidental exits during streams or desk use, Kiosk mode uses a 3-step unlock sequence:

1. **Tap the bottom-right corner 7 times** within 3 seconds.
2. Enter the **6-digit admin PIN** (default: `000000`).
3. **Press and hold `HOLD 3s TO UNLOCK`** for 3 continuous seconds.
4. Choose **Exit Kiosk (Change Default Home App)** to switch back to your tablet's normal launcher, or configure a custom PC Host URL from the menu.

---

## 4. Building the APK from Source

Open `android-kiosk/` in **Android Studio** (or build with Gradle using JDK 17/21 + Android SDK):
1. **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
2. Copy the output APK if updating `public/Tactile-Kiosk.apk`.
