import type { ReactNode } from 'react';
import { Icon } from './Icons';

/**
 * The top bar of every screen that isn't inside a deck: where you go back to on the left, the
 * screen's name in the middle, one action on the right. It looks like the bar above an open deck.
 */
export function PageBar({ title, onBack, back = 'Home', step, right }: {
  title: ReactNode; onBack: () => void;
  /** Where the left button goes. Home shows the house, anything else an arrow. */
  back?: string;
  /** A second step back, on a screen that also has Home (the direction rounds). */
  step?: { label: string; onClick: () => void };
  right?: ReactNode;
}) {
  const home = back === 'Home';
  return (
    <header className="page-bar">
      <div className="pb-left">
        <button className="link home-btn" onClick={onBack} aria-label={home || back === 'Back' ? back : `Back to ${back}`} title={back}><Icon name={home ? 'home' : 'back'} /></button>
        {step && <button className="link" onClick={step.onClick} aria-label={`Back to ${step.label}`} title={step.label}><Icon name="back" /></button>}
      </div>
      <span className="deck-name">{title}</span>
      <div className="pb-right">{right}</div>
    </header>
  );
}

/** An on/off setting on one line: what it is and a short hint, with the switch at the end. */
export function Setting({ title, hint, on, onChange, children }: {
  title: string; hint?: ReactNode; on?: boolean; onChange?: (on: boolean) => void;
  /** Something other than a switch, such as a two-way choice. */
  children?: ReactNode;
}) {
  const text = <span><b>{title}</b>{hint && <span className="muted small">{hint}</span>}</span>;
  if (children) return <div className="setting">{text}{children}</div>;
  return <label className="setting toggle">{text}<input type="checkbox" checked={!!on} onChange={(e) => onChange?.(e.target.checked)} /></label>;
}
