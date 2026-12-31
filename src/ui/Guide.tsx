import { useEffect, useRef, useState } from 'react';
import { GUIDES, type GuideId } from '../config/guides';
import { useStore } from '../state/store';
import { Icon } from './Icons';
import { Sheet } from './Sheets';

/** Some of these screens open mid-swipe, so a tap already on its way doesn't close the guide unread. */
const SETTLE_MS = 450;

/** How a screen works, the first time it's opened (config/guides.ts). `without`: leave out the row with this icon. */
export function Guide({ id, without }: { id: GuideId; without?: string }) {
  const updateSettings = useStore((s) => s.updateSettings);
  const [open, setOpen] = useState(() => !useStore.getState().settings.guidesSeen?.includes(id));
  const since = useRef(Date.now());
  const closing = useRef(() => {});
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (open) button.current?.focus({ preventScroll: true }); }, [open]);
  // Captured first, so Escape closes only the guide and not the screen it's on.
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closing.current(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open]);
  if (!open) return null;
  const { icon, title, lead, rows } = GUIDES[id];
  const close = () => {
    if (Date.now() - since.current < SETTLE_MS) return;
    setOpen(false);
    const seen = useStore.getState().settings.guidesSeen ?? [];
    updateSettings({ guidesSeen: [...seen.filter((x) => x !== id), id] });
  };
  closing.current = close;
  return (
    <Sheet onClose={close} className="guide">
      <span className="guide-mark" aria-hidden><Icon name={icon} size={30} /></span>
      <h2>{title}</h2>
      <p className="guide-lead">{lead}</p>
      <ul>
        {rows.filter((r) => r.icon !== without).map((r) => <li key={r.icon}><span aria-hidden><Icon name={r.icon} size={18} /></span>{r.text}</li>)}
      </ul>
      <button ref={button} className="btn wide" onClick={close}>Got It</button>
    </Sheet>
  );
}
