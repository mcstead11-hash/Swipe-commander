import { onScreen } from './motion';
import { overSize } from '../engine/rulebreaker';
import { swapping } from '../engine/cut';
import { isPauper } from '../engine/pauper';
import { nicknameOf, commanderName } from '../engine/deckName';
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '../state/store';
import { useAccount } from '../state/account';
import { Sheet } from './Sheets';
import { accountsOn } from '../config/accounts';
import type { Deck } from '../data/types';
import { cached, withPrint } from '../data/cards';
import { BRAND } from '../config/brand';
import { Icon } from './Icons';
import { bracketWhy, taggedBracket } from '../engine/bracketWhy';
import { deckStats } from '../engine/stats';
import { ProfileButton } from './ProfileButton';
import { SignInSheet } from './Account';
import { pickFor } from '../data/printings';
import { GetStarted } from './GetStarted';
import { CommanderFan } from './CommanderFan';
import { listsOf } from '../engine/lists';
import { styleProgress } from '../engine/style';
import { StylePips } from './StylePips';
import { showGetStarted } from '../engine/intro';
import { NewCardsBar, NewCardsSheet } from './Returns';
import { useOpenReports } from './Safety';
import { newsPill } from '../engine/social';
import { useSocialNews } from './Social';
import type { BrowseTab } from '../engine/publicDecks';
import { checkHome } from '../state/returns';

/** Commander art crops for a deck (both partners): the printing you chose; else Pauper decks show the uncommon one. */
const deckArts = (d: Deck) => d.commanders.map((n) => { const c = cached(n); return (c && withPrint(c, pickFor(d, c.name) ?? (isPauper(d) ? c.pdhCmdrPrint : null)))?.images[0]?.replace('/normal/', '/art_crop/'); }).filter(Boolean) as string[];

function Art({ d, className }: { d: Deck; className: string }) {
  const arts = deckArts(d);
  return <div className={className} aria-hidden>{arts.map((a) => <span key={a} style={{ backgroundImage: `url(${a})` }} />)}</div>;
}

/** Tag what the cards fit (engine/bracketWhy taggedBracket); falls back to a combo-less check for decks not opened since. */
function homeBracket(d: Deck): number {
  const size = d.cards.filter((c) => c.board === 'main').reduce((s, c) => s + c.qty, 0) + d.commanders.length;
  let cards = d.cardBracket;
  if (cards === undefined) {
    if (!d.cards.every((c) => c.board !== 'main' || cached(c.name))) return d.bracket; // cards not loaded: can't tell yet
    try { cards = bracketWhy(d, deckStats(d), []).cards; } catch { cards = d.bracket; }
  }
  return taggedBracket(d.bracket, cards, size);
}
const tagTitle = (d: Deck) => (homeBracket(d) === d.bracket ? `Bracket ${d.bracket}` : `Cards fit bracket ${homeBracket(d)} (target ${d.bracket})`);

function Pills({ d }: { d: Deck }) {
  const stamps = useStore((s) => s.settings.cheaterStamps) !== false; // Profile toggle: off shows every Challenge deck plainly
  const cheated = stamps && !!d.challenge?.cheated;
  return (
    <>
      {isPauper(d) ? <span className="deck-pill pauper" title="Pauper Commander: uncommon commander, commons in the 99">Pauper</span> : <span className="deck-pill" title={tagTitle(d)}>Bracket {homeBracket(d)}</span>}
      {d.mode === 'upgrade' && <span className="deck-pill">Upgrade</span>}
      {d.published && <span className="deck-pill public" title="Published: shows in Browse and on your profile"><Icon name="browse" size={12} />Public</span>}
      {d.challenge && (
        <span className={'deck-pill flair' + (cheated ? ' cheater' : '')} title={cheated ? 'Challenge deck, not one clean spin of both wheels' : 'Made from a Challenge spin'}>
          <Icon name="dice" size={12} />{cheated ? 'Cheater' : 'Challenge'}
        </span>
      )}
    </>
  );
}

export function Home({ onCommander, onBrowse, onFree, onLists, onStyle, onProfile, onNew, onUpgrade, onChallenge, onOpen, onCut }: { /** A commander tapped on the fan starts a new deck with it. */ onCommander: (name: string) => void; onBrowse?: (tab?: BrowseTab) => void; onFree?: () => void; onLists?: () => void; onStyle?: () => void; onProfile: () => void; onNew: () => void; onUpgrade: () => void; onChallenge: () => void; onOpen: (id: string, finished: boolean, tab?: 'overview') => void; onCut: (id: string) => void }) {
  const { decks, deleteDeck, deletedNow, undeleteDeck, forgetDeleted, settings, packages } = useStore();
  const lists = listsOf(packages).length;
  const style = styleProgress(decks, settings);
  const status = useAccount((s) => s.status);
  const [reports] = useOpenReports(); // moderators only
  const talk = newsPill(useSocialNews(), reports); // reports, new comments, decks from builders you follow
  const signedOut = accountsOn() && (status === 'signedOut' || status === 'guest');
  const [signInOpen, setSignInOpen] = useState(false);
  const closeSignIn = useCallback(() => setSignInOpen(false), []);
  useEffect(() => { if (status === 'signedIn') setSignInOpen(false); }, [status]);
  const [syncHint, setSyncHint] = useState(() => readFlag(SYNC_HINT_KEY, true));
  const [filter, setFilter] = useState<Filter>(() => readFilter());
  const [review, setReview] = useState<string>(); // the deck whose new cards are open
  const reviewing = decks.find((d) => d.id === review);
  const pickFilter = (f: Filter) => { setFilter(f); try { localStorage.setItem(FILTER_KEY, f); } catch { /* private mode */ } };

  const { resume, building, finished } = homeLists(decks);
  // New cards that fit and price drops, checked quietly in the background (state/returns.ts).
  useEffect(() => { if (decks.length) void checkHome(decks, settings); }, [decks.length]);
  // Delete sits a step away from the cards you tap to open, and can be undone (Matt 2026-12-25).
  const [menuId, setMenuId] = useState<string>();
  const menuDeck = decks.find((d) => d.id === menuId);
  const lastDeleted = deletedNow[deletedNow.length - 1]?.deck;
  const moreBtn = (d: Deck, className = '') => (
    <button className={'hm-x ' + className} onClick={(e) => { e.stopPropagation(); setMenuId(d.id); }} aria-haspopup="dialog" aria-label={`Options for ${d.name}`}><Icon name="more" size={20} /></button>
  );
  const both = building.length > 0 && finished.length > 0;
  const shown = !both || filter === 'all' ? [...building, ...finished].sort(byLastChange) : filter === 'building' ? building : finished;

  const row = ({ d, size }: Sized) => (
    <li key={d.id} onClick={() => (overSize(d, size) > 0 && !swapping(d) ? onCut(d.id) : onOpen(d.id, size >= 100))}>
      <Art d={d} className="hm-thumb" />
      <div className="hm-row-body">
        <b>{d.name}</b>
        {nicknameOf(d) && <span className="hm-cmdr">{commanderName(d.commanders)}</span>}
        <span className="deck-meta">
          {overSize(d, size) > 0 ? <span className="hm-done over">✂ {overSize(d, size)} to Cut</span> : size >= 100 ? <span className="hm-done">✓ Finished</span> : <span className="deck-count">{size}/100</span>}
          <Pills d={d} />
        </span>
      </div>
      {size < 100 && <span className="deck-progress hm-progress"><span style={{ width: `${size}%` }} /></span>}
      {moreBtn(d)}
      <NewCardsBar deck={d} onReview={() => setReview(d.id)} />
    </li>
  );

  return (
    <div className="pad home hm">
      <header className="home-head">
        <img className="home-mark" src={BRAND.mark} alt="" width={40} height={40} />
        <h1 className="logo" aria-label={BRAND.name}>{BRAND.wordmark[0]}<span className="accent">{BRAND.wordmark[1]}</span></h1>
        {signedOut && <button className="hm-signin" onClick={() => setSignInOpen(true)}>Sign In</button>}
        <ProfileButton onClick={onProfile} />
      </header>

      {showGetStarted(settings, decks.length) ? (
        // Never started anything: Get Started instead of the usual hero (Matt 2026-12-12).
        <>
          <GetStarted onNew={onNew} onCommander={onCommander} onChallenge={onChallenge} onUpgrade={onUpgrade} />
          {onFree && <button className="hm-browse" onClick={onFree}><Icon name="swipe" size={18} /><span>Free Swipe</span><Icon name="chevron" size={16} /></button>}
        </>
      ) : (
        <>
      {resume ? (
        <section className="hm-resume" onClick={() => onOpen(resume.d.id, false)} aria-label={`Keep building ${resume.d.name}`}>
          <Art d={resume.d} className="hm-resume-art" />
          {moreBtn(resume.d, 'hm-resume-x')}
          <div className="hm-resume-body">
            <span className="hm-eyebrow">Pick up where you left off</span>
            <b className="hm-resume-name">{resume.d.name}</b>
            {nicknameOf(resume.d) && <span className="hm-cmdr">{commanderName(resume.d.commanders)}</span>}
            <span className="deck-meta">
              <span className="deck-count">{resume.size}/100</span>
              <span className="deck-progress"><span style={{ width: `${resume.size}%` }} /></span>
              <Pills d={resume.d} />
            </span>
            <NewCardsBar deck={resume.d} onReview={() => setReview(resume.d.id)} />
            <button className="btn hm-go" onClick={(e) => { e.stopPropagation(); onOpen(resume.d.id, false); }}>
              {resume.d.mode === 'upgrade' ? 'Keep Upgrading' : 'Keep Swiping'}<Icon name="chevron" size={18} />
            </button>
          </div>
        </section>
      ) : (
        <section className="hm-hero">
          <h2 className="hero-title">Forge your next<br /><span className="accent">Commander deck.</span></h2>
          <CommanderFan onPick={onCommander} />
        </section>
      )}

      <div className="hm-actions">
        <button className={'hm-act primary' + (resume ? '' : ' gold')} onClick={onNew}><Icon name="plus" /><b>New Deck</b></button>
        {onFree && <button className="hm-act" onClick={onFree}><Icon name="swipe" /><b>Free Swipe</b></button>}
        <button className="hm-act" onClick={onUpgrade}><Icon name="upgrade" /><b>Upgrade / Finish</b></button>
        <button className="hm-act" onClick={onChallenge}><Icon name="dice" /><b>Challenge</b></button>
      </div>
        </>
      )}
      {onLists && (
        <button className="hm-browse" onClick={onLists}>
          <Icon name="list" size={18} /><span>Lists</span>{lists > 0 && <b className="hm-free-count">{lists}</b>}<Icon name="chevron" size={16} />
        </button>
      )}

      {onStyle && decks.length > 0 && (
        <button className={'hm-browse' + (style.fresh ? ' hm-fresh' : '')} onClick={onStyle}>
          <Icon name="stats" size={18} />
          <span>Your Style{!style.open && <small className="muted">{style.left === 1 ? 'Finish 1 more deck to unlock' : `Finish ${style.left}${style.have ? ' more' : ''} decks to unlock`}</small>}</span>
          {style.fresh ? <b className="news-pill">Unlocked</b> : !style.open && <StylePips have={style.have} need={style.need} />}
          <Icon name="chevron" size={16} />
        </button>
      )}

      {signedOut && syncHint && decks.length > 0 && (
        <div className="hm-sync">
          <button className="hm-sync-main" onClick={() => setSignInOpen(true)}>
            <Icon name="sync" size={18} /><span>Keep your decks on every device</span><b>Sign In</b>
          </button>
          <button className="hm-sync-x" aria-label="Hide" onClick={() => { setSyncHint(false); writeFlag(SYNC_HINT_KEY, false); }}>×</button>
        </div>
      )}

      {shown.length > 0 && (
        <section className="hm-decks" aria-label="Your decks">
          <div className="hm-decks-head">
            <h3>Your Decks</h3>
            {both && (
              <div className="hm-chips" role="tablist">
                {([['all', 'All', building.length + finished.length], ['building', 'Building', building.length], ['finished', 'Done', finished.length]] as const).map(([k, label, n]) => (
                  <button key={k} role="tab" aria-selected={filter === k} className={'hm-chip' + (filter === k ? ' on' : '')} onClick={() => pickFilter(k)}>{label} {n}</button>
                ))}
              </div>
            )}
          </div>
          <ul className="hm-rows" ref={onScreen}>{shown.map(row)}</ul>
        </section>
      )}

      {onBrowse && <button className="hm-browse hm-last" onClick={() => onBrowse(talk?.tab)}><Icon name="browse" size={18} /><span>Browse Decks</span>{talk && <b className="hm-free-count">{talk.text}</b>}<Icon name="chevron" size={16} /></button>}

      {reviewing && (
        <NewCardsSheet key={reviewing.id} deck={reviewing} onClose={() => setReview(undefined)} onCut={() => { setReview(undefined); onCut(reviewing.id); }}
          onOpenDeck={() => { setReview(undefined); onOpen(reviewing.id, false, 'overview'); }} />
      )}

      {menuDeck && (
        <Sheet onClose={() => setMenuId(undefined)} title={menuDeck.name}>
          <div className="sheet-actions">
            <button className="btn danger" onClick={() => { setMenuId(undefined); deleteDeck(menuDeck.id); }}>Delete Deck</button>
          </div>
        </Sheet>
      )}
      {lastDeleted && (
        <div className="hm-undo" role="status">
          <span>Deleted {lastDeleted.name}</span>
          <button className="link" onClick={() => undeleteDeck(lastDeleted.id)}>Undo</button>
          <button className="hm-undo-x" aria-label="Hide" onClick={forgetDeleted}><Icon name="close" size={16} /></button>
        </div>
      )}

      {signInOpen && (
        <SignInSheet onClose={closeSignIn} />
      )}
    </div>
  );
}

/** Cards in the 100: main board plus the commander(s). */
export const deckSize = (d: Deck) => d.cards.filter((x) => x.board === 'main').reduce((s, x) => s + x.qty, 0) + d.commanders.length;
/** Most recently changed first; older saves without timestamps fall back to when they were made, then sink. */
const lastChange = (d: Deck) => d.updatedAt || d.createdAt || 0;
export const byLastChange = (a: { d: Deck }, b: { d: Deck }) => lastChange(b.d) - lastChange(a.d);

type Sized = { d: Deck; size: number };
type Filter = 'all' | 'building' | 'finished';
/** Home's deck lists: the latest-changed unfinished deck gets the big "pick up where you left off" card;
 * every other deck is listed once, newest change first, split into still building and finished. */
export function homeLists(decks: Deck[]): { resume?: Sized; building: Sized[]; finished: Sized[] } {
  const sized = decks.map((d) => ({ d, size: deckSize(d) })).sort(byLastChange);
  const resume = sized.find((x) => x.size < 100);
  const rest = sized.filter((x) => x !== resume);
  return { resume, building: rest.filter((x) => x.size < 100), finished: rest.filter((x) => x.size >= 100) };
}

const FILTER_KEY = 'home.deckFilter';
const SYNC_HINT_KEY = 'home.syncHint';
function readFilter(): Filter { try { const v = localStorage.getItem(FILTER_KEY); return v === 'building' || v === 'finished' ? v : 'all'; } catch { return 'all'; } }
function readFlag(k: string, fallback: boolean) { try { const v = localStorage.getItem(k); return v === null ? fallback : v === '1'; } catch { return fallback; } }
function writeFlag(k: string, v: boolean) { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* private mode */ } }
