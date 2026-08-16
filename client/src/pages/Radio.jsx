import { useEffect, useRef, useState } from 'react';
import { api, getToken } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast, Empty } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

const ECHO_DELAY_SEC = 0.5;
const ECHO_FEEDBACK = 0.35;
const BASE_TITLE = typeof document !== 'undefined' ? document.title : 'TexasARNG.com';
const PTT_KEY_STORAGE = 'texasarng.radio.pttKey';
// If the per-channel signaling socket dies (idle-timeout, network drop while
// minimized) and comes back within this many tries, rejoin transparently
// instead of leaving the user silently "transmitting" into a dead channel.
const RECONNECT_DELAY_MS = 2000;
const MAX_RECONNECT_ATTEMPTS = 6;

/** Prettifies a KeyboardEvent.code for display, e.g. "Space" -> "SPACE", "KeyF" -> "F". */
function keyLabel(code) {
  if (!code) return '—';
  if (code === 'Space') return 'SPACE';
  if (/^Digit[0-9]$/.test(code)) return code.replace('Digit', '');
  if (/^Key[A-Z]$/.test(code)) return code.replace('Key', '');
  if (code.startsWith('Arrow')) return code.replace('Arrow', '').toUpperCase();
  if (code.startsWith('Control')) return 'CTRL';
  if (code.startsWith('Shift')) return 'SHIFT';
  if (code.startsWith('Alt')) return 'ALT';
  if (code.startsWith('Meta')) return 'META';
  const SYMBOLS = {
    Backquote: '`', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
    Backslash: '\\', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
    CapsLock: 'CAPS', Tab: 'TAB', Enter: 'ENTER',
  };
  return SYMBOLS[code] || code.toUpperCase();
}

/** Each net gets its own color — semantic where the name gives a hint, otherwise a rotating palette. */
const RADIO_PALETTE = ['#3b82f6', '#a78bfa', '#2dd4bf', '#eab308', '#22c55e', '#fb923c'];
function channelColor(channel, index) {
  if (channel.is_echo) return '#94a3b8';
  const n = channel.name.toLowerCase();
  if (n.includes('command')) return '#eab308';
  if (n.includes('dispatch')) return '#3b82f6';
  if (n.includes('tac 1') || n.includes('tac1')) return '#2dd4bf';
  if (n.includes('tac 2') || n.includes('tac2')) return '#a78bfa';
  if (n.includes('ems') || n.includes('medic')) return '#22c55e';
  if (n.includes('fire')) return '#fb923c';
  return RADIO_PALETTE[index % RADIO_PALETTE.length];
}

function playTone(freq, duration = 0.07) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.16, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
    osc.onended = () => ctx.close();
  } catch { /* audio not available — non-fatal */ }
}

/** Builds a standing delay/feedback graph fed by `track`; silent until the track is enabled. */
function buildEchoGraph(track) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const source = ctx.createMediaStreamSource(new MediaStream([track]));
  const delay = ctx.createDelay(3.0);
  delay.delayTime.value = ECHO_DELAY_SEC;
  const feedback = ctx.createGain();
  feedback.gain.value = ECHO_FEEDBACK;
  source.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(ctx.destination);
  return ctx;
}

export default function Radio() {
  const { user } = useAuth();
  const toast = useToast();

  const [channels, setChannels] = useState([]);
  const [iceServers, setIceServers] = useState([]);
  const [lobby, setLobby] = useState({});           // channelId -> members[] (who's on, before you join)
  const [joinedIds, setJoinedIds] = useState([]);
  const [primaryId, setPrimaryId] = useState(null);  // which joined channel Space transmits on
  const [presence, setPresence] = useState({});      // channelId -> members[] (once joined)
  const [transmitting, setTransmitting] = useState({}); // channelId -> bool
  const [connectingIds, setConnectingIds] = useState([]);
  const [reconnectingIds, setReconnectingIds] = useState([]);
  const [micError, setMicError] = useState('');
  const [pttKey, setPttKey] = useState(() => {
    try { return localStorage.getItem(PTT_KEY_STORAGE) || 'Space'; } catch { return 'Space'; }
  });
  const [rebinding, setRebinding] = useState(false);

  const masterStreamRef = useRef(null);
  const runtimeRef = useRef(new Map()); // channelId -> { channel, ws, peers, audioEls, localStream, cloneTrack, echoCtx, selfId }
  const lobbyWsRef = useRef(null);
  const iceServersRef = useRef([]);
  useEffect(() => { iceServersRef.current = iceServers; }, [iceServers]);

  useEffect(() => {
    api.get('/radio/channels')
      .then((res) => { setChannels(res.channels || []); setIceServers(res.iceServers || []); })
      .catch((e) => toast.error('Could not load radio channels', e.message));

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const lobbyWs = new WebSocket(`${proto}//${window.location.host}/ws/radio-lobby?token=${encodeURIComponent(getToken())}`);
    lobbyWsRef.current = lobbyWs;
    lobbyWs.onmessage = (evt) => {
      let msg;
      try { msg = JSON.parse(evt.data); } catch { return; }
      if (msg.type === 'lobby') setLobby(msg.channels || {});
    };

    return () => {
      lobbyWs.close();
      for (const id of [...runtimeRef.current.keys()]) teardownChannel(id);
      masterStreamRef.current?.getTracks().forEach((t) => t.stop());
      masterStreamRef.current = null;
      document.title = BASE_TITLE;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the browser tab title honest about live-mic state, even if the user tabs away.
  useEffect(() => {
    const anyLive = Object.values(transmitting).some(Boolean);
    document.title = anyLive ? `[ON AIR] ${BASE_TITLE}` : BASE_TITLE;
  }, [transmitting]);

  // If the primary channel is left, promote another joined channel automatically.
  useEffect(() => {
    if (primaryId != null && !joinedIds.includes(primaryId)) setPrimaryId(joinedIds[0] ?? null);
  }, [joinedIds, primaryId]);

  const ensureMasterStream = async () => {
    if (masterStreamRef.current) return masterStreamRef.current;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getAudioTracks().forEach((t) => { t.enabled = false; });
    masterStreamRef.current = stream;
    return stream;
  };

  const removeRemoteAudio = (channelId, peerId) => {
    const rt = runtimeRef.current.get(channelId);
    const audio = rt?.audioEls.get(peerId);
    if (audio) { audio.pause(); audio.srcObject = null; audio.remove(); rt.audioEls.delete(peerId); }
  };

  const attachRemoteAudio = (channelId, peerId, stream) => {
    const rt = runtimeRef.current.get(channelId);
    if (!rt) return;
    let audio = rt.audioEls.get(peerId);
    if (!audio) {
      audio = document.createElement('audio');
      audio.autoplay = true;
      audio.style.display = 'none';
      document.body.appendChild(audio);
      rt.audioEls.set(peerId, audio);
    }
    audio.srcObject = stream;
  };

  const sendSignal = (channelId, to, data) => {
    const rt = runtimeRef.current.get(channelId);
    if (rt?.ws?.readyState === WebSocket.OPEN) rt.ws.send(JSON.stringify({ type: 'signal', to, data }));
  };

  const createPeer = (channelId, peerId) => {
    const rt = runtimeRef.current.get(channelId);
    const pc = new RTCPeerConnection({ iceServers: iceServersRef.current.length ? iceServersRef.current : undefined });
    rt.peers.set(peerId, pc);
    if (rt.cloneTrack) pc.addTrack(rt.cloneTrack, rt.localStream);
    pc.onicecandidate = (e) => { if (e.candidate) sendSignal(channelId, peerId, { kind: 'ice', candidate: e.candidate }); };
    pc.ontrack = (e) => attachRemoteAudio(channelId, peerId, e.streams[0]);
    return pc;
  };

  const initiateOffer = async (channelId, peerId) => {
    const pc = createPeer(channelId, peerId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    sendSignal(channelId, peerId, { kind: 'offer', sdp: pc.localDescription });
  };

  const reconcilePeers = (channelId, memberList, selfId) => {
    const rt = runtimeRef.current.get(channelId);
    if (!rt) return;
    const ids = new Set(memberList.map((m) => m.id).filter((id) => id !== selfId));
    for (const [id, pc] of rt.peers) {
      if (!ids.has(id)) { pc.close(); rt.peers.delete(id); removeRemoteAudio(channelId, id); }
    }
    for (const id of ids) {
      if (!rt.peers.has(id) && selfId != null && selfId < id) initiateOffer(channelId, id);
    }
  };

  const handleSignal = async (channelId, fromId, data) => {
    const rt = runtimeRef.current.get(channelId);
    if (!rt) return;
    if (data.kind === 'offer') {
      const pc = rt.peers.get(fromId) || createPeer(channelId, fromId);
      await pc.setRemoteDescription(data.sdp);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendSignal(channelId, fromId, { kind: 'answer', sdp: pc.localDescription });
    } else if (data.kind === 'answer') {
      const pc = rt.peers.get(fromId);
      if (pc) await pc.setRemoteDescription(data.sdp);
    } else if (data.kind === 'ice') {
      const pc = rt.peers.get(fromId);
      if (pc && data.candidate) { try { await pc.addIceCandidate(data.candidate); } catch { /* stale candidate */ } }
    }
  };

  function teardownChannel(channelId) {
    const rt = runtimeRef.current.get(channelId);
    if (!rt) return;
    rt.intentionalClose = true;
    try { rt.ws?.send(JSON.stringify({ type: 'leave' })); } catch { /* socket already gone */ }
    rt.ws?.close();
    for (const [, pc] of rt.peers) pc.close();
    for (const id of [...rt.audioEls.keys()]) removeRemoteAudio(channelId, id);
    rt.cloneTrack?.stop();
    if (rt.echoCtx) rt.echoCtx.close().catch(() => {});
    runtimeRef.current.delete(channelId);
    setReconnectingIds((ids) => ids.filter((id) => id !== channelId));
  }

  // Opens (or re-opens) the per-channel signaling socket. Called once from
  // joinChannel and again from ws.onclose below whenever the connection dies
  // for a reason other than the user leaving — e.g. an idle-timeout or
  // network drop while the browser was minimized. Without this, the socket
  // just sits dead: the server notices, tells every other peer we're gone
  // (they hang up their WebRTC connection to us), and our own client never
  // finds out, so PTT looks like it's still working locally while nobody
  // can actually hear us.
  function connectRadioSocket(channel, rt) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/radio?token=${encodeURIComponent(getToken())}`);
    rt.ws = ws;

    ws.onopen = () => ws.send(JSON.stringify({ type: 'join', channelId: channel.id }));

    ws.onmessage = (evt) => {
      let msg;
      try { msg = JSON.parse(evt.data); } catch { return; }
      if (!runtimeRef.current.has(channel.id)) return;

      if (msg.type === 'joined') {
        rt.selfId = msg.selfId;
        rt.reconnectAttempts = 0;
        setReconnectingIds((ids) => ids.filter((id) => id !== channel.id));
        setJoinedIds((ids) => (ids.includes(channel.id) ? ids : [...ids, channel.id]));
        setPrimaryId((p) => p ?? channel.id);
        setPresence((p) => ({ ...p, [channel.id]: msg.members }));
        setConnectingIds((ids) => ids.filter((id) => id !== channel.id));
        if (!channel.is_echo) reconcilePeers(channel.id, msg.members, rt.selfId);
        // The server always starts a fresh join as not-transmitting — if we
        // were mid-transmission when the socket dropped, tell it we still are.
        if (rt.cloneTrack?.enabled && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ptt-start' }));
        }
      } else if (msg.type === 'presence') {
        setPresence((p) => ({ ...p, [channel.id]: msg.members }));
        if (!channel.is_echo) reconcilePeers(channel.id, msg.members, rt.selfId);
      } else if (msg.type === 'signal' && !channel.is_echo) {
        handleSignal(channel.id, msg.from, msg.data);
      }
    };

    ws.onerror = () => setConnectingIds((ids) => ids.filter((id) => id !== channel.id));

    ws.onclose = () => {
      if (rt.intentionalClose) return;
      if (!runtimeRef.current.has(channel.id)) return;

      // Every peer's server-side view already dropped us — our half of those
      // WebRTC connections is equally stale now. Clear them so the rejoin's
      // presence/reconcile pass rebuilds clean ones instead of piling up on
      // top of zombies.
      for (const [, pc] of rt.peers) pc.close();
      rt.peers.clear();
      for (const id of [...rt.audioEls.keys()]) removeRemoteAudio(channel.id, id);

      rt.reconnectAttempts = (rt.reconnectAttempts || 0) + 1;
      if (rt.reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
        setReconnectingIds((ids) => ids.filter((id) => id !== channel.id));
        toast.error('Radio connection lost', `Could not reconnect to ${channel.name}. Leave and rejoin, or sign in again if your session expired.`);
        return;
      }
      setReconnectingIds((ids) => (ids.includes(channel.id) ? ids : [...ids, channel.id]));
      setTimeout(() => {
        if (!rt.intentionalClose && runtimeRef.current.has(channel.id)) connectRadioSocket(channel, rt);
      }, RECONNECT_DELAY_MS);
    };
  }

  const joinChannel = async (channel) => {
    if (runtimeRef.current.has(channel.id) || connectingIds.includes(channel.id)) return;
    setConnectingIds((ids) => [...ids, channel.id]);
    setMicError('');

    let master = null;
    try {
      master = await ensureMasterStream();
    } catch {
      setMicError('Microphone access was denied or is unavailable. You can still view channels, but you cannot transmit.');
    }

    const cloneTrack = master ? master.getAudioTracks()[0]?.clone() : null;
    if (cloneTrack) cloneTrack.enabled = false;

    const rt = {
      channel,
      ws: null,
      peers: new Map(),
      audioEls: new Map(),
      localStream: cloneTrack ? new MediaStream([cloneTrack]) : null,
      cloneTrack,
      echoCtx: null,
      selfId: null,
      intentionalClose: false,
      reconnectAttempts: 0,
    };
    runtimeRef.current.set(channel.id, rt);
    if (channel.is_echo && cloneTrack) rt.echoCtx = buildEchoGraph(cloneTrack);

    connectRadioSocket(channel, rt);
  };

  const leaveChannel = (channelId) => {
    teardownChannel(channelId);
    setJoinedIds((ids) => ids.filter((id) => id !== channelId));
    setConnectingIds((ids) => ids.filter((id) => id !== channelId));
    setPresence((p) => { const n = { ...p }; delete n[channelId]; return n; });
    setTransmitting((t) => { const n = { ...t }; delete n[channelId]; return n; });
    if (runtimeRef.current.size === 0) {
      masterStreamRef.current?.getTracks().forEach((t) => t.stop());
      masterStreamRef.current = null;
    }
  };

  const toggleChannel = (channel) => {
    if (joinedIds.includes(channel.id)) leaveChannel(channel.id);
    else joinChannel(channel);
  };

  // Push-to-talk is click-to-toggle: press once to key up, press again (from
  // anywhere, even after tabbing away) to release. Space still works as a
  // press-and-hold shortcut for whichever channel is marked primary.
  const toggleTx = (channelId) => {
    const rt = runtimeRef.current.get(channelId);
    if (!rt?.cloneTrack) return;
    const next = !rt.cloneTrack.enabled;
    rt.cloneTrack.enabled = next;
    if (rt.ws?.readyState === WebSocket.OPEN) rt.ws.send(JSON.stringify({ type: next ? 'ptt-start' : 'ptt-end' }));
    setTransmitting((t) => ({ ...t, [channelId]: next }));
    playTone(next ? 880 : 440);
  };

  const setTx = (channelId, on) => {
    const rt = runtimeRef.current.get(channelId);
    if (!rt?.cloneTrack || rt.cloneTrack.enabled === on) return;
    rt.cloneTrack.enabled = on;
    if (rt.ws?.readyState === WebSocket.OPEN) rt.ws.send(JSON.stringify({ type: on ? 'ptt-start' : 'ptt-end' }));
    setTransmitting((t) => ({ ...t, [channelId]: on }));
    playTone(on ? 880 : 440);
  };

  const startRebind = () => setRebinding(true);
  const cancelRebind = () => setRebinding(false);

  // The configurable pttKey holds-to-talk on the primary channel; digits 1–9
  // hold-to-talk on that numbered joined channel (matching the order they
  // appear in "My Channels" below) — so you can key a specific net without a
  // mouse. While `rebinding`, the next key pressed becomes the new pttKey.
  useEffect(() => {
    const isTypingTarget = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
    const channelForKey = (e) => {
      if (e.code === pttKey) return primaryId;
      const match = /^Digit([1-9])$/.exec(e.code);
      return match ? joinedIds[Number(match[1]) - 1] ?? null : undefined;
    };
    const onKeyDown = (e) => {
      if (rebinding) {
        e.preventDefault();
        if (e.code === 'Escape') { setRebinding(false); return; }
        setPttKey(e.code);
        try { localStorage.setItem(PTT_KEY_STORAGE, e.code); } catch { /* storage unavailable — non-fatal */ }
        setRebinding(false);
        const overlaps = /^Digit[1-9]$/.test(e.code);
        toast.success(
          'Push-to-talk key updated',
          overlaps ? `${keyLabel(e.code)} — heads up, this overlaps a numbered channel hotkey.` : keyLabel(e.code)
        );
        return;
      }
      if (isTypingTarget(e.target) || e.repeat) return;
      const channelId = channelForKey(e);
      if (channelId === undefined || channelId == null) return;
      e.preventDefault();
      setTx(channelId, true);
    };
    const onKeyUp = (e) => {
      if (rebinding || isTypingTarget(e.target)) return;
      const channelId = channelForKey(e);
      if (channelId === undefined || channelId == null) return;
      setTx(channelId, false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryId, joinedIds, pttKey, rebinding]);

  return (
    <div className="page-grid">
      <section className="card">
        <div className="card__head" style={{ display: 'block' }}>
          <h2>Radio</h2>
          <p>
            Join as many nets as you need. <strong>Click</strong> a channel's push-to-talk button to key up — it
            keeps transmitting even after you switch tabs or minimize the browser, until you click it again to
            release.
          </p>
          <p className="faint" style={{ margin: '4px 0 0' }}>
            {keyLabel(pttKey)} (primary channel) and number keys 1–9 are hold-to-talk shortcuts for while this tab
            is focused — browsers block keyboard input on unfocused or minimized tabs, so holding a key stops
            working the moment you tab away. Click is the only method that keeps working in the background.
          </p>
          <div className="pttconfig">
            <span className="pttconfig__label">Push-to-talk key</span>
            <button className="btn btn--sm" onClick={rebinding ? cancelRebind : startRebind}>
              {rebinding ? 'Press any key… (Esc to cancel)' : keyLabel(pttKey)}
            </button>
          </div>
        </div>
        <div className="card__body">
          <div className="radiochannels">
            {channels.map((c, i) => {
              const onChannel = lobby[c.id] || [];
              const joined = joinedIds.includes(c.id);
              const color = channelColor(c, i);
              return (
                <button
                  key={c.id}
                  className={`radiochannel ${joined ? 'is-active' : ''}`}
                  onClick={() => toggleChannel(c)}
                  disabled={connectingIds.includes(c.id)}
                  style={{ borderLeft: `3px solid ${color}` }}
                >
                  <span className="radiochannel__icon" style={{ color }}>{(c.is_echo ? Icon.mic : Icon.radio)({ width: 18, height: 18 })}</span>
                  <span className="radiochannel__body">
                    <span className="radiochannel__name">{c.name} {c.is_echo ? <span className="pill pill--gold" style={{ marginLeft: 6 }}>TEST</span> : null}</span>
                    <span className="radiochannel__desc">{c.description}</span>
                    {onChannel.length ? (
                      <span className="radiochannel__onair">
                        {onChannel.length} on channel — {onChannel.map((m) => m.callsign || m.name).join(', ')}
                      </span>
                    ) : null}
                  </span>
                  {joined ? <span className="pill pill--green">Joined</span> : null}
                </button>
              );
            })}
          </div>
          {channels.length === 0 ? <Empty>No radio channels configured</Empty> : null}
        </div>
      </section>

      <div className="vstack" style={{ gap: 18 }}>
        <section className="card">
          <div className="card__head" style={{ display: 'block' }}>
            <h3>My Channels</h3>
            <p>{joinedIds.length ? `Joined to ${joinedIds.length} channel${joinedIds.length > 1 ? 's' : ''}.` : 'Select a channel from the left to join it.'}</p>
          </div>
          <div className="card__body">
            {micError ? <div className="pill pill--red" style={{ marginBottom: 12 }}>{micError}</div> : null}

            {joinedIds.length === 0 ? (
              <Empty>No channels joined</Empty>
            ) : (
              <div className="radiojoined">
                {joinedIds.map((id, index) => {
                  const channelIdx = channels.findIndex((c) => c.id === id);
                  const channel = channels[channelIdx];
                  if (!channel) return null;
                  const members = presence[id] || [];
                  const isTx = !!transmitting[id];
                  const isPrimary = primaryId === id;
                  const hotkey = index < 9 ? String(index + 1) : null;
                  // The primary channel actually transmits on the configured pttKey (not
                  // its join-order digit) — show that on the button so the hint is accurate.
                  const keyHint = isPrimary ? keyLabel(pttKey) : hotkey;
                  const color = channelColor(channel, channelIdx);
                  const isReconnecting = reconnectingIds.includes(id);
                  return (
                    <div className="radiopanel" key={id} style={{ borderLeft: `3px solid ${color}` }}>
                      <div className="radiopanel__head">
                        {hotkey ? <span className="radiopanel__hotkey" style={{ borderColor: color, color }} title={`Hold ${hotkey} to talk`}>{hotkey}</span> : null}
                        <span className="radiopanel__name">
                          {channel.name}
                          {channel.is_echo ? <span className="pill pill--gold" style={{ marginLeft: 6 }}>TEST</span> : null}
                        </span>
                        {isReconnecting ? (
                          <span className="pill pill--red" title="Connection dropped — rejoining automatically">Reconnecting…</span>
                        ) : null}
                        {isPrimary ? (
                          <span className="pill pill--gold" title={`${keyLabel(pttKey)} transmits on this channel`}>Primary</span>
                        ) : (
                          <button className="btn btn--sm" onClick={() => setPrimaryId(id)}>Make primary</button>
                        )}
                        <button className="btn btn--sm btn--danger" onClick={() => leaveChannel(id)}>Leave</button>
                      </div>

                      {channel.is_echo ? (
                        <p className="faint" style={{ margin: '0 0 10px' }}>
                          Press to key up — you'll hear your own voice echoed back a moment later. Use headphones to avoid feedback.
                        </p>
                      ) : null}

                      <button
                        className={`ptt ${isTx ? 'is-active' : ''}`}
                        onClick={() => toggleTx(id)}
                        disabled={!!micError}
                      >
                        {Icon.mic({ width: 20, height: 20 })}
                        {isTx
                          ? 'TRANSMITTING — CLICK TO STOP'
                          : `CLICK TO TALK${keyHint ? ` (or hold ${keyHint})` : ''}`}
                      </button>

                      {!channel.is_echo ? (
                        <div className="radiomembers">
                          {members.map((m) => (
                            <div className="radiomember" key={m.id}>
                              <span className={`dot ${m.transmitting ? 'dot--green' : 'dot--gray'}`} />
                              <span className="radiomember__name">
                                {m.rank ? `${m.rank} ` : ''}{m.name}{m.id === user?.id ? ' (you)' : ''}
                              </span>
                              {m.callsign ? <span className="faint">{m.callsign}</span> : null}
                              {m.transmitting ? <span className="pill pill--green">On air</span> : null}
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <p className="faint" style={{ padding: '0 4px' }}>
          Voice runs peer-to-peer over WebRTC using public STUN servers. It works for most connections;
          a very restrictive NAT or firewall on one end can occasionally prevent a call from connecting.
        </p>
      </div>
    </div>
  );
}
