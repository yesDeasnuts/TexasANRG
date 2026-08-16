import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth, requirePermission('view_radio'));

// Public STUN only — no TURN relay. Works for most direct/home-network
// connections; a strict NAT/firewall on either end can prevent the call
// from connecting. Set TURN_SERVER_URL/USERNAME/CREDENTIAL to add one.
function iceServers() {
  const servers = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (process.env.TURN_SERVER_URL) {
    servers.push({
      urls: [process.env.TURN_SERVER_URL],
      username: process.env.TURN_SERVER_USERNAME,
      credential: process.env.TURN_SERVER_CREDENTIAL,
    });
  }
  return servers;
}

router.get('/channels', (_req, res) => {
  const channels = db.prepare('SELECT * FROM radio_channels WHERE active = 1 ORDER BY sort_order, name').all();
  res.json({ channels, iceServers: iceServers() });
});

export default router;
