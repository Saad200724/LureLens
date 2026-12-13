<p align="center">
  <img src="assets/logo.jpg" width="160" alt="LureLens Logo" />
</p>

# LureLens

**100% local-first, zero-cloud, passive social-engineering and honeytrap forensics platform.**

> **Blind Spot Hackathon (`"After the headlines."`):** High-profile honeytrap and sextortion cases make headlines for 2 days and vanish, yet everyday targets remain unprotected because victims rarely copy private chats into cloud AI scanners. LureLens eliminates that blind spot on the device itself.

- **Live Web Workbench:** https://lurelens-delta.vercel.app
- **Zero Cloud APIs & Zero LLM Calls:** Deterministic 4-Axis Behavioral Math, binary/pixel ELA forensics, and offline TF-IDF + on-device SGD personalization.
- **Zero Telemetry & Zero External Network Requests:** Enforced at browser CSP, Electron session (`webRequest` blocker), and Android Manifest (`0` `INTERNET` permission) levels.

## 4-Surface Architecture

1. **Core Engines (`core/`):**
   - `core/engine.js`: 5-signal behavioral forensics (**Information Asymmetry**, **Rapid Burstiness**, **Platform-Hopping Velocity**, **Secrecy/Coercion**, and **4-Dimension AND-Fusion**) supporting **English + Banglish / Bengali**.
   - `core/imageForensics.js`: `DataView` JPEG/PNG/WebP header & `tEXt`/`iTXt` AI signature scanner + HTML5 Canvas **15x Error Level Analysis (ELA)** + plain-English forensic summary.
   - `core/mlEngine.js`: Offline Domain-Transfer TF-IDF + Logistic Regression (`model_weights.json`) with **live 1-step On-Device SGD** persisted to `localStorage`.
2. **Desktop & Web Workbench (`desktop/`):**
   - **Peoples Watchlist (`100` contacts):** Risk-sorted per-person inbox synced from Chrome Extension, Windows Native Toast notifications (`winDesktopBridge.cjs`), USB ADB, or pasted/imported chats. Triggers `>= 80%` local chime & alert modal.
   - **Chat Export Auditor:** Supports WhatsApp `.txt`, Meta Messenger / Instagram `.json` (Mojibake decoded), Telegram `.json`, Viber `.csv`, and copied transcripts.
   - **Media Forensics:** Side-by-side Original vs. 15x ELA Heatmap, EXIF IFD0 extraction, and AI metadata test generator.
   - **USB Mobile Bridge (`desktop/electron/adbBridge.cjs`):** Non-rooted ADB bridge (`adb devices -l`, `dumpsys notification`, `adb pull`) to inspect mobile notifications and pull images into ELA.
   ```bash
   cd desktop
   npm install
   npm run dev       # Vite dev server
   npm run electron  # Production build + Electron desktop app
   ```
3. **Chrome MV3 Passive Guard (`extension/`):**
   - Load `extension/` unpacked via `chrome://extensions` for shadow-DOM monitoring on **WhatsApp Web**, **Messenger**, **Instagram Direct**, **Telegram Web**, and **Discord**.
   - Automatically syncs to Electron (`http://127.0.0.1:47291`) AND the live Web Workbench (`https://lurelens-delta.vercel.app`) via `workbench-bridge.js`.
4. **Air-Gapped Android Guard (`android/`):**
   - Kotlin + Jetpack Compose (`minSdk 26`, `targetSdk 34`) combining `NotificationListenerService` + Accessibility On-Screen Chat Guard with **zero `INTERNET` permission** in `AndroidManifest.xml` (prebuilt APK at `android/app/build/outputs/apk/debug/app-debug.apk`).

## Domain-Transfer ML & Verification
Trained offline on **18,572 samples** combining Kaggle Composite Scam Transcript (`16,000`), PAN12 XML (`2,188`), and Honeytrap/Green-Flag augmentation (`384`):
- **Accuracy:** `94.4%` | **Precision:** `97.88%` | **Recall:** `91.88%` | **F1:** `94.78%` | **FPR:** `2.47%`

```bash
node --test core/engine.test.js   # Behavioral, ML/SGD, Banglish & parser tests
cd desktop && npm run build       # Production Vite bundle
```

## Honest Limitations
- Cannot decrypt Android WhatsApp `.crypt15` databases or desktop Viber/WeChat SQLCipher databases without OS-level root/keys; desktop Viber/WeChat monitoring works via Windows Toast capture or `.csv`/transcript import.
- AI images that have had all EXIF/C2PA/tEXt metadata stripped and show uniform compression cannot be proven 100% synthetic purely locally without server-side diffusion classifiers.
- Lexicon & ML model cover English and common Banglish manipulation cues; unseen slang requires 1-click local SGD calibration.
