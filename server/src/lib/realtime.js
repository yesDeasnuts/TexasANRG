import { WebSocketServer } from 'ws';
import { verifyToken, loadUser } from './auth.js';

let wss;

/** Plain broadcast topics (currently just 'cad'). */
const rooms = new Map(); // topic -> Set<ws>

/** Radio presence: channelId -> Map<userId, { ws, user, transmitting }>. */
const radioMembers = new Map();

/** Sockets watching channel occupancy without having joined any channel. */
const lobbySockets = new Set();

/** Direct-message delivery: userId -> Set<ws> of that person's open Messages tabs. */
const directSockets = new Map();

export function initRealtime(server) {
  wss = new WebSocketServer({ noServer: true });

  // Dead-connection detection. Without this, a socket that dies silently
  // (idle-timeout on a proxy/PaaS, laptop sleep, network drop while the
  // browser is minimized) sits in every Map above forever — the server never
  // notices, never fires 'close', and the radio's presence/peer-teardown
  // logic never runs to clean it up. A ping every 25s that goes unanswered
  // for one full cycle gets the socket terminated (which does fire 'close'),
  // and doubles as a keepalive that resets any external idle-timeout counter.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, 25_000);
  heartbeat.unref();

  server.on('upgrade', (req, socket, head) => {
    let url;
    try {
      url = new URL(req.url, 'http://internal');
    } catch {
      socket.destroy();
      return;
    }
    if (!url.pathname.startsWith('/ws/')) {
      socket.destroy();
      return;
    }

    let user = null;
    try {
      const payload = verifyToken(url.searchParams.get('token') || '');
      user = loadUser(payload.sub);
    } catch {
      user = null;
    }
    if (!user || !user.active) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.user = user;
      ws.pathname = url.pathname;
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    if (ws.pathname === '/ws/cad') {
      addToRoom('cad', ws);
      ws.on('close', () => removeFromRoom('cad', ws));
      return;
    }
    if (ws.pathname === '/ws/radio') {
      handleRadioConnection(ws);
      return;
    }
    if (ws.pathname === '/ws/radio-lobby') {
      lobbySockets.add(ws);
      ws.send(JSON.stringify({ type: 'lobby', channels: lobbySnapshot() }));
      ws.on('close', () => lobbySockets.delete(ws));
      return;
    }
    if (ws.pathname === '/ws/messages') {
      if (!directSockets.has(ws.user.id)) directSockets.set(ws.user.id, new Set());
      directSockets.get(ws.user.id).add(ws);
      ws.on('close', () => {
        const set = directSockets.get(ws.user.id);
        set?.delete(ws);
        if (set && set.size === 0) directSockets.delete(ws.user.id);
      });
      return;
    }
    ws.close();
  });
}

function addToRoom(topic, ws) {
  if (!rooms.has(topic)) rooms.set(topic, new Set());
  rooms.get(topic).add(ws);
}

function removeFromRoom(topic, ws) {
  rooms.get(topic)?.delete(ws);
}

/** Deliver a JSON payload to every open Messages-page socket for one user. */
export function notifyUser(userId, payload) {
  const set = directSockets.get(userId);
  if (!set) return;
  const data = JSON.stringify(payload);
  for (const ws of set) {
    if (ws.readyState === ws.OPEN) ws.send(data);
  }
}

/** Send a JSON payload to every socket subscribed to a broadcast topic. */
export function broadcast(topic, payload) {
  const set = rooms.get(topic);
  if (!set) return;
  const data = JSON.stringify(payload);
  for (const ws of set) {
    if (ws.readyState === ws.OPEN) ws.send(data);
  }
}

/* ------------------------------------------------------------- radio ---- */

function presenceList(channelId) {
  const members = radioMembers.get(channelId);
  if (!members) return [];
  return [...members.values()].map(({ user, transmitting }) => ({
    id: user.id,
    name: user.name,
    rank: user.rank,
    callsign: user.callsign,
    transmitting: !!transmitting,
  }));
}

function broadcastPresence(channelId) {
  const members = radioMembers.get(channelId);
  if (!members) return;
  const data = JSON.stringify({ type: 'presence', channelId, members: presenceList(channelId) });
  for (const { ws } of members.values()) {
    if (ws.readyState === ws.OPEN) ws.send(data);
  }
}

/** Lightweight occupancy snapshot — who's on each channel, for people who haven't joined one yet. */
function lobbySnapshot() {
  const channels = {};
  for (const [channelId] of radioMembers) {
    channels[channelId] = presenceList(channelId).map(({ id, name, rank, callsign }) => ({ id, name, rank, callsign }));
  }
  return channels;
}

function broadcastLobby() {
  if (lobbySockets.size === 0) return;
  const data = JSON.stringify({ type: 'lobby', channels: lobbySnapshot() });
  for (const ws of lobbySockets) {
    if (ws.readyState === ws.OPEN) ws.send(data);
  }
}

function leaveChannel(ws) {
  if (ws.channelId == null) return;
  const channelId = ws.channelId;
  ws.channelId = null;
  const members = radioMembers.get(channelId);
  if (!members) return;
  members.delete(ws.user.id);
  if (members.size === 0) radioMembers.delete(channelId);
  broadcastPresence(channelId);
  broadcastLobby();
}

function handleRadioConnection(ws) {
  ws.channelId = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'join': {
        const channelId = Number(msg.channelId);
        if (!Number.isFinite(channelId)) return;
        leaveChannel(ws);
        ws.channelId = channelId;
        if (!radioMembers.has(channelId)) radioMembers.set(channelId, new Map());
        radioMembers.get(channelId).set(ws.user.id, { ws, user: ws.user, transmitting: false });
        ws.send(JSON.stringify({ type: 'joined', channelId, selfId: ws.user.id, members: presenceList(channelId) }));
        broadcastPresence(channelId);
        broadcastLobby();
        break;
      }
      case 'leave': {
        leaveChannel(ws);
        break;
      }
      case 'ptt-start':
      case 'ptt-end': {
        if (ws.channelId == null) return;
        const entry = radioMembers.get(ws.channelId)?.get(ws.user.id);
        if (entry) entry.transmitting = msg.type === 'ptt-start';
        broadcastPresence(ws.channelId);
        break;
      }
      case 'signal': {
        // Relay a WebRTC offer/answer/ICE candidate to one peer in the same channel.
        if (ws.channelId == null) return;
        const target = radioMembers.get(ws.channelId)?.get(Number(msg.to));
        if (target && target.ws.readyState === target.ws.OPEN) {
          target.ws.send(JSON.stringify({ type: 'signal', from: ws.user.id, data: msg.data }));
        }
        break;
      }
      default:
        break;
    }
  });

  ws.on('close', () => leaveChannel(ws));
}
