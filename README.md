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

## Domain-Transfer ML & On-Device SGD (`ml/`, `core/mlEngine.js`)
Trained offline on **18,572 samples** combining Kaggle's Composite Scam Transcript (`16,000`), PAN12 XML Corpus (`2,188`), and Targeted Honeytrap/Green-Flag augmentation (`384`):
- **Accuracy:** `94.4%` | **Precision:** `97.88%` | **Recall:** `91.88%` | **F1:** `94.78%` | **FPR:** `2.47%`
- **Live On-Device SGD:** Users can click `Mark as Normal Friend (SGD -)` or `Confirm Manipulation (SGD +)` to update weights locally in `localStorage` (`0 KB Sent to Cloud`).

## Air-Gapped USB Mobile Bridge (`desktop/electron/adbBridge.cjs`)
Non-rooted USB forensic bridge (`adb devices -l`, `dumpsys notification`, `adb pull`) to inspect live Android notifications and pull media directly into the 15x ELA + EXIF IFD0 analyzer.

## Verification & Honest Limitations
```bash
node --test core/engine.test.js   # 6/6 deterministic + SGD tests pass
cd desktop && npm run build       # Production Vite bundle
```
- **Known Limitations:** Cannot decrypt WhatsApp `.crypt15` databases without root; Android scoped storage may restrict access to app-private media directories on Android 11+; English-centric lexical patterns & n-grams.
