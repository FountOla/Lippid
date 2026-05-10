# Lippid — Architecture Notes

## System Overview

```
User Pastes Code
     │
     ▼
Frontend Parser (client-side)
  - Splits FILE/CODE/END blocks
  - Validates structure
  - Maps paths → content
     │
     ▼
Project Detection (client + server)
  - Detect: React / Node / HTML / Python
  - Extract project name from:
      1. package.json "name"
      2. HTML <title>
      3. COMMENT: PROJECT:
      4. Fallback: "lippid-project"
     │
     ▼
Smart Mode (optional)
  - Fix indentation (client + server)
  - Generate missing files
  - Normalize line endings
  ⚠️ Never executes code
     │
     ▼
Live Preview (iframe)
  - HTML: inline CSS/JS into srcDoc
  - React: show file tree + install instructions
  - Node/Python: show entry file + instructions
     │
     ▼
Flutterwave Payment Gate
  - Frontend: FlutterwaveCheckout SDK
  - On success: POST /verify-payment
  - Backend verifies with FLW API
  - Marks transaction as verified (in-memory)
     │
     ▼
ZIP Build (JSZip)
  - Backend: POST /build (requires verified tx)
  - Build zip with projectName/ root folder
  - Single-use download token
  - Return as binary stream
     │
     ▼
Download
  - Browser triggers download: {name}.zip
```

## Security Model

### Input Safety
- All user code is NEVER executed on the server
- HTML/JS preview runs in sandboxed iframe (allow-scripts only)
- Path traversal blocked (`..` and absolute paths rejected)
- Input size capped at 500KB
- Rate limiting on all endpoints

### Payment Security
- Transaction verified via Flutterwave API (server-side)
- Amount and currency validated server-side
- Single-use download tokens (consumed after first download)
- Tokens expire after 30 minutes
- In production: use Redis for token storage

### CORS
- Frontend URL whitelisted via CORS
- Helmet.js for HTTP security headers

## Component Responsibilities

### Frontend
| Component | Responsibility |
|-----------|----------------|
| `Editor.jsx` | Textarea for FILE/CODE/END input |
| `PreviewPanel.jsx` | Renders live preview in iframe |
| `ProjectName.jsx` | Editable project name |
| `SmartToggle.jsx` | Enable/disable Smart Mode |
| `BuildButton.jsx` | Orchestrates build steps |
| `PaymentModal.jsx` | Flutterwave payment UI |
| `FileTree.jsx` | Displays parsed file structure |
| `TopBar.jsx` | Branding + guide link |

### Backend
| Module | Responsibility |
|--------|----------------|
| `parser.js` | FILE/CODE/END → file objects |
| `smartMode.js` | Auto-fix + file generation |
| `projectDetect.js` | Infer React/Node/HTML/Python |
| `nameExtractor.js` | Extract project name |
| `previewEngine.js` | Route to correct preview generator |
| `zipBuilder.js` | JSZip: build downloadable archive |
| `authPayment.js` | Token store for verified payments |
| `validateInput.js` | Input validation middleware |

## Data Flow

### Parse Flow
```
POST /parse
  Body: { input: "FILE: ...\nCODE:\n...\nEND" }
  → parseInput() → files[]
  → detectProjectType(files)
  → extractProjectName(files)
  Response: { files, errors, warnings, projectType, projectName }
```

### Build Flow
```
POST /build
  Body: { files[], projectName, transaction_id, smartMode }
  Middleware: requirePayment(transaction_id)
  → runSmartMode() (optional)
  → buildZip(files, projectName)
  → consumePayment(transaction_id)
  Response: binary ZIP stream
```

### Payment Flow
```
Frontend: FlutterwaveCheckout SDK
  → callback(response)
    → POST /verify-payment { transaction_id, tx_ref }
    → FLW API: GET /transactions/:id/verify
    → markPaymentVerified(transaction_id)
    Response: { verified: true }
  → POST /build (with transaction_id)
```

## Environment Variables

| Variable | Description |
|----------|-------------|
| `PORT` | Backend server port (default: 5000) |
| `NODE_ENV` | development / production |
| `FRONTEND_URL` | CORS whitelist |
| `FLW_PUBLIC_KEY` | Flutterwave public key |
| `FLW_SECRET_KEY` | Flutterwave secret key |
| `PAYMENT_AMOUNT` | Price in NGN (default: 500) |
| `PAYMENT_CURRENCY` | Currency code (default: NGN) |
| `PAYMENT_MODE` | "demo" skips verification |
| `VITE_API_URL` | Backend URL for frontend |
| `VITE_FLUTTERWAVE_PUBLIC_KEY` | FLW public key for frontend |
