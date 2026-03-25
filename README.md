# 🎓 EduTrack Pro

> Autonomous college assessment tracker — never miss a deadline again.

A Chrome Extension (Manifest V3) that logs into your college ERP portal, scrapes assessments, and presents structured data with AI-powered insights. Built for Aurora ERP but extensible to any portal via JSON adapters.

![Version](https://img.shields.io/badge/version-2.0.0-6c5ce7?style=flat-square)
![Manifest](https://img.shields.io/badge/manifest-v3-00d2ff?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-00e676?style=flat-square)

---

## ✨ Features

### 🔐 Secure Authentication
- AES-256-GCM encrypted credential storage via Web Crypto API
- Per-installation derived encryption keys — no hardcoded secrets
- Session reuse — login once, scrape anytime

### 📊 Smart Scraping Engine
- Handles React SPA rendering with proper event dispatch
- MutationObserver-based dynamic content detection
- Automatic pagination — collects data across ALL pages
- Lazy-load detection via incremental scrolling
- Retry logic with exponential backoff

### 📋 Data Normalization
- Consistent schema: `id`, `name`, `type`, `course`, `date`, `time`, `duration`, `status`, `source_url`
- Intelligent type detection (Quiz, Assignment, Lab, Exam, Project, etc.)
- Deduplication via composite hash keys
- Multi-format date parsing with timezone awareness

### 🧠 AI-Powered Insights
| Feature | Description |
|---------|-------------|
| 📋 Summarize | Groups assessments by urgency — overdue, today, this week |
| ⚠️ Conflicts | Detects overlapping exams within 2-hour windows |
| 📅 Study Plan | Suggests optimal prep schedule based on type & deadline |
| 💬 Free Query | Natural language — "What exams do I have next week?" |

Supports **Groq Cloud** (Llama3-8b) and **local Ollama** with auto-fallback.

### 🔔 Smart Reminders
- Configurable triggers: 24h, 2h, 30min before deadline
- Chrome notification API with direct portal links
- Auto-scheduling via `chrome.alarms`

### 📝 Notion Sync
- Pushes assessments to a Notion database via FastAPI backend
- Auto-creates database with typed properties
- Deduplicates on sync — updates existing, creates new
- Retry logic with rate limit handling

### 🎨 Premium UI
- **Popup**: Dashboard tab with stat cards, assessment list, loading skeletons
- **Overlay**: Floating glassmorphic dashboard injected into portal pages
- **Tabs**: Urgent / Upcoming / All / Done / Stats / AI
- Dark theme with gradient accents and micro-animations

---

## 🚀 Quick Start

### 1. Install Extension

```bash
git clone https://github.com/your-repo/edutrack-pro.git
```

1. Open `chrome://extensions`
2. Enable **Developer Mode** (top right)
3. Click **Load unpacked** → select the `ErpAuto` folder
4. Pin the extension to your toolbar

### 2. Configure

1. Click the extension icon
2. **Login tab** — enter ERP credentials + encryption passphrase
3. **Settings tab** — set sync interval, reminders, AI provider
4. **Notion tab** (optional) — add Notion API key + page ID

### 3. Use

- Click **Sync Now** to scrape assessments
- Open ERP portal → floating 🎓 icon appears → click to open dashboard
- Press `` ` `` to toggle dashboard, `]` for stealth mode

---

## 🏗 Architecture

```
ErpAuto/
├── manifest.json             # Extension config (MV3)
├── background.js             # Service worker — messaging, alarms, AI, Notion
├── content.js                # Entry point — orchestrates all modules on ERP
├── popup.html/js/css          # Extension popup UI
│
├── modules/
│   ├── adapter-loader.js     # Loads portal-specific JSON config
│   ├── ai-engine.js          # AI abstraction (Groq + Ollama)
│   ├── crypto.js             # AES-256-GCM encrypt/decrypt
│   ├── dashboard.js          # Floating overlay controller
│   ├── login.js              # Automated login with React SPA support
│   ├── navigator.js          # Sidebar navigation to assessments
│   ├── normalizer.js         # Data normalization + deduplication
│   ├── notion-sync.js        # Notion sync trigger (client-side)
│   ├── reminders.js          # Reminder scheduling helper
│   ├── scraper.js            # DOM extraction + pagination
│   └── storage.js            # chrome.storage.local wrapper
│
├── adapters/
│   └── aurora.json           # Aurora ERP selectors + config
│
├── dashboard/
│   ├── components.js         # Card, tab, stats, AI panel renderers
│   └── dashboard.css         # Overlay glassmorphic styles
│
├── backend/
│   ├── main.py               # FastAPI server for Notion sync
│   ├── notion_service.py     # Notion API client with retry logic
│   └── requirements.txt      # Python dependencies
│
└── icons/                    # Extension icons (16, 48, 128)
```

---

## 🧠 AI Setup

### Option A: Groq Cloud (Recommended)
1. Get a free API key at [console.groq.com](https://console.groq.com)
2. Open extension → Settings → paste Groq API Key → Save

### Option B: Local Ollama
1. Install [Ollama](https://ollama.ai)
2. Pull the model: `ollama pull llama3`
3. Ollama runs on `http://localhost:11434` by default

---

## 📝 Notion Backend Setup

```bash
cd backend
pip install -r requirements.txt
python main.py
```

The backend runs at `http://localhost:8000`. Configure your Notion integration:

1. Create an integration at [notion.so/my-integrations](https://www.notion.so/my-integrations)
2. Share a Notion page with your integration
3. Copy the page ID (32-char hex from the URL)
4. Enter both in the extension's Notion tab

---

## ⌨️ Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `` ` `` | Toggle dashboard overlay |
| `]` | Toggle stealth mode (0.05 opacity) |

---

## 🔒 Security

- **Credentials**: AES-256-GCM encrypted with user-provided passphrase via PBKDF2 (100k iterations)
- **Notion key**: Encrypted with per-installation derived key
- **No plaintext storage**: All secrets encrypted at rest in `chrome.storage.local`
- **Minimal permissions**: `storage`, `alarms`, `notifications`, `activeTab`
- **CORS**: Backend restricted to `chrome-extension://` origins
- **State isolation**: Internal state not exposed to page JavaScript context

---

## 🔧 Adding a New Portal

Create a new adapter file at `adapters/<portal-name>.json`:

```json
{
  "name": "Your Portal",
  "id": "portal-id",
  "baseUrl": "https://portal.example.com",
  "login": {
    "url": "https://portal.example.com/login",
    "successUrlPattern": "/dashboard",
    "selectors": {
      "username": "input[name='user']",
      "password": "input[type='password']",
      "submit": "button[type='submit']"
    }
  },
  "navigation": { ... },
  "scraping": { ... }
}
```

See [`adapters/aurora.json`](adapters/aurora.json) for the full schema reference.

---

## 📄 License

MIT © EduTrack Pro
