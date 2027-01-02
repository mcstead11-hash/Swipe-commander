import { useEffect, useMemo, useRef, useState } from 'react';
import type { Card, Deck, DeckCard } from '../data/types';
import type { DeckStats } from '../engine/stats';
import { cached, getCards, shown } from '../data/cards';
import { imagesOf, setPrintDeck } from '../data/printings';
import { logEvent } from '../engine/events';
import { exportText, SITE_INFO } from '../engine/importExport';
import {
  linksItself, packedLink, packShare, readShared, shareColors, shareCounts, shareRefOf, shareSnapshot, shareThemes, sharedCount, sharedToParsed, shortLink, siteRoot, unpackShare,
  type ShareRef, type SharedDeck,
} from '../engine/share';
import type { ParsedDeck } from '../engine/importExport';
import { useStore } from '../state/store';
import { tuning } from '../config/tuning';
import { canvasBlob, drawShareImage } from './shareImage';
import { Sheet } from './Sheets';
import { useCopyDeck } from './CopyExport';
import { Icon } from './Icons';
import { ManaCost } from './Mana';
import { CardImage } from './SwipeStack';
import { groupCards } from '../engine/deckPage';
import { LandsTitle } from './DeckView';
import { tappedSplit } from '../engine/tapped';
import { noteShared } from './reshare';
import { accounts } from '../config/accounts';
import { Comments } from './Social';
import { SafetyMenu } from './Safety';
import { PublishPanel, useDeckMeta, DeckByline, Primer } from './Public';
import { PageBar } from './PageBar';

const artOf = (c?: Card) => (c && shown(c))?.images[0]?.replace('/normal/', '/art_crop/');
const host = () => location.host.replace(/^www\./, '');

/* ---------- Share & Export sheet (from a deck) ---------- */

/**
 * The one sheet for getting a deck out (Matt 2027-01-02): its link and picture, the list for another site, and Publish.
 * `start` is what you tapped, and puts that part first. Opening it makes a link only for a deck that would have one
 * anyway: a Private deck, or one you stopped sharing, waits for Make a Link, since you may only be here to export.
 */
export function ShareSheet({ deck, stats, onClose, start = 'share' }: { deck: Deck; stats: DeckStats; onClose: () => void; start?: 'share' | 'export' | 'publish' }) {
  const updateDeck = useStore((s) => s.updateDeck);
  const snap = useMemo(() => shareSnapshot(deck, shareThemes(deck)), [deck, stats]); // stats too: card facts can land after the sheet opens
  const counts = shareCounts(stats);
  // Everything the picture says. When any of it changes, the picture is drawn again, so it never shows an older count than the screen behind it.
  const says = JSON.stringify([snap.name, snap.bracket, snap.themes, counts]);
  const [link, setLink] = useState<string>();
  const [linkErr, setLinkErr] = useState(false);
  const [img, setImg] = useState<{ blob: Blob; url: string }>();
  const [note, setNote] = useState('');
  const [asked, setAsked] = useState(() => start === 'publish' || linksItself(deck) || (!!deck.shareId && !deck.linkOff));
  const [big, setBig] = useState(false);
  const logged = useRef(false);

  // Link: a short one from the server; the whole list in the link when the server can't be reached.
  useEffect(() => {
    if (!asked) return;
    let live = true;
    const root = siteRoot(location);
    (async () => {
      try {
        const { publishShare } = await import('../state/account');
        const id = await publishShare(deck.id, snap);
        if (!live) return;
        setLink(shortLink(root, id));
        if (deck.shareId !== id || deck.linkOff) updateDeck({ shareId: id, linkOff: undefined });
        noteShared(deck.id);
      } catch {
        try {
          const packed = await packShare(snap);
          if (live) setLink(packedLink(root, packed));
        } catch { if (live) setLinkErr(true); }
      }
    })();
    return () => { live = false; };
  }, [deck.id, asked]); // eslint-disable-line react-hooks/exhaustive-deps

  // Image: drawn on the device. If the art can't be read back, draw it again without the art.
  useEffect(() => {
    let live = true, url = '';
    (async () => {
      const base = { deck: snap, colors: shareColors(deck.commanders.map(cached)), counts, site: host() };
      let blob = await canvasBlob(await drawShareImage({ ...base, art: deck.commanders.map((n) => artOf(cached(n))) }));
      if (!blob) blob = await canvasBlob(await drawShareImage({ ...base, art: [] }));
      if (!live || !blob) return;
      url = URL.createObjectURL(blob);
      setImg({ blob, url });
    })();
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [deck.id, says]); // eslint-disable-line react-hooks/exhaustive-deps

  const flash = (t: string) => { setNote(t); setTimeout(() => setNote(''), 2500); };
  const fileName = `${deck.name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'deck'}-swipeforge.png`;
  const file = () => img && new File([img.blob], fileName, { type: 'image/png' });
  const text = `${deck.name}, built with SwipeForge`;

  // Counted when something is shared, not when the sheet opens: many open it to export.
  const count = () => {
    if (logged.current) return;
    logged.current = true;
    logEvent('deck_shared', deck, { data: { short: !!link?.includes('?d=') } });
  };
  const share = async () => {
    count();
    const f = file();
    const withFile = f && navigator.canShare?.({ files: [f] });
    try {
      if (withFile) await navigator.share({ files: [f!], title: deck.name, text: link ? `${text}: ${link}` : text });
      else if (navigator.share && link) await navigator.share({ title: deck.name, text, url: link });
      else await copyLink();
    } catch { /* closed the share sheet */ }
  };
  const copyLink = async () => {
    if (!link) return;
    count();
    try { await navigator.clipboard.writeText(link); flash('Link copied'); } catch { window.prompt('Copy this link', link); }
  };
  const save = () => {
    if (!img) return;
    count();
    const a = document.createElement('a');
    a.href = img.url; a.download = fileName;
    document.body.appendChild(a); a.click(); a.remove();
  };
  const stop = async () => {
    try {
      const { unpublishShare } = await import('../state/account');
      updateDeck({ linkOff: true }); // first, so the open deck doesn't make itself a new link meanwhile
      await unpublishShare(deck.id);
      updateDeck({ shareId: undefined });
      setLink(undefined); setAsked(false); flash('Link turned off');
    } catch { updateDeck({ linkOff: undefined }); flash('Couldn’t reach the server. Try again.'); }
  };

  const hasLink = link?.includes('?d=');
  const main = 'btn' + (start === 'export' ? ' ghost' : ''); // one solid button: the part you came for
  const sharePart = (
    <div className="share-part" key="share">
      {start === 'export' && <h5>Share</h5>}
      <div className="share-top">
        <button className={'share-preview' + (big ? ' big' : '')} disabled={!img} onClick={() => setBig(!big)} aria-label={big ? 'Shrink the picture' : 'Enlarge the picture'}>
          {img ? <img src={img.url} alt={`Share image for ${deck.name}`} /> : <span className="share-preview-wait muted small">Drawing your image…</span>}
        </button>
        <div className="share-actions">
          {!asked ? <button className={main} onClick={() => setAsked(true)}><Icon name="share" size={18} /> Make a Link</button> : (
            <>
              <button className={main} disabled={!img && !link} onClick={share}><Icon name="share" size={18} /> Share</button>
              <div className="share-link">
                <input className="input" readOnly value={link ?? (linkErr ? 'Couldn’t make a link' : 'Making your link…')} onFocus={(e) => e.target.select()} aria-label="Share link" />
                <button className="btn ghost" disabled={!link} onClick={copyLink}>Copy</button>
              </div>
            </>
          )}
          <button className="btn ghost" disabled={!img} onClick={save}>Save Image</button>
        </div>
      </div>
      {note && <p className="muted small" role="status">{note}</p>}
      <p className="muted small">{asked ? 'Anyone with the link can see the list. It stays up to date as you edit.' : 'This deck has no link right now.'}
        {asked && hasLink && <> <button className="link small" onClick={stop}>Stop Sharing</button></>}</p>
    </div>
  );
  const exportPart = <ExportPart key="export" first={start === 'export'} />;
  const publishPart = asked && hasLink && <PublishPanel key="publish" deck={deck} />;

  return (
    <Sheet onClose={onClose} title="Share & Export">
      <div className="share-sheet">
        {start === 'export' ? [exportPart, sharePart, publishPart] : start === 'publish' ? [sharePart, publishPart, exportPart] : [sharePart, exportPart, publishPart]}
      </div>
    </Sheet>
  );
}

/** Every way to take the list somewhere else. */
function ExportPart({ first }: { first: boolean }) {
  const { copy, copied, site, hasMaybe, hasSide } = useCopyDeck();
  const openSite = async () => { await copy('site'); window.open(SITE_INFO[site].open, '_blank'); };
  return (
    <section className="export-part">
      {!first && <h5>Export</h5>}
      <button className={'btn wide' + (first ? '' : ' ghost')} onClick={openSite}>{copied === 'site' ? 'Copied' : `Open in ${SITE_INFO[site].label}`}</button>
      <p className="muted small">Copies the list and opens {SITE_INFO[site].label}, ready to paste.</p>
      <button className="btn ghost wide" onClick={() => copy('plain')}>{copied === 'plain' ? 'Copied' : 'Copy for Cockatrice / Text'}</button>
      {hasMaybe && <button className="btn ghost wide" onClick={() => copy('maybe')}>{copied === 'maybe' ? 'Copied' : 'Copy Maybe Pile'}</button>}
      {hasSide && <button className="btn ghost wide" onClick={() => copy('side')}>{copied === 'side' ? 'Copied' : 'Copy Sideboard'}</button>}
    </section>
  );
}

/* ---------- Shared deck page (opening a link) ---------- */

type Load = { state: 'loading' } | { state: 'missing' } | { state: 'offline' } | { state: 'ok'; deck: SharedDeck };

async function loadShare(ref: ShareRef): Promise<Load> {
  if ('packed' in ref) {
    const deck = await unpackShare(ref.packed);
    return deck ? { state: 'ok', deck } : { state: 'missing' };
  }
  try {
    const { fetchShare } = await import('../state/account');
    const deck = readShared(await fetchShare(ref.id));
    return deck ? { state: 'ok', deck } : { state: 'missing' };
  } catch { return { state: 'offline' }; }
}

/** The share the page was opened with, read once at start-up. */
export const initialShare = (): ShareRef | undefined => (typeof location === 'undefined' ? undefined : shareRefOf(location));

export function SharedDeckScreen({ share, toComments, onHome, onBuild, onCopy, onProfile, onMine, backLabel = 'Home' }: {
  share: ShareRef;
  /** It's a deck in your own list: open it there. */
  onMine?: () => void;
  /** Opened from a comment: go straight to the comments. */
  toComments?: boolean;
  onHome: () => void;
  /** Open a builder's @username profile. */
  onProfile?: (username: string) => void;
  /** Where the back button goes (Home, or Browse when opened from there). */
  backLabel?: string;
  /** Start a new deck with these commanders. */
  onBuild: (commanders: string[]) => void;
  /** Fork: copy the whole list into your decks (fork = the share it came from). */
  onCopy: (d: ParsedDeck, fork?: { id: string; by?: string }) => void;
}) {
  const shareId = 'id' in share ? share.id : undefined;
  const [meta, setMeta] = useDeckMeta(shareId);
  const [comments, setComments] = useState<number>();
  const commentsAt = useRef<HTMLDivElement>(null);
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [, setCardsReady] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const site = useStore((s) => s.settings.deckSite ?? 'moxfield');
  const logged = useRef(false);

  useEffect(() => {
    let live = true;
    void loadShare(share).then((l) => { if (live) setLoad(l); });
    return () => { live = false; };
  }, [share]);

  const deck = load.state === 'ok' ? load.deck : undefined;
  useEffect(() => {
    if (!deck) return;
    if (!logged.current) { logged.current = true; logEvent('share_opened', undefined, { commander: deck.commanders.join(' + '), data: { size: sharedCount(deck), bracket: deck.bracket } }); }
    let live = true;
    void getCards([...deck.commanders, ...(deck.companion ? [deck.companion] : []), ...deck.cards.map(([n]) => n)]).then(() => { if (live) setCardsReady((n) => n + 1); });
    return () => { live = false; };
  }, [deck]);

  if (!deck) {
    return (
      <div className="pad shared-deck">
        <PageBar title="Shared Deck" back={backLabel} onBack={onHome} />
        {load.state === 'loading' && <p className="muted">Loading the deck…</p>}
        {load.state === 'missing' && <><p>This link doesn’t point to a deck anymore.</p><button className="btn wide" onClick={onHome}>Build Your Own</button></>}
        {load.state === 'offline' && <><p>Couldn’t load the deck. Check your connection.</p><button className="btn wide" onClick={() => { setLoad({ state: 'loading' }); void loadShare(share).then(setLoad); }}>Try Again</button></>}
      </div>
    );
  }

  const main: DeckCard[] = deck.cards.map(([name, qty]) => ({ name, qty, board: 'main', addedBy: 'import' }));
  const groups = groupCards(main, 'type', 'mv');
  const landSplit = tappedSplit({ commanders: deck.commanders, cards: main });
  // The builder's chosen printings: pictures only (App clears this when another screen shows).
  setPrintDeck(deck.prints && {
    commanders: deck.commanders, companion: deck.companion, cards: main,
    printings: Object.fromEntries(Object.entries(deck.prints).flatMap(([n, id]) => {
      const c = cached(n);
      return c ? [[n, { id, images: imagesOf(id, c.images.length), set: c.set || '', setName: c.setName, rarity: c.rarity || '', scryfallUri: c.scryfallUri, priceUsd: c.priceUsd, priceEur: c.priceEur }]] : [];
    })),
  });
  const arts = deck.commanders.map((n) => artOf(cached(n))).filter(Boolean) as string[];
  const cmdr = deck.commanders.join(' + ');
  const openCard = open ? cached(open) : undefined;
  const copyList = async () => {
    const text = exportText(deck.commanders, main, site, deck.companion);
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { window.prompt('Copy the list', text); }
  };
  const note = (kind: 'build' | 'copy') => logEvent('share_copied', undefined, { commander: cmdr, data: { how: kind } });

  return (
    <div className="deck-page shared-deck">
      <PageBar title="Shared Deck" back={backLabel} onBack={onHome}
        right={shareId && meta?.safety && !meta.mine && <SafetyMenu deckId={shareId} by={meta.by} blocked={meta.blocked} onBlocked={(blocked) => setMeta({ ...meta, blocked })}
          mod={meta.mod ? { down: meta.down, onDown: (down) => setMeta({ ...meta, down }) } : undefined} />} />
      <header className="deck-hero" role="button" aria-label={`Open ${deck.commanders[0]}`} onClick={() => setOpen(deck.commanders[0])}>
        <div className="deck-hero-art" aria-hidden>{arts.map((a) => <span key={a} style={{ backgroundImage: `url("${a}")` }} />)}</div>
        <div className="deck-hero-body">
          <b className="deck-hero-name">{deck.name}</b>
          {deck.name !== cmdr && <span className="small">{cmdr}</span>}
          <div className="deck-hero-stats">
            <span><b>{sharedCount(deck)}</b> Cards</span>
            <span>{deck.format === 'pauper' ? <><b>Pauper</b> Commander</> : <><b>Bracket {deck.bracket}</b> {tuning.brackets[deck.bracket]?.label}</>}</span>
          </div>
        </div>
      </header>
      {shareId && meta?.listed && <DeckByline id={shareId} meta={meta} setMeta={setMeta} onProfile={(u) => onProfile?.(u)}
        comments={comments} onComments={() => commentsAt.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />}
      {deck.themes.length > 0 && <div className="chips shared-themes">{deck.themes.map((t) => <span key={t} className="chip">{t}</span>)}</div>}

      <div className="shared-cta">
        {onMine ? <button className="btn wide" onClick={onMine}>Open Your Deck</button>
          : <button className="btn wide" onClick={() => { note('build'); onBuild(deck.commanders); }}>Build Your Own</button>}
        <div className="row">
          <button className="btn ghost btn-icon" onClick={() => {
            note('copy');
            if (shareId && meta?.listed && !meta.mine) void import('../state/account').then((m) => m.countDeck(shareId, 'fork')).catch(() => undefined);
            onCopy(sharedToParsed(deck), shareId ? { id: shareId, by: meta?.by } : undefined);
          }}><Icon name="fork" size={16} /> Fork Deck</button>
          <button className="btn ghost" onClick={copyList}>{copied ? 'Copied' : `Copy for ${SITE_INFO[site].label}`}</button>
        </div>
        <p className="muted small">{onMine ? 'This is your deck, the way others see it.' : 'Build Your Own starts fresh with this commander. Fork copies this list so you can keep swiping on it.'}</p>
      </div>
      {meta?.listed && meta.primer && <Primer text={meta.primer} />}

      <div className="deck-groups layout-list">
        {groups.map((g) => (
          <section key={g.key} className="deck-group">
            <div className="group-head">{g.key === 'Lands'
              ? <LandsTitle count={g.count} split={landSplit} lands={g.count + landSplit.mdfc * tuning.lands.mdfcLandValue} />
              : <><span>{g.key}</span><span className="group-count">{g.count}</span></>}</div>
            <ul className="deck-list">{g.cards.map((dc) => {
              const c = cached(dc.name);
              return (
                <li key={dc.name} className="deck-row" onClick={() => setOpen(dc.name)}>
                  <span className="qty">{dc.qty}</span><span className="name">{dc.name}</span>
                  {c && <ManaCost cost={c.manaCost} />}
                </li>
              );
            })}</ul>
          </section>
        ))}
      </div>
      {accounts.social && shareId && meta?.listed && (
        <div ref={commentsAt}><Comments id={shareId} myDeck={meta.mine} focus={toComments} onProfile={(u) => onProfile?.(u)} onTotal={setComments} /></div>
      )}
      {openCard && (
        <Sheet onClose={() => setOpen(null)}>
          <div className="shared-card"><CardImage card={openCard} zoom /></div>
        </Sheet>
      )}
    </div>
  );
}

