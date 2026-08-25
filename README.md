# RIVA — Real-Time Voice Assistant (Vercel Edition)

A 100% serverless, zero-latency real-time voice assistant powered by Google Gemini Live API and interactive 3D WebGL gyroid visualizer.

---

## ⚡ Why This Vercel Edition?

- **0 Seconds Wakeup Time**: Connects directly from the browser to Google's live WebSocket infrastructure. No sleeping Python containers or cold-start delays!
- **100% Free Hosting on Vercel**: Runs as a high-performance static web application on Vercel's global Edge CDN.
- **Sub-Second Turnaround**: Direct client-to-Gemini audio streaming with native 16kHz PCM capture and 24kHz playback.
- **Interactive 3D UI**: Real-time raymarched gyroid visualizer with dynamic RMS voice responsiveness.
- **Multi-Voice & Multilingual**: Supports 5 voices (`Aoede`, `Kore`, `Puck`, `Charon`, `Fenrir`) and Auto-detect / Hindi / English / Hinglish modes.

---

## 🚀 How to Deploy on Vercel (1-Click)

### Method 1: Deploy via Vercel Web Dashboard (Easiest)

1. Push this folder to a GitHub repository (e.g. `https://github.com/Alex389-1/riva_voice`).
2. Go to **[Vercel.com](https://vercel.com)** and log in with GitHub.
3. Click **"Add New..."** → **"Project"**.
4. Select your `riva_voice` repository and click **"Import"**.
5. Click **"Deploy"** (keep all default settings).
6. Your live website is instantly available at `https://your-project.vercel.app`!

---

### Method 2: Deploy via Vercel CLI

```bash
# 1. Install Vercel CLI
npm install -g vercel

# 2. Deploy directly from this directory
cd vercel_voice_speech
vercel --prod
```

---

## 🔑 How to Use

1. Open your deployed Vercel URL (e.g. `https://riva-voice.vercel.app`).
2. Click the **Settings icon (⚙️)** in the top-right corner.
3. Paste your **Gemini API Key** (get a free key from [Google AI Studio](https://aistudio.google.com/app/apikey)).
   - *Your key is stored securely only in your browser's local storage and is never sent to any intermediate server.*
4. Select your preferred voice (`Aoede`, `Puck`, `Kore`, etc.) and language mode.
5. Click **"Start Riva"** (or press <kbd>Space</kbd>) and talk naturally!
