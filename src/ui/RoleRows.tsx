import type { ReactNode } from 'react';
import type { Level } from '../engine/analytics';

/**
 * One count against a typical deck: a bar with a mark where the typical count sits, halfway along, so short, on target
 * and extra all look different (Matt 2026-12-30). Overview and Stats share it.
 */
export function RoleRow({ label, have, want, level, right, bare, open, onClick }: {
  label: ReactNode; have: number; want: number; level: Level;
  /** Shown instead of the count, e.g. "38 sources". */ right?: ReactNode;
  /** No bar: a plain count. */ bare?: boolean;
  open?: boolean; onClick?: () => void;
}) {
  const inner = (
    <>
      <span className="rr-label">{label}</span>
      {!bare && (
        <span className="rr-track" aria-hidden>
          <i style={{ width: `${want ? Math.min(100, (have / want) * 50) : 0}%` }} />
          {want > 0 && <b />}
        </span>
      )}
      <span className="rr-count">{right ?? <><b>{+have.toFixed(1)}</b> of {want}</>}{level !== 'ok' && <span className="sr-only">, {level}</span>}</span>
    </>
  );
  const cls = `role-row ${level}${open ? ' on' : ''}${bare ? ' bare' : right ? ' wide' : ''}`;
  return onClick ? <button className={cls} aria-expanded={open} onClick={onClick}>{inner}</button> : <div className={cls}>{inner}</div>;
}
