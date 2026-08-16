/**
 * Production safety rails. Kept dependency-free on purpose — everything here is
 * a few lines of Express middleware rather than another package to keep patched.
 */

const isProd = () => process.env.NODE_ENV === 'production';

/**
 * A misconfigured JWT_SECRET in production means anyone can mint an admin token.
 * Fail loudly at boot rather than quietly serving a forgeable session.
 */
export function assertProductionConfig() {
  if (!isProd()) return;

  const problems = [];
  const secret = process.env.JWT_SECRET;

  if (!secret || secret === 'dev-only-secret-change-me' || secret === 'replace-with-a-long-random-string') {
    problems.push('JWT_SECRET is unset or still the placeholder value.');
  } else if (secret.length < 32) {
    problems.push('JWT_SECRET is shorter than 32 characters.');
  }

  if (problems.length) {
    console.error('\nRefusing to start in production:\n');
    for (const p of problems) console.error(`  • ${p}`);
    console.error('\nGenerate one with:  node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"\n');
    process.exit(1);
  }

  if (!process.env.CORS_ORIGIN) {
    console.warn('CORS_ORIGIN is unset — the API will reflect any origin. Set it to your domain.');
  }
}

/** Conservative security headers. No CSP nonce machinery needed: the SPA has no inline scripts. */
export function securityHeaders(_req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  // microphone=(self) is required for the radio's push-to-talk (getUserMedia);
  // camera/geolocation stay disabled — nothing in the app uses them.
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(self), camera=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "img-src 'self' data: blob: https://*.googleusercontent.com",
      "style-src 'self' 'unsafe-inline'", // React inline style props
      "font-src 'self'", // Archivo is self-hosted from /fonts — no external font CDN
      "script-src 'self' https://accounts.google.com/gsi/client",
      "connect-src 'self' https://accounts.google.com wss: ws:",
      "frame-src https://accounts.google.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ')
  );
  if (isProd()) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
}

/**
 * Fixed-window rate limiter, in memory. Sized for a community platform running
 * as a single instance; if you ever scale to multiple instances, move this to
 * Redis or let the platform's edge handle it.
 */
export function rateLimit({ windowMs = 15 * 60_000, max = 20, message = 'Too many attempts. Try again shortly.' } = {}) {
  const hits = new Map();

  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.reset <= now) hits.delete(key);
  }, windowMs).unref();

  return (req, res, next) => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);

    if (!entry || entry.reset <= now) {
      entry = { count: 0, reset: now + windowMs };
      hits.set(key, entry);
    }
    entry.count++;

    res.setHeader('RateLimit-Limit', max);
    res.setHeader('RateLimit-Remaining', Math.max(0, max - entry.count));
    res.setHeader('RateLimit-Reset', Math.ceil((entry.reset - now) / 1000));

    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.reset - now) / 1000));
      return res.status(429).json({ error: message });
    }
    next();
  };
}
