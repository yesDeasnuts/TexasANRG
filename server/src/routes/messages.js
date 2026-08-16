import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { notifyUser } from '../lib/realtime.js';

const router = Router();
router.use(requireAuth);

const PEER_SELECT = 'SELECT id, name, rank, callsign, position, avatar_url FROM users WHERE id = ? AND active = 1';

/** Everyone you can start a conversation with. */
router.get('/users', (req, res) => {
  const users = db
    .prepare('SELECT id, name, rank, callsign, position, avatar_url FROM users WHERE active = 1 AND id != ? ORDER BY name')
    .all(req.user.id);
  res.json({ users });
});

/** Conversation list — one row per person you've exchanged messages with, newest first. */
router.get('/conversations', (req, res) => {
  const me = req.user.id;
  const peers = db
    .prepare(
      `SELECT CASE WHEN sender_id = ? THEN recipient_id ELSE sender_id END AS peer_id, MAX(created_at) AS last_at
         FROM direct_messages
        WHERE sender_id = ? OR recipient_id = ?
        GROUP BY peer_id
        ORDER BY last_at DESC`
    )
    .all(me, me, me);

  const lastMessage = db.prepare(
    `SELECT content, sender_id, created_at FROM direct_messages
      WHERE (sender_id = @me AND recipient_id = @peer) OR (sender_id = @peer AND recipient_id = @me)
      ORDER BY id DESC LIMIT 1`
  );
  const unreadCount = db.prepare(
    'SELECT COUNT(*) n FROM direct_messages WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL'
  );

  const conversations = peers
    .map((p) => {
      const peer = db.prepare(PEER_SELECT).get(p.peer_id);
      if (!peer) return null;
      return {
        peer,
        last: lastMessage.get({ me, peer: p.peer_id }),
        unread: unreadCount.get(p.peer_id, me).n,
      };
    })
    .filter(Boolean);

  res.json({ conversations });
});

/** Thread with one person — reading it marks their messages to you as read. */
router.get('/:userId', (req, res) => {
  const peerId = Number(req.params.userId);
  const peer = db.prepare(PEER_SELECT).get(peerId);
  if (!peer) return res.status(404).json({ error: 'User not found' });

  const messages = db
    .prepare(
      `SELECT id, sender_id, recipient_id, content, created_at, read_at FROM direct_messages
        WHERE (sender_id = @me AND recipient_id = @peer) OR (sender_id = @peer AND recipient_id = @me)
        ORDER BY id ASC LIMIT 300`
    )
    .all({ me: req.user.id, peer: peerId });

  db.prepare("UPDATE direct_messages SET read_at = datetime('now') WHERE recipient_id = ? AND sender_id = ? AND read_at IS NULL")
    .run(req.user.id, peerId);

  res.json({ peer, messages });
});

router.post('/:userId', (req, res) => {
  const peerId = Number(req.params.userId);
  if (peerId === req.user.id) return res.status(400).json({ error: "You can't message yourself" });

  const content = (req.body?.content || '').trim();
  if (!content) return res.status(400).json({ error: 'Message cannot be empty' });
  if (content.length > 2000) return res.status(400).json({ error: 'Message is too long (max 2000 characters)' });

  const peer = db.prepare(PEER_SELECT).get(peerId);
  if (!peer) return res.status(404).json({ error: 'User not found' });

  const info = db
    .prepare('INSERT INTO direct_messages (sender_id, recipient_id, content) VALUES (?, ?, ?)')
    .run(req.user.id, peerId, content);
  const message = db.prepare('SELECT id, sender_id, recipient_id, content, created_at, read_at FROM direct_messages WHERE id = ?')
    .get(info.lastInsertRowid);

  notifyUser(peerId, { type: 'message', message });
  notifyUser(req.user.id, { type: 'message', message }); // other open tabs of the sender stay in sync

  res.status(201).json({ message });
});

export default router;
