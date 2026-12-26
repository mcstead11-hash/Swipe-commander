import { useState, type ReactNode } from 'react';

const key = (id: string) => `tip.${id}`;
const seen = (id: string) => { try { return localStorage.getItem(key(id)) === '1'; } catch { return false; } };
/** Doing the thing a tip is about also retires it. */
export const tipDone = (id: string) => { try { localStorage.setItem(key(id), '1'); } catch { /* private mode */ } };

/** A short tip at the moment it helps, shown until it's closed once (Matt 2026-12-25: some hand holding, no standing helper text). */
export function OnceTip({ id, children, action, onAction }: { id: string; children: ReactNode; action?: string; onAction?: () => void }) {
  const [hidden, setHidden] = useState(() => seen(id));
  if (hidden) return null;
  const close = () => { tipDone(id); setHidden(true); };
  return (
    <div className="once-tip" role="note">
      <span>{children}</span>
      {action && <button className="btn small" onClick={() => { close(); onAction?.(); }}>{action}</button>}
      <button className="once-tip-x" aria-label="Close tip" onClick={close}>×</button>
    </div>
  );
}
