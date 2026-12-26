# Obsidian Command Center — Spatial Productivity & Accountability OS

A 60fps spatial dark-mode 7-page personal productivity and accountability operating system built with **React + TypeScript + Vite + Tailwind CSS + React Three Fiber + Framer Motion + Recharts + Firebase (Auth, Firestore, Storage)**.

## 7-Page Architecture

1. **The Entry Gate (`EntryGatePage`)** — Viewport-aware custom Desktop/Mobile lock screen with glassmorphic clock overlay, 3D slide/click-to-unlock animation, and dismissible first-time onboarding tour.
2. **The Command Center (`CommandCenterPage`)** — Non-negotiable 24-hour rolling master cycle clock anchored to Firestore `serverTimestamp()`, spotlight metric bento cards (Deep Work Time, 3D Orbital Clock, Focus Stability 24h vertical columns), template switcher (`Default Preset`, personal templates, `Same as Yesterday`), live task queue with drag-and-drop, daily timeline strip, tab-close/visibility auto-pause, and **Emergency Stop ("Not Today")**.
3. **Analytics & Intelligence (`AnalyticsPage`)**:
   - **A. Graphs View:** 24-hour chronological Gantt timeline, cumulative focus spline curve, Recharts planned-vs-actual bar chart, and Amber-hatched `manual: true` session distinction.
   - **B. Reports View:** Live editable Markdown (`.md`) report per 24-hour cycle, `"Forgot to Turn On Timer"` manual entry modal, searchable past report archive, and 23rd-hour / next-day auto-export to Gemini.
   - **C. Images & Notes View:** Upload screenshots or PDFs with required `Title`, `Topic Title`, `Source`, and optional `Author Name` / `Author Link`, plus global search & lightbox/PDF previewer.
4. **The Vault (`VaultPage`)** — Categorized link locker (`Tech & Engineering`, `Jobs`, `GATE`) with supplemental links, tag filtering, and 3D tilt cards.
5. **Motivation Studio (`MotivationPage`)** — Desktop-only (`≥ 768px`) studio pairing high-resolution images with MP3 tracks from Firebase Storage (plus built-in ambient Web Audio synth) and a 3D WebGL audio-reactive visualizer.
6. **Control Room (`SettingsPage`)** — Shared Admin Firebase workspace status, 7-account whitelist indicator, Desktop/Mobile lock screen manager, Gemini Chat & Webhook URL settings, and onboarding tour replay.
7. **Task Templates Hub (`TemplatesHubPage`)** — Pre-populated read-only Global Default Study Preset (**"GATE CS + High-Paying Job Core Sprint — 10 hrs"**) plus full CRUD & drag-and-drop reordering for personal templates.

---

## Single Admin Firebase Account & 7-Account Whitelist Architecture

All **up to 7 whitelisted Google accounts** sign in via Google Sign-In on your single Admin Firebase project and read/write seamlessly to the **same unified Admin Workspace** (`workspaces/{workspaceId}/...` in Firestore and Storage).

### 1. Create `.env` from `.env.example`

```bash
cp .env.example .env
```

Fill in your single Admin Firebase project values:

```env
VITE_FIREBASE_API_KEY=your_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id

# Unified Admin Workspace ID shared across all 7 whitelisted accounts
VITE_ADMIN_WORKSPACE_ID=obsidian-admin-master

# Strict 7-Account Email Whitelist (comma-separated, max 7 accounts)
VITE_WHITELIST_EMAILS=admin@gmail.com,account2@gmail.com
```

### 2. Configure `config/whitelist` in Firestore

Create the document `config/whitelist` in Firestore Console:

```json
{
  "emails": [
    "admin@gmail.com",
    "account2@gmail.com"
  ],
  "adminEmail": "admin@gmail.com",
  "workspaceId": "obsidian-admin-master"
}
```

### 3. Deploy Security Rules

```bash
firebase deploy --only firestore:rules,storage
```

---

## Local Development & Production Build

```bash
npm install
npm run dev
```

Type-check and build for production:

```bash
npm run lint
npm run build
```
