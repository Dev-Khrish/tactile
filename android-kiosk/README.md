# TACTILE — Android Kiosk Launcher

This Android app turns your tablet into a dedicated **TACTILE** hardware display:
- Registers as an Android **HOME Launcher** (`CATEGORY_HOME`), so booting or pressing Home always opens directly into TACTILE.
- Runs in **landscape immersive fullscreen** with screen-on lock and Back button disabled.
- Bundles the offline Next.js static export inside `app/src/main/assets/www/` so it works without needing a PC server.

## How to Exit Kiosk Mode (Complex Exit Process)
1. **Tap the bottom-right corner 7 times** within 3 seconds.
2. Enter the **6-digit PIN** (default: `000000`).
3. **Press and hold `HOLD 3s TO UNLOCK`** for 3 continuous seconds.
4. Select **Exit Kiosk (Change Default Home App)** to switch back to your tablet's normal launcher.

## Building the APK
Open `android-kiosk/` in **Android Studio** (or build via Gradle with Android SDK + JDK 17/21):
1. Build → Build Bundle(s) / APK(s) → **Build APK(s)**
2. Install the generated `app-debug.apk` on your tablet.
3. Press the Home button on your tablet and choose **TACTILE → Always**.
