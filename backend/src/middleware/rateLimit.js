import { rateLimit } from 'express-rate-limit'

export const parseLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30,
  message: { error: 'Too many parse requests. Please slow down.' },
  standardHeaders: true,
  legacyHeaders: false,
})

export const buildLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20,
  message: { error: 'Too many build requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
})

export const paymentLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { error: 'Too many payment verification attempts.' },
  standardHeaders: true,
  legacyHeaders: false,
})

export const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,  // Flutterwave may send multiple events per minute
  message: { error: 'Too many webhook requests.' },
  standardHeaders: true,
  legacyHeaders: false,
})
