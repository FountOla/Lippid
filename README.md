# ⬡ Lippid — Smart Project Builder

> Convert structured FILE/CODE/END code input into downloadable ZIP projects with live preview and Flutterwave payment gating.

---

## What is Lippid?

Lippid is a code-to-project builder that allows developers to:

1. Paste structured code in `FILE/CODE/END` format
2. Automatically parse it into a full project structure
3. Auto-detect project type (React, Node.js, HTML/CSS/JS, Python)
4. Preview the project in-browser before downloading
5. Pay via Flutterwave and download a ready-to-use ZIP

---

## Input Format

```
FILE: src/App.jsx
CODE:
export default function App() {
  return <h1>Hello</h1>;
}
END

FILE: package.json
CODE:
{
  "name": "my-app",
  "version": "1.0.0"
}
END
```

**Rules:**
- Every file starts with `FILE:` followed by the file path
- Code content starts after `CODE:`
- Every block ends with `END`
- Multiple files allowed per input

---

## Project Structure

```
lippid/
├── frontend/           # React + Vite frontend
│   ├── src/
│   │   ├── components/ # UI components
│   │   ├── pages/      # Home workspace
│   │   └── utils/      # Parser, preview, API
│   └── package.json
├── backend/            # Node.js + Express API
│   ├── src/
│   │   ├── routes/     # API endpoints
│   │   ├── services/   # Core business logic
│   │   ├── preview/    # Preview generators
│   │   ├── middleware/ # Auth, validation, rate limiting
│   │   └── config/     # Flutterwave config
│   └── package.json
├── shared/             # Shared templates & constants
├── .env                # Environment variables
└── README.md
```

---

## Quick Start

### 1. Install dependencies

```bash
# Frontend
cd frontend && npm install

# Backend
cd ../backend && npm install
```

### 2. Configure environment

```bash
cp .env .env.local
# Edit .env.local with your Flutterwave keys
```

### 3. Run in development

```bash
# Terminal 1 — Backend
cd backend && npm run dev

# Terminal 2 — Frontend
cd frontend && npm run dev
```

Frontend: http://localhost:5173  
Backend API: http://localhost:5000

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/parse` | Parse FILE/CODE/END input |
| `POST` | `/preview` | Generate project preview |
| `POST` | `/build` | Build and download ZIP (requires payment) |
| `POST` | `/verify-payment` | Verify Flutterwave transaction |
| `GET`  | `/health` | Health check |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, Vite 5 |
| Backend | Node.js, Express 4 |
| ZIP | JSZip |
| Payment | Flutterwave v3 |
| Styling | CSS (JetBrains Mono) |

---

## Flutterwave Setup

1. Create an account at [dashboard.flutterwave.com](https://dashboard.flutterwave.com)
2. Get your API keys from **Settings → API Keys**
3. Add them to `.env`:

```env
FLW_PUBLIC_KEY=FLWPUBK_TEST-xxxxxxxxxxxx
FLW_SECRET_KEY=FLWSECK_TEST-xxxxxxxxxxxx
```

4. Set `PAYMENT_MODE=production` for live payments

---

## Smart Mode

When enabled, Smart Mode automatically:

- Fixes indentation (tabs → 2 spaces for JS/TS/JSON)
- Normalizes line endings (CRLF → LF)
- Generates missing `package.json` for React/Node projects
- Generates missing `index.html` for HTML projects
- Generates `vite.config.js` for React projects
- Generates `requirements.txt` for Python projects
- Adds `.gitignore` and `README.md`

> ⚠️ Smart Mode never executes user code.

---

## License

MIT © Lippid
