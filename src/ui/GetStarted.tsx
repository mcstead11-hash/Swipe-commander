import { Icon } from './Icons';

/**
 * Get Started (Matt 2026-12-12): what Home shows when no deck is in progress (no decks yet, or all finished), in place of the usual hero and
 * quick actions. Says how a build goes, with the same three ways in.
 */
export const STEPS: { title: string; body: string }[] = [
  { title: 'Pick a commander', body: 'Any legendary creature, or spin a Challenge.' },
  { title: 'Say what it should do', body: 'Optional. A few words or a theme.' },
  { title: 'Swipe', body: 'Right to add, left to skip. The feed learns as you go.' },
  { title: 'Finish and export', body: 'Fill the rest in one tap, then copy it to Moxfield or Archidekt.' },
];

export function GetStarted({ first, onNew, onChallenge, onUpgrade }: { first: boolean; onNew: () => void; onChallenge: () => void; onUpgrade: () => void }) {
  return (
    <section className={'gs' + (first ? ' first' : '')} aria-label="Get started">
      <div className="hm-hero gs-hero">
        <span className="hm-eyebrow">Get Started</span>
        <h2 className="hero-title">Forge your {first ? 'first' : 'next'}<br /><span className="accent">Commander deck.</span></h2>
        <p className="hero-sub">Free, one swipe at a time.</p>
      </div>

      <ol className="gs-steps">
        {STEPS.map((s, i) => (
          <li key={s.title}><span className="gs-num" aria-hidden>{i + 1}</span><span><b>{s.title}</b><span className="muted small">{s.body}</span></span></li>
        ))}
      </ol>

      <button className="btn wide gs-go" onClick={onNew}>{first ? 'Build My First Deck' : 'Start a New Deck'}<Icon name="chevron" size={18} /></button>

      <div className="gs-ways">
        <button className="hm-act" onClick={onChallenge}><Icon name="dice" /><b>Spin a Challenge</b><span className="muted small">Random commander and theme</span></button>
        <button className="hm-act" onClick={onUpgrade}><Icon name="upgrade" /><b>Bring a Deck</b><span className="muted small">Upgrade or finish one you have</span></button>
      </div>
    </section>
  );
}
