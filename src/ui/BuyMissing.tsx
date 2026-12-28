import { Icon } from './Icons';
import { useDeck, useStore } from '../state/store';
import { buyLinks, enabled, missingCards } from '../engine/monetization';

/**
 * "Buy Missing Cards" links for the open deck (affiliate stores). Renders nothing while
 * monetization.flags.buyLinks is off, so the live app is unchanged.
 */
export function BuyMissingItems({ onPick }: { onPick?: () => void }) {
  const deck = useDeck();
  const collection = useStore((s) => (s.settings.collectionOn ? s.settings.collection : []));
  const currency = useStore((s) => (s.settings.currency === 'eur' ? 'eur' : 'usd'));
  if (!enabled('buyLinks') || !deck) return null;
  const lines = missingCards(deck, collection);
  const links = buyLinks(lines, currency);
  if (!links.length) return null;
  const count = lines.reduce((n, l) => n + l.qty, 0);
  return (
    <>
      {links.map((l) => (
        <a key={l.key} className="menu-item" role="menuitem" href={l.url} target="_blank" rel="noopener sponsored" onClick={onPick}>
          <span className="menu-icon" aria-hidden><Icon name="cart" size={20} /></span>
          <span><b>Buy on {l.label}</b><span className="muted small">{count} card{count === 1 ? '' : 's'} you don't own yet</span></span>
        </a>
      ))}
    </>
  );
}
