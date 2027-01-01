import { Icon } from './Icons';
import { CommanderFan } from './CommanderFan';

/**
 * Get Started (Matt 2026-12-12): what Home shows someone who has never made a deck, in place of the usual hero and
 * quick actions. The intro tiles explain swiping, so this shows cards instead of explaining it again (Matt 2026-12-28).
 */
export function GetStarted({ onNew, onCommander, onChallenge, onUpgrade }: { onNew: () => void; onCommander: (name: string) => void; onChallenge: () => void; onUpgrade: () => void }) {
  return (
    <section className="gs" aria-label="Get started">
      <div className="hm-hero gs-hero">
        <h2 className="hero-title">Forge your first<br /><span className="accent">Commander deck.</span></h2>
        <p className="hero-sub">Free, and ready to copy to Moxfield or Archidekt.</p>
      </div>

      <CommanderFan onPick={onCommander} />

      <button className="btn wide gs-go" onClick={onNew}>Build My First Deck<Icon name="chevron" size={18} /></button>

      <div className="gs-ways">
        <button className="hm-act" onClick={onChallenge}><Icon name="dice" /><b>Spin a Challenge</b><span className="muted small">Random commander and theme</span></button>
        <button className="hm-act" onClick={onUpgrade}><Icon name="upgrade" /><b>Bring a Deck</b><span className="muted small">Cut to 100, upgrade or finish it</span></button>
      </div>
    </section>
  );
}
