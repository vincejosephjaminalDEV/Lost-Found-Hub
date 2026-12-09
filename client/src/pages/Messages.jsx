import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, MessageSquare, Send, Pencil, Trash2, Check, X, Paperclip, ArrowDown } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { fmtDateTime } from '../utils';
import { Avatar, Empty, Loading, PageHeader } from '../components/ui';

const PAGE = 30;                       // messages fetched per page
const MAX_TEXT = 1000;
const MAX_IMAGE_MB = 5;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const EMPTY_THREAD = { convId: null, messages: [], hasMore: false, item: null };

// Merge message lists by id (no duplicates), oldest -> newest.
const mergeById = (...lists) => {
  const map = new Map();
  lists.flat().forEach((m) => map.set(m.id, m));
  return [...map.values()].sort((a, b) => a.id - b.id);
};

function MsgImage({ src, onOpen, onLoad }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div className="msg-img-missing">Image unavailable</div>;
  return (
    <img className="msg-img" src={src} alt="Attached photo" loading="lazy"
      onClick={() => onOpen(src)} onLoad={onLoad} onError={() => setFailed(true)} />
  );
}

export default function Messages() {
  const { user, toast } = useApp();
  const [params, setParams] = useSearchParams();
  const active = Number(params.get('c')) || null;

  const [convs, setConvs] = useState(null);
  const [thread, setThread] = useState(EMPTY_THREAD);
  const [loadingThread, setLoadingThread] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [showJump, setShowJump] = useState(false);

  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [composerError, setComposerError] = useState('');
  const [sending, setSending] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState('');
  const [lightbox, setLightbox] = useState(null);

  const activeRef = useRef(active);     // which conversation is open RIGHT NOW (guards late responses)
  const msgsEl = useRef(null);          // the scrollable message list
  const fileInput = useRef(null);
  const stick = useRef(true);           // is the user scrolled near the bottom?
  const scrollMode = useRef(null);      // 'bottom' | { keep: previousScrollHeight } | null
  const lastId = useRef(0);             // newest message id we have rendered
  activeRef.current = active;

  const loadConvs = useCallback(
    () => api.get('/conversations').then((d) => setConvs(d.conversations)).catch(() => {}), []);

  // Fetch the newest page. The first call for a conversation replaces the thread; later calls
  // (polling) are merged so older pages the user already loaded are kept.
  const loadLatest = useCallback(async (convId) => {
    const d = await api.get(`/conversations/${convId}/messages?limit=${PAGE}`);
    if (activeRef.current !== convId) return; // user switched chats while this was in flight: drop it
    setThread((prev) => {
      if (prev.convId !== convId) return { convId, messages: d.messages, hasMore: d.has_more, item: d.item };
      const first = d.messages.length ? d.messages[0].id : null;
      const last = d.messages.length ? d.messages[d.messages.length - 1].id : null;
      if (first === null) return { ...prev, messages: [], hasMore: false, item: d.item };
      const older = prev.messages.filter((m) => m.id < first);
      const newer = prev.messages.filter((m) => m.id > last); // e.g. a message we just sent
      const lastPrev = prev.messages.length ? prev.messages[prev.messages.length - 1].id : 0;
      if (d.has_more && lastPrev < first) { // we missed more than a page while away: restart from the newest page
        return { convId, messages: d.messages, hasMore: true, item: d.item };
      }
      return {
        convId, item: d.item,
        messages: [...older, ...d.messages, ...newer],
        hasMore: older.length ? prev.hasMore : d.has_more,
      };
    });
  }, []);

  // Conversation list: load + refresh every 10s.
  useEffect(() => {
    loadConvs();
    const t = setInterval(loadConvs, 10000);
    return () => clearInterval(t);
  }, [loadConvs, user.id]);

  // Open / switch conversation. Everything tied to the previous chat is reset first.
  useEffect(() => {
    setThread(EMPTY_THREAD);
    setShowJump(false);
    setEditingId(null);
    setText('');
    setFile(null);
    setComposerError('');
    stick.current = true;
    lastId.current = 0;
    if (!active) { setLoadingThread(false); return undefined; }
    scrollMode.current = 'bottom';
    setLoadingThread(true);
    let cancelled = false;
    const fail = (e) => {
      if (cancelled || activeRef.current !== active) return;
      toast(e.message, 'error');
      if (e.status === 404) setParams({});
    };
    loadLatest(active)
      .then(() => { if (!cancelled) { setLoadingThread(false); loadConvs(); } })
      .catch((e) => { setLoadingThread(false); fail(e); });
    const t = setInterval(() => loadLatest(active).catch(() => {}), 5000);
    return () => { cancelled = true; clearInterval(t); };
  }, [active, user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Scrolling: only the message list scrolls (never the page).
  useLayoutEffect(() => {
    const el = msgsEl.current;
    if (!el) return;
    const newest = thread.messages.length ? thread.messages[thread.messages.length - 1].id : 0;
    const gotNew = newest > lastId.current;
    // 'bottom' is only consumed once there are messages to show (an empty list must not use it up).
    if (scrollMode.current === 'bottom') { if (thread.messages.length) { el.scrollTop = el.scrollHeight; scrollMode.current = null; } }
    else if (scrollMode.current && scrollMode.current.keep !== undefined) {
      el.scrollTop = el.scrollHeight - scrollMode.current.keep; // keep the same message in view after prepending
      scrollMode.current = null;
    } else if (gotNew && lastId.current !== 0) {
      if (stick.current) el.scrollTop = el.scrollHeight;
      else setShowJump(true);
    }
    lastId.current = newest;
  }, [thread.messages]);

  const onScroll = () => {
    const el = msgsEl.current;
    if (!el) return;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
    if (stick.current) setShowJump(false);
  };
  const jumpToNewest = () => {
    const el = msgsEl.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setShowJump(false);
  };
  const onImageLoaded = () => { // late-loading images change the height; stay at the bottom if we were there
    if (stick.current && msgsEl.current) msgsEl.current.scrollTop = msgsEl.current.scrollHeight;
  };

  const loadOlder = async () => {
    if (loadingOlder || !thread.hasMore || !thread.messages.length) return;
    const convId = active;
    setLoadingOlder(true);
    try {
      const d = await api.get(`/conversations/${convId}/messages?limit=${PAGE}&before=${thread.messages[0].id}`);
      if (activeRef.current !== convId) return;
      scrollMode.current = { keep: msgsEl.current ? msgsEl.current.scrollHeight : 0 };
      setThread((prev) => (prev.convId !== convId ? prev
        : { ...prev, messages: mergeById(d.messages, prev.messages), hasMore: d.has_more }));
    } catch (e) { toast(e.message, 'error'); }
    finally { setLoadingOlder(false); }
  };

  // ----- image attachment preview -----
  useEffect(() => {
    if (!file) { setPreviewUrl(null); return undefined; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pickFile = (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = ''; // allows choosing the same file again
    if (!f) return;
    if (!IMAGE_TYPES.includes(f.type) || !IMAGE_EXT.test(f.name)) return setComposerError('Only JPG, JPEG, PNG or WEBP images are allowed.');
    if (f.size === 0) return setComposerError('That image file is empty.');
    if (f.size > MAX_IMAGE_MB * 1024 * 1024) return setComposerError(`Image must be ${MAX_IMAGE_MB}MB or smaller.`);
    setComposerError('');
    setFile(f); // choosing another image simply replaces the current one
  };
  const removeFile = () => { setFile(null); setComposerError(''); };

  // ----- send / edit / delete -----
  const send = async (e) => {
    e.preventDefault();
    const body = text.trim();
    if (sending || (!body && !file)) return;
    const convId = active;
    const form = new FormData();
    if (body) form.append('message', body);
    if (file) form.append('image', file);
    setSending(true);
    setComposerError('');
    try {
      const d = await api.postForm(`/conversations/${convId}/messages`, form);
      if (activeRef.current === convId) {
        scrollMode.current = 'bottom';
        stick.current = true;
        setThread((prev) => (prev.convId !== convId ? prev : { ...prev, messages: mergeById(prev.messages, [d.message]) }));
        setText('');
        setFile(null);
      }
      loadConvs();
    } catch (err) {
      setComposerError(err.message); // keep the text and image so the user can retry
    } finally { setSending(false); }
  };

  const beginEdit = (m) => { setEditingId(m.id); setEditText(m.message); };

  const saveEdit = async (m) => {
    const body = editText.trim();
    if (!body && !m.image_path) return toast('Message cannot be empty.', 'error');
    const convId = active;
    try {
      const d = await api.put(`/conversations/${convId}/messages/${m.id}`, { message: body });
      setThread((prev) => (prev.convId !== convId ? prev
        : { ...prev, messages: prev.messages.map((x) => (x.id === m.id ? d.message : x)) }));
      setEditingId(null);
      setEditText('');
      loadConvs();
    } catch (err) { toast(err.message, 'error'); }
  };

  const deleteMessage = async (id) => {
    if (!window.confirm('Delete this message?')) return;
    const convId = active;
    try {
      await api.del(`/conversations/${convId}/messages/${id}`);
      setThread((prev) => (prev.convId !== convId ? prev : { ...prev, messages: prev.messages.filter((x) => x.id !== id) }));
      loadConvs();
    } catch (err) { toast(err.message, 'error'); }
  };

  // Close the enlarged image with Escape.
  useEffect(() => {
    if (!lightbox) return undefined;
    const onKey = (e) => e.key === 'Escape' && setLightbox(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const current = convs?.find((c) => c.id === active);
  const ready = thread.convId === active; // never render another conversation's messages
  const messages = ready ? thread.messages : [];

  return (
    <>
      <PageHeader title="Messages" subtitle="Chat with finders and seekers about items." />
      {!convs ? <Loading /> : (
        <div className={`card chat ${active ? 'has-active' : ''}`}>
          <div className="conv-list">
            {convs.length === 0 && <Empty icon={MessageSquare} title="No conversations yet">Open an item and press "Contact Reporter" to start one.</Empty>}
            {convs.map((c) => (
              <button key={c.id} className={`conv ${c.id === active ? 'on' : ''}`} onClick={() => setParams({ c: c.id })}>
                <Avatar name={c.other_name} />
                <div className="txt"><strong>{c.other_name}</strong><span>Re: {c.item_name}</span><span>{c.last_message || 'No messages yet'}</span></div>
                {c.unread > 0 && <span className="badge red-solid" style={{ alignSelf: 'center' }}>{c.unread}</span>}
              </button>
            ))}
          </div>

          <div className="thread">
            {!active ? <Empty icon={MessageSquare} title="Select a conversation" /> : (
              <>
                <div className="thread-head">
                  <button className="icon-btn back-conv" onClick={() => setParams({})} aria-label="Back"><ArrowLeft size={18} /></button>
                  {current && <Avatar name={current.other_name} />}
                  <div style={{ minWidth: 0 }}>
                    <strong>{current?.other_name}</strong>
                    <div className="muted" style={{ fontSize: 13 }}>About: {ready && thread.item ? <Link to={`/items/${thread.item.id}`}>{thread.item.name}</Link> : (current?.item_name || '...')}</div>
                  </div>
                </div>

                <div className="msgs-wrap">
                  <div className="msgs" ref={msgsEl} onScroll={onScroll}>
                    {loadingThread && !ready && <p className="muted" style={{ textAlign: 'center' }}>Loading messages...</p>}
                    {ready && thread.hasMore && (
                      <button type="button" className="btn btn-outline btn-sm load-older" onClick={loadOlder} disabled={loadingOlder}>
                        {loadingOlder ? 'Loading...' : 'Load older messages'}
                      </button>
                    )}
                    {ready && messages.length === 0 && <p className="muted" style={{ textAlign: 'center' }}>Say hello! Please don't share passwords or sensitive IDs.</p>}
                    {messages.map((m) => {
                      const isMine = Number(m.sender_id) === Number(user.id);
                      return (
                        <div key={m.id} className={`msg ${isMine ? 'mine' : ''}`}>
                          <b style={{ fontSize: 12 }}>{isMine ? 'You' : m.sender_name}</b>
                          {m.image_path && <MsgImage src={m.image_path} onOpen={setLightbox} onLoad={onImageLoaded} />}
                          {editingId === m.id ? (
                            <div className="msg-edit">
                              <textarea value={editText} maxLength={MAX_TEXT} onChange={(e) => setEditText(e.target.value)} />
                              <div className="msg-tools">
                                <button type="button" className="icon-btn" onClick={() => saveEdit(m)} title="Save"><Check size={15} /></button>
                                <button type="button" className="icon-btn" onClick={() => setEditingId(null)} title="Cancel"><X size={15} /></button>
                              </div>
                            </div>
                          ) : m.message && <div className="msg-text">{m.message}</div>}
                          <small>{fmtDateTime(m.created_at)}{m.updated_at ? ' (edited)' : ''}</small>
                          {isMine && editingId !== m.id && (
                            <div className="msg-tools">
                              {m.message && <button type="button" className="msg-action" onClick={() => beginEdit(m)}><Pencil size={12} /> Edit</button>}
                              <button type="button" className="msg-action" onClick={() => deleteMessage(m.id)}><Trash2 size={12} /> Delete</button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {showJump && <button type="button" className="jump-new" onClick={jumpToNewest}><ArrowDown size={14} /> New messages</button>}
                </div>

                <div className="composer-wrap">
                  {file && previewUrl && (
                    <div className="attach-preview">
                      <img src={previewUrl} alt="Selected attachment preview" />
                      <div className="attach-info">
                        <span>{file.name}</span>
                        <small>{(file.size / 1024).toFixed(0)} KB</small>
                      </div>
                      <button type="button" className="icon-btn" onClick={() => fileInput.current?.click()} title="Replace image"><Paperclip size={16} /></button>
                      <button type="button" className="icon-btn" onClick={removeFile} title="Remove image" aria-label="Remove image"><X size={16} /></button>
                    </div>
                  )}
                  {composerError && <div className="composer-error" role="alert">{composerError}</div>}
                  <form className="composer" onSubmit={send}>
                    <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={pickFile} hidden />
                    <button type="button" className="icon-btn attach-btn" onClick={() => fileInput.current?.click()} title="Attach an image" aria-label="Attach an image" disabled={sending}><Paperclip size={20} /></button>
                    <input value={text} onChange={(e) => setText(e.target.value)} placeholder={file ? 'Add a caption (optional)...' : 'Type a message...'} maxLength={MAX_TEXT} aria-label="Message" />
                    <button className="btn" disabled={sending || (!text.trim() && !file)}><Send size={16} /> {sending ? 'Sending...' : 'Send'}</button>
                  </form>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {lightbox && (
        <div className="lightbox" onClick={() => setLightbox(null)} role="dialog" aria-label="Enlarged image">
          <button type="button" className="lightbox-close" onClick={() => setLightbox(null)} aria-label="Close"><X size={22} /></button>
          <img src={lightbox} alt="Enlarged attachment" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </>
  );
}
