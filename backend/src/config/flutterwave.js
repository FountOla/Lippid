/**
 * Flutterwave Configuration
 * All values loaded from environment variables
 */

export const FLUTTERWAVE_CONFIG = {
  publicKey: process.env.FLW_PUBLIC_KEY || 'FLWPUBK_TEST-your-public-key-here',
  secretKey: process.env.FLW_SECRET_KEY || 'FLWSECK_TEST-your-secret-key-here',
  encryptionKey: process.env.FLW_ENCRYPTION_KEY || '',
  amount: Number(process.env.PAYMENT_AMOUNT) || 19.99,
  currency: process.env.PAYMENT_CURRENCY || 'USD',
  redirectUrl: process.env.PAYMENT_REDIRECT_URL || 'http://localhost:5173',
  title: 'Lippid Smart Builder',
  description: 'Download your project ZIP',
  logo: process.env.PAYMENT_LOGO_URL || 'https://lippid.app/favicon.svg',
}

/**
 * Validate config on startup
 */
export function validateFlutterwaveConfig() {
  const { secretKey, publicKey } = FLUTTERWAVE_CONFIG

  if (!secretKey || secretKey.includes('your-secret-key')) {
    console.warn('[Flutterwave] ⚠ Secret key not configured — running in DEMO mode')
    return false
  }

  if (!publicKey || publicKey.includes('your-public-key')) {
    console.warn('[Flutterwave] ⚠ Public key not configured')
    return false
  }

  console.log('[Flutterwave] ✓ Keys configured')
  return true
}
