<p align="center">
  <img src="assets/logo.jpg" width="160" alt="LureLens Logo" />
</p>

# LureLens

**100% local-first, zero-cloud, passive social-engineering and honeytrap forensics platform.**

- **Zero Cloud APIs & Zero LLM Calls** - deterministic behavioral math and binary/pixel forensics.
- **Zero Telemetry & Zero External Network Requests** - verified at the browser CSP, Electron session, and Android Manifest permission levels.
## Core Engines (`core/`)
- `core/engine.js`: 5-signal behavioral math (Asymmetry Ratio, Burstiness, Platform-Hopping Velocity, Secrecy/Coercion, and 4-Dimension AND-Fusion).
- `core/imageForensics.js`: `DataView` JPEG/PNG marker & AI signature parser + HTML5 Canvas 15x Error Level Analysis (ELA).
## Desktop Workbench (`desktop/`)
```bash
cd desktop
npm install
npm run dev       # Vite dev server
npm run electron  # Production build + Electron window
```
## Chrome MV3 Passive Guard (`extension/`)
Load `extension/` unpacked via `chrome://extensions` (Developer mode) for passive shadow-DOM monitoring on WhatsApp Web and Telegram Web.
## Android Passive Guard (`android/`)
Kotlin + Jetpack Compose (`minSdk 26`, `targetSdk 34`) using `NotificationListenerService` with **zero `INTERNET` permission** in `AndroidManifest.xml`.
```bash
cd android
gradle assembleDebug
```
