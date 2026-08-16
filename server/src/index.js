import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { UPLOAD_DIR } from './db.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import unitRoutes from './routes/units.js';
import badgeRoutes from './routes/badges.js';
import awardRoutes from './routes/awards.js';
import assignmentRoutes from './routes/assignments.js';
import adminRoutes from './routes/admin.js';
import cadRoutes from './routes/cad.js';
import radioRoutes from './routes/radio.js';
import messageRoutes from './routes/messages.js';
import rankRoutes from './routes/ranks.js';
import announcementRoutes from './routes/announcements.js';
import { uploadLimits } from './lib/upload.js';
import { assertProductionConfig, securityHeaders, rateLimit } from './middleware/security.js';
import { initRealtime } from './lib/realtime.js';

assertProductionConfig();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// Behind Fly / Render / Railway / a reverse proxy, so req.ip reflects the real
// client rather than the load balancer — the rate limiter depends on this.
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(securityHeaders);
app.use(cors({ origin: process.env.CORS_ORIGIN || true }));
app.use(express.json({ limit: '1mb' }));

app.use(
  '/uploads',
  express.static(UPLOAD_DIR, {
    maxAge: '7d',
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff'),
  })
);

app.get('/api/health', (_req, res) =>
  res.json({ ok: true, service: 'texasarng', uploadLimits })
);

// Brute-force protection on the unauthenticated write endpoints.
const authRateLimit = rateLimit({
  windowMs: 15 * 60_000,
  max: Number(process.env.LOGIN_RATE_LIMIT || 20),
  message: 'Too many sign-in attempts. Try again in a few minutes.',
});
app.use('/api/auth/login', authRateLimit);
app.use('/api/auth/google', authRateLimit);

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/units', unitRoutes);
app.use('/api/badges', badgeRoutes);
app.use('/api/awards', awardRoutes);
app.use('/api/assignments', assignmentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/cad', cadRoutes);
app.use('/api/radio', radioRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/ranks', rankRoutes);
app.use('/api/announcements', announcementRoutes);

// Serve the built SPA in production.
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^(?!\/api|\/uploads).*/, (_req, res) =>
    res.sendFile(path.join(clientDist, 'index.html'))
  );
}

app.use((err, _req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: `Image is too large (max ${uploadLimits.maxBytes / 1024 / 1024} MB)` });
  }
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

const PORT = process.env.PORT || 4000;
const HOST = process.env.HOST || '0.0.0.0'; // containers must bind all interfaces

const server = app.listen(PORT, HOST, () =>
  console.log(`TexasARNG API listening on http://${HOST}:${PORT} (${process.env.NODE_ENV || 'development'})`)
);
initRealtime(server);

// Platforms send SIGTERM on deploy; finish in-flight requests and close the DB
// cleanly so SQLite's WAL is checkpointed rather than left for recovery.
let shuttingDown = false;

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, shutting down…`);

    const finish = async () => {
      const { db } = await import('./db.js');
      try {
        db.pragma('wal_checkpoint(TRUNCATE)');
        db.close();
      } catch { /* already closed */ }
      console.log('Database checkpointed and closed.');
      process.exit(0);
    };

    server.close(finish);

    // Stop accepting on idle keep-alive sockets straight away, then cut any
    // that are still open shortly after. Without this, browsers holding an idle
    // connection keep server.close() pending until the platform SIGKILLs us —
    // which skips the WAL checkpoint above.
    server.closeIdleConnections?.();
    setTimeout(() => server.closeAllConnections?.(), 5_000).unref();
    setTimeout(() => { console.error('Forced exit after shutdown timeout.'); process.exit(1); }, 15_000).unref();
  });
}
