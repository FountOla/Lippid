import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import parseRoute from './routes/parse.route.js'
import previewRoute from './routes/preview.route.js'
import buildRoute from './routes/build.route.js'
import paymentRoute from './routes/payment.route.js'
import statsRoute from './routes/stats.route.js'

const app = express()

// ─── Security ────────────────────────────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
}))

// ─── CORS ─────────────────────────────────────────────────────────────────────
// CORS — accepts origins from FRONTEND_URL env var (supports comma-separated list)
// e.g. FRONTEND_URL=https://lippid.onrender.com,http://localhost:5173
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',').map(s => s.trim()).filter(Boolean)

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (Postman, curl, server-to-server)
    if (!origin) return callback(null, true)
    if (allowedOrigins.includes(origin)) return callback(null, true)
    // In development allow all origins
    if (process.env.NODE_ENV !== 'production') return callback(null, true)
    callback(new Error('CORS: origin not allowed — add to FRONTEND_URL env var'))
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Transaction-Id'],
  credentials: true,
}))

// ─── Body Parsing ─────────────────────────────────────────────────────────────
// Webhook route needs raw body for Flutterwave signature verification
// All other routes use standard JSON parsing
app.use((req, res, next) => {
  if (req.path === '/payment/webhook') {
    express.raw({ type: 'application/json', limit: '1mb' })(req, res, (err) => {
      if (err) return next(err)
      if (req.body instanceof Buffer) {
        try { req.body = JSON.parse(req.body.toString()) } catch { req.body = {} }
      }
      next()
    })
  } else {
    express.json({ limit: '5mb' })(req, res, next)
  }
})
app.use(express.urlencoded({ extended: true, limit: '5mb' }))

// ─── Global Rate Limit ────────────────────────────────────────────────────────
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 150,
  message: { error: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
})
app.use(globalLimiter)

// ─── Request Logger ───────────────────────────────────────────────────────────
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`)
  next()
})

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/parse', parseRoute)
app.use('/preview', previewRoute)
app.use('/build', buildRoute)
app.use('/payment', paymentRoute)   // /payment/initiate  /payment/verify  /payment/status/:txRef
app.use('/stats', statsRoute)       // /stats

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'lippid-api', version: '1.1.0', ts: Date.now() })
})

// ─── 404 ──────────────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' })
})

// ─── Error Handler ────────────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error('[Error]', err.message)
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  })
})

export default app
