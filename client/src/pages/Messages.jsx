import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast, Empty, Avatar, SearchSelect, fmtDateTime } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

export default function Messages() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [conversations, setConversations] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [peer, setPeer] = useState(null);
  const [thread, setThread] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const wsRef = useRef(null);
  const listRef = useRef(null);
  const activePeerId = id ? Number(id) : null;

  const loadConversations = useCallback(async () => {
    try {
      const res = await api.get('/messages/conversations');
      setConversations(res.conversations);
    } catch (e) { toast.error('Could not load messages', e.message); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { loadConversations(); }, [loadConversations]);
  useEffect(() => {
    api.get('/messages/users').then((res) => setDirectory(res.users)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!activePeerId) { setPeer(null); setThread([]); return; }
    api.get(`/messages/${activePeerId}`)
      .then((res) => { setPeer(res.peer); setThread(res.messages); loadConversations(); })
      .catch((e) => toast.error('Could not open conversation', e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePeerId]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [thread]);

  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/messages?token=${encodeURIComponent(getToken())}`);
    wsRef.current = ws;
    ws.onmessage = (evt) => {
      let msg;
      try { msg = JSON.parse(evt.data); } catch { return; }
      if (msg.type !== 'message') return;
      const m = msg.message;
      const otherParty = m.sender_id === user.id ? m.recipient_id : m.sender_id;
      if (otherParty === activePeerId) setThread((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
      loadConversations();
    };
    return () => ws.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePeerId]);

  const send = async (e) => {
    e.preventDefault();
    const content = input.trim();
    if (!content || !activePeerId || sending) return;
    setInput('');
    setSending(true);
    try {
      const res = await api.post(`/messages/${activePeerId}`, { content });
      setThread((list) => (list.some((x) => x.id === res.message.id) ? list : [...list, res.message]));
      loadConversations();
    } catch (e) {
      toast.error('Could not send message', e.message);
    } finally {
      setSending(false);
    }
  };

  const directoryOptions = useMemo(
    () => directory.map((u) => ({
      value: u.id, label: `${u.rank ? u.rank + ' ' : ''}${u.name}`, sub: u.callsign, image: u.avatar_url,
    })),
    [directory]
  );

  return (
    <div className="messages-layout">
      <section className="card messages-list">
        <div className="card__head">
          <div>
            <h2>Messages</h2>
            <p>Direct messages between personnel.</p>
          </div>
          <button className="btn btn--primary btn--sm" onClick={() => setShowNew(true)}>
            {Icon.plus({ width: 14, height: 14 })} New
          </button>
        </div>
        <div className="card__body" style={{ padding: '0 0 12px' }}>
          {showNew ? (
            <div style={{ padding: '0 18px 12px' }}>
              <SearchSelect
                options={directoryOptions}
                value=""
                placeholder="Start a conversation with…"
                onChange={(v) => { setShowNew(false); navigate(`/messages/${v}`); }}
              />
            </div>
          ) : null}
          <div className="dmlist">
            {conversations.map((c) => (
              <button
                key={c.peer.id}
                className={`dmitem ${activePeerId === c.peer.id ? 'is-active' : ''}`}
                onClick={() => navigate(`/messages/${c.peer.id}`)}
              >
                <Avatar user={c.peer} size="avatar--sm" />
                <div className="dmitem__body">
                  <div className="dmitem__name">{c.peer.rank ? `${c.peer.rank} ` : ''}{c.peer.name}</div>
                  <div className="dmitem__preview">{c.last?.sender_id === user.id ? 'You: ' : ''}{c.last?.content}</div>
                </div>
                {c.unread ? <span className="pill pill--green">{c.unread}</span> : null}
              </button>
            ))}
            {conversations.length === 0 ? <Empty>No conversations yet</Empty> : null}
          </div>
        </div>
      </section>

      <section className="card messages-thread">
        {!peer ? (
          <div className="card__body"><Empty>Select a conversation or start a new one</Empty></div>
        ) : (
          <>
            <div className="card__head">
              <div className="hstack">
                <Avatar user={peer} size="avatar--sm" />
                <div>
                  <div style={{ fontWeight: 600 }}>{peer.rank ? `${peer.rank} ` : ''}{peer.name}</div>
                  <div className="faint">{peer.callsign || peer.position || ''}</div>
                </div>
              </div>
            </div>
            <div className="dmthread" ref={listRef}>
              {thread.map((m) => (
                <div key={m.id} className={`chatbubble ${m.sender_id === user.id ? 'chatbubble--user' : 'chatbubble--assistant'}`}>
                  {m.content}
                  <div className="dmbubble__time">{fmtDateTime(m.created_at)}</div>
                </div>
              ))}
              {thread.length === 0 ? <Empty>No messages yet — say hello</Empty> : null}
            </div>
            <form className="chatwidget__foot" onSubmit={send}>
              <input className="input" placeholder="Type a message…" value={input} onChange={(e) => setInput(e.target.value)} disabled={sending} />
              <button className="btn btn--primary" disabled={sending || !input.trim()}>Send</button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
