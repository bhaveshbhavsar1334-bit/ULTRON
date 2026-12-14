# ULTRON — Gemini-Powered AI Assistant HUD

A futuristic browser-based AI assistant featuring **Gemini API** integration, **Ultron-style Hindi robotic voice**, **photorealistic image generation**, **Canvas workspace**, **long-term memory**, **sandboxed code & chart analysis**, **live web intelligence**, and **MediaPipe hand-tracking controls**.

## Features

- **Scroll-Expansion Hero Showcase**: Interactive wheel/touch/launch intro stage revealing the full ULTRON HUD.
- **Gemini AI & Function Calling**: Answers general queries and runs browser/HUD tools (`manage_tasks`, `set_timer`, `open_url`, `web_search`, `inspect_camera_view`, `get_system_status`, `copy_to_clipboard`).
- **Ultron Hindi Neural Voice**: Gemini TTS (`gemini-3.8-flash-lite-tts` / fallback) processed through a Web Audio API deep metallic DSP chain (with browser `hi-IN` fallback).
- **Image Studio (`IMAGE STUDIO`)**: Photorealistic prompt enhancement + Gemini Image / Puter FLUX.2 Pro HD / Pollinations HD generation with download & regenerate.
- **Canvas Workspace (`CANVAS WORKSPACE`)**: Collaborative document & code editor with Undo, Download, Live HTML Preview, and AI Polish / Shorten / Fix / Translate actions.
- **Brain, Memory & Modes (`BRAIN & MEMORY`)**: Persistent long-term memory, custom instructions, skill modes (*All-Rounder*, *Code Architect*, *Deep Researcher*, *Data & Math Analyst*, *Writer*), language switcher (*Hindi / English / Auto*), and saved project chats.
- **Multimodal Attachments (`+ FILE` / Drag & Drop)**: Attach images, PDFs, audio, CSV, JSON, and code files for analysis.
- **Sandboxed Code & Charts**: Isolated Web Worker JavaScript execution (`run_code_analysis`) and bar/line/pie chart rendering (`render_chart`).
- **Camera & Hand Tracking**: MediaPipe hand landmark tracking and gesture recognition (`PINCH`, `OPEN PALM`, `FIST`, `INDEX FINGER`, `TWO FINGERS`, `THUMBS UP`).

## Setup (Localhost)

1. Clone this repository:
   ```bash
   git clone https://github.com/bhaveshbhavsar1334-bit/ULTRON.git
   cd ULTRON
   ```
2. Configure your Gemini API key using either method:
   - Copy `js/secrets.example.js` to `js/secrets.local.js` and paste your Gemini API key (`js/secrets.local.js` is gitignored).
   - **Or** open the app, click **BRAIN & MEMORY**, paste your Gemini API key, and click **SAVE SETTINGS**.
3. Serve locally (recommended for camera/microphone permissions):
   ```bash
   python -m http.server 8080
   ```
   Then open `http://localhost:8080` in Chrome/Edge.

## Deploying to Vercel

1. Import the `ULTRON` repository in **Vercel**.
2. In **Vercel Project Settings -> Environment Variables**, add:
   - `GEMINI_API_KEY` = your Gemini API key
3. Deploy — Vercel uses [vercel.json](vercel.json) to serve the static frontend and routes `/api/gemini` through [api/gemini.js](api/gemini.js) with SSE streaming and server-side key protection. (Visitors can also optionally enter their own key inside **BRAIN & MEMORY**.)

## React / Next.js Theme Component

Reusable TSX component files are included under `components/ui/` (`scroll-expansion-hero.tsx` and `demo.tsx`) for Next.js + Tailwind CSS + TypeScript + `framer-motion` setups.
