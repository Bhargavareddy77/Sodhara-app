# J.A.R.V.I.S. v4 — Telugu + English Live Voice, Cricket Scores, Internet Search & Volume Control ($0)

## What's New in v4
1. **Telugu (తెలుగు) + English Bilingual Voice**:
   - Tap the **`EN+తె`** button in the top bar (or open **⚙ Settings -> Language Mode**) to choose **English + తెలుగు (Auto-Switch)**, **తెలుగు Only**, or **English Only**.
   - Speak in Telugu or say *"తెలుగులో మాట్లాడు / Talk in Telugu"* anytime — J.A.R.V.I.S. responds naturally in spoken Telugu without drifting into unrelated languages.
2. **Live Cricket Scores & Real-Time Internet Search (Works on Laptop AND Mobile!)**:
   - **`get_cricket_scores`**: Pulls live scores via ESPNcricinfo Live RSS (on laptop bridge) and **Gemini REST Google Search Grounding** (on mobile & laptop — $0 free tier, without triggering Live WebSocket `1011` errors!).
   - **`live_web_search`**: Answers ANY live internet query (cricket, news, stock/gold prices, movie releases, latest IT/Java releases) in Telugu or English.
3. **Exact System Volume Control (`"Set volume to 20"` / `"వాల్యూమ్ 20 పెట్టు"`)**:
   - **On Windows / macOS Laptop (`local-server.py`)**: Sets your laptop's exact master system volume (0–100%).
   - **On Mobile (GitHub Pages PWA)**: Adjusts J.A.R.V.I.S.'s own voice playback volume immediately. For true iPhone hardware volume at $0, create a 1-step Apple Shortcut named `JarvisVolume` (*Set Volume to Shortcut Input*) and enter `JarvisVolume` in **⚙ Settings**.

## Test Locally on Laptop First
1. Unzip `jarvis-mobile-pwa-v4.zip` and open the inner `jarvis-mobile-pwa-v4` folder.
2. Double-click `start-local.bat` (Windows) or run `python local-server.py 8080` / `python3 local-server.py 8080` (macOS).
3. Open `http://localhost:8080` -> open **⚙ Settings** -> verify your Gemini key with **Test Key** -> **Save Config**.
4. Test: *"తెలుగులో మాట్లాడు"*, *"What is the live cricket score?"*, *"Set volume to 20"*, *"Play Kesariya on Spotify"*, *"Open VS Code"*.

## Deploy to GitHub Pages (Works 24/7 on Your Phone Without Laptop!)
Push or upload these files to `Bhargavareddy77/jarvis-app`:
`index.html`, `style.css`, `app.js`, `live-client.js`, `pcm-processor.js`, `sw.js`, `manifest.json`, `README.md` (your `icons/` folder is already there).
