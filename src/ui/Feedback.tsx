import { useEffect, useRef, useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import {
  buildContext, checkMessage, feedbackStatus, reportText, sendFeedback, KIND_LABEL,
  type FeedbackContext, type FeedbackKind, type FeedbackPicture,
} from '../engine/feedback';
import { Icon } from './Icons';

declare const __APP_VERSION__: string;
const appVersion = () => (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev');

const PROMPTS: Record<FeedbackKind, { placeholder: string; hint: string }> = {
  bug: { placeholder: 'What happened, and what did you expect?', hint: 'Every report gets read.' },
  idea: { placeholder: 'What would make SwipeForge better for you?', hint: 'Every idea gets read.' },
  other: { placeholder: 'Anything on your mind.', hint: '' },
};

/** Shrinks a picture to a sensible size and re-saves it as JPEG, so phone photos send quickly. */
async function shrink(file: File): Promise<{ pic: FeedbackPicture; preview: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('That picture couldn\'t be opened.'));
      el.src = url;
    });
    const { pictureMaxSide, pictureQuality, pictureMaxBytes } = tuning.feedback;
    let scale = Math.min(1, pictureMaxSide / Math.max(img.naturalWidth, img.naturalHeight));
    let quality = pictureQuality;
    for (let tries = 0; tries < 5; tries++) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const data = dataUrl.slice(dataUrl.indexOf(',') + 1);
      if (data.length * 0.75 <= pictureMaxBytes) return { pic: { type: 'image/jpeg', data }, preview: dataUrl };
      scale *= 0.75; quality = Math.max(0.6, quality - 0.08);
    }
    throw new Error('That picture is too big to send.');
  } finally { URL.revokeObjectURL(url); }
}

/**
 * The report form: Bug / Idea / Other, a message and up to 3 pictures. App details (engine/feedback.ts)
 * go along quietly; Matt wants them sent but not shown on the form. If sending isn't switched on yet, it offers to copy the report instead.
 */
export function FeedbackForm({ initialKind = 'bug', onSent, withDeck = false }: { initialKind?: FeedbackKind; onSent?: () => void; withDeck?: boolean }) {
  // Only describe a deck when the report starts from a deck screen; Home and Profile keep the last-opened deck around, which isn't what you're on.
  const deck = useStore((s) => (withDeck ? s.decks.find((d) => d.id === s.currentDeckId) : undefined));
  const [kind, setKind] = useState<FeedbackKind>(initialKind);
  const [message, setMessage] = useState('');
  const [pics, setPics] = useState<{ pic: FeedbackPicture; preview: string }[]>([]);
  const [ready, setReady] = useState<boolean | undefined>();
  const [isPrivate, setPrivate] = useState(false);
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [note, setNote] = useState('');
  const [website, setWebsite] = useState(''); // hidden from people; bots fill it in
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { let live = true; feedbackStatus().then((r) => { if (live) { setReady(r.ready); setPrivate(r.private); } }); return () => { live = false; }; }, []);

  const context: FeedbackContext = buildContext(deck, {
    version: appVersion(),
    ua: navigator.userAgent,
    width: window.innerWidth,
    height: window.innerHeight,
    installed: window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
    online: navigator.onLine,
  });

  const addPictures = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = tuning.feedback.maxPictures - pics.length;
    const picked = [...files].filter((f) => f.type.startsWith('image/')).slice(0, room);
    if (files.length > room) setNote(`Up to ${tuning.feedback.maxPictures} pictures.`); else setNote('');
    for (const f of picked) {
      try { const p = await shrink(f); setPics((cur) => (cur.length < tuning.feedback.maxPictures ? [...cur, p] : cur)); }
      catch (e) { setNote((e as Error).message); }
    }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(reportText(kind, message, context)); setNote('Copied. Paste it in a text or message to send it over.'); }
    catch { setNote('Couldn\'t copy on this device. Select the text and copy it by hand.'); }
  };

  const send = async () => {
    const problem = checkMessage(message);
    if (problem) { setNote(problem); return; }
    setState('sending'); setNote('');
    const res = await sendFeedback({ kind, message, context, images: pics.map((p) => p.pic), website });
    if (res.ok) { setState('sent'); setMessage(''); setPics([]); onSent?.(); }
    else { setState('idle'); setNote(res.error); }
  };

  if (state === 'sent') {
    return (
      <div className="feedback-sent" role="status">
        <b>Thanks, that's on its way.</b>
        <p className="muted small">{kind === 'bug' ? 'It\'s on the list. When a fix ships, the app updates itself.' : 'It\'s on the list. Every idea gets read.'}</p>
        <button className="btn ghost" onClick={() => { setState('idle'); setNote(''); }}>Send Another</button>
      </div>
    );
  }

  const offline = ready === false;
  return (
    <div className="feedback-form">
      <div className="chips" role="radiogroup" aria-label="What kind of feedback">
        {(['bug', 'idea', 'other'] as const).map((k) => (
          <button key={k} role="radio" aria-checked={kind === k} className={'chip' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>
        ))}
      </div>
      <textarea className="input" rows={5} maxLength={tuning.feedback.maxLength} aria-label="Your message" placeholder={PROMPTS[kind].placeholder} value={message} onChange={(e) => setMessage(e.target.value)} />
      <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden name="website" value={website} onChange={(e) => setWebsite(e.target.value)} />

      {!offline && (
        <div className="feedback-pics">
          {pics.map((p, i) => (
            <span key={i} className="feedback-pic">
              <img src={p.preview} alt={`Picture ${i + 1}`} />
              <button aria-label={`Remove picture ${i + 1}`} onClick={() => setPics(pics.filter((_, j) => j !== i))}><Icon name="close" size={14} /></button>
            </span>
          ))}
          {pics.length < tuning.feedback.maxPictures && (
            <button className="feedback-add-pic" onClick={() => fileRef.current?.click()} aria-label="Add a screenshot or photo">
              <Icon name="plus" size={18} /><span>Screenshot</span>
            </button>
          )}
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPictures(e.target.files); e.target.value = ''; }} />
        </div>
      )}


      {!offline && (PROMPTS[kind].hint || !isPrivate) && <p className="muted small">{PROMPTS[kind].hint && `${PROMPTS[kind].hint} `}{!isPrivate && 'Reports are public, so skip anything private.'}</p>}
      {offline && <p className="muted small">Sending isn't on yet. Copy it and text it over.</p>}

      <div className="row wrap">
        {offline
          ? <button className="btn" disabled={!message.trim()} onClick={copy}>Copy Report</button>
          : <button className="btn" disabled={!message.trim() || state === 'sending' || ready === undefined} onClick={send}>{state === 'sending' ? 'Sending…' : 'Send'}</button>}
        {!offline && note && /Couldn't/.test(note) && <button className="btn ghost" onClick={copy}>Copy Instead</button>}
      </div>
      {note && <div className="muted small" role="status">{note}</div>}
    </div>
  );
}

/** Full-screen feedback page, opened from Home and Profile. */
export function FeedbackScreen({ onBack, withDeck }: { onBack: () => void; withDeck?: boolean }) {
  return (
    <div className="pad profile">
      <div className="subhead" style={{ justifyContent: 'space-between' }}>
        <button className="link home-btn" onClick={onBack} aria-label="Back"><Icon name="back" size={18} /> Back</button>
        <span>Send Feedback</span>
        <span style={{ width: 64 }} aria-hidden />
      </div>
      <p className="muted">Found a bug or have an idea?</p>
      <div className="panel"><FeedbackForm withDeck={withDeck} /></div>
    </div>
  );
}

/**
 * The Feedback button on menu-type screens (Matt: menus only, never the swipe screen). Home and Profile get a
 * floating pill bottom-right; the Deck, Stats and Overview tabs get a top-bar icon, away from the tab bar. The pill
 * steps aside while you're typing so it never rides up on the keyboard.
 */
export function FeedbackButton({ onClick, variant }: { onClick: () => void; variant: 'bar' | 'float' }) {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (variant !== 'float') return;
    const check = () => setTyping(!!document.activeElement?.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select, [contenteditable]'));
    const later = () => setTimeout(check, 0);
    document.addEventListener('focusin', check);
    document.addEventListener('focusout', later);
    return () => { document.removeEventListener('focusin', check); document.removeEventListener('focusout', later); };
  }, [variant]);
  if (variant === 'bar')
    return <button className="link feedback-bar-btn" onClick={onClick} aria-label="Report a bug or share an idea" title="Report a bug or share an idea"><Icon name="bug" /></button>;
  if (typing) return null;
  return (
    <button className="feedback-fab" onClick={onClick} aria-label="Report a bug or share an idea" title="Report a bug or share an idea">
      <Icon name="bug" size={16} /><span>Feedback</span>
    </button>
  );
}
