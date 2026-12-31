import { onScreen } from './motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { StatsStart } from './OverviewView';
import { useStore } from '../state/store';
import { analyze, curveByType, statsLine, TYPES, typePlural } from '../engine/analytics';
import { fmt, colorName, needsCleanWipe } from '../engine/stats';
import { CardList } from './CardList';
import { RoleRow } from './RoleRows';
import { ManaSymbol } from './Mana';
import { tuning } from '../config/tuning';
import { cached } from '../data/cards';
import type { Card } from '../data/types';
import { useStats } from './hooks';
import { SwipeView } from './SwipeView';
import { Guide } from './Guide';
import { Sheet, CardDetails, SwapSheet, themeSteerPatch } from './Sheets';
import { themeBalance, type Side } from '../engine/themeBalance';
import { deckChecks, guidedOn } from '../engine/checks';
import { BudgetTracker } from './Budget';
import { ValueSection } from './Value';
import { OpeningHand } from './OpeningHand';
import { GameNights } from './GameNights';
import { lazyNamed, Lazy } from './lazy';

const GamesSheet = lazyNamed(() => import('./Games'), 'GamesSheet');

export function Bar({ have, want, label, right, overOk }: { have: number; want: number; label: React.ReactNode; right?: React.ReactNode; overOk?: boolean }) {
  const pct = want ? Math.min(100, (have / want) * 100) : 0;
  const over = !overOk && want > 0 && have > want;
  return (
    <div className="bar-row">
      <div className="bar-label"><span>{label}</span><span className="muted">{right ?? `${+have.toFixed(1)} / ${want}`}</span></div>
      <div className="bar"><div className={'bar-fill' + (over ? ' over' : '')} style={{ width: pct + '%' }} /></div>
    </div>
  );
}

const typeColor = (label: string) => ({ '--type': `var(--type-${label.toLowerCase()})` }) as React.CSSProperties;
const INTERACTION_WORD: Record<string, string> = { removal: 'removal', wipe: 'mass interaction', counter: 'counters' };

/** Stats tab: role counts vs. your typical decks, curve, colors, types and themes. Tap anything to see its cards. */
export function StatsView({ start }: { /** Open on one role: its cards, or swiping more of it. */ start?: StatsStart }) {
  const { deck, stats } = useStats();
  const { baseline, identity, updateDeck, settings } = useStore();
  const [open, setOpen] = useState<string | null>(start && !start.swipe ? 'role:' + start.role : null);
  const [card, setCard] = useState<string | null>(null);
  const [swap, setSwap] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);
  const [finding, setFinding] = useState<number>(); // Find Cards for a game's note
  const [swipeRole, setSwipeRole] = useState<string | null>(start?.swipe ? start.role : null);
  // Came here for one role: bring it into view.
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => { page.current?.querySelector('.stats-drawer')?.previousElementSibling?.scrollIntoView({ block: 'start' }); }, []);
  const [swipeType, setSwipeType] = useState<string | null>(null);
  const [picked, setCurveTypes] = useState<string[]>([]);
  const a = useMemo(() => (deck && stats ? analyze(deck, baseline, identity, stats) : null), [deck, stats, baseline, identity]);
  const checks = useMemo(() => (deck && guidedOn(settings) ? deckChecks(deck.cards.filter((c) => c.board === 'main').map((c) => cached(c.name)).filter((c): c is Card => !!c)) : []), [deck, settings]);
  if (!deck || !a) return null;
  const toggle = (k: string) => setOpen(open === k ? null : k);

  if (swipeRole) {
    const r = a.roles.find((x) => x.key === swipeRole)!;
    return (
      <SwipeView
        filter={{ kind: 'role', role: swipeRole }}
        header={
          <div className="subhead">
            <button className="link" onClick={() => setSwipeRole(null)}>‹ Stats</button>
            <span>{r.label}: {+r.count.toFixed(1)} / {r.target}</span>
          </div>
        }
      />
    );
  }

  if (swipeType) {
    return (
      <SwipeView
        filter={{ kind: 'type', type: swipeType }}
        header={
          <div className="subhead">
            <button className="link" onClick={() => setSwipeType(null)}>‹ Stats</button>
            <span>{typePlural(swipeType)}: {a.types.find((x) => x.label === swipeType)?.count ?? 0}</span>
          </div>
        }
      />
    );
  }

  const openType = TYPES.find((label) => open === 'type:' + label);
  const t = a.curve.target;
  // Types toggled on the curve. One that's no longer in the deck has no toggle, so it drops out.
  const curveTypes = picked.filter((x) => a.types.some((y) => y.label === x));
  const split = curveTypes.length ? curveByType(deck, curveTypes) : undefined;
  const maxCurve = Math.max(...a.curve.counts, ...t, 1);
  const openCard = card ? cached(card) : undefined;
  const balance = themeBalance(deck);
  // Light / Missing wait until the deck has some shape; a 5-card deck isn't "missing" anything yet.
  const early = a.stats.size < tuning.analytics.flagsFrom;
  const line = early ? '' : statsLine(a);
  // Board wipes: at least one should clear every creature, no exceptions for flying or toughness (tuning.wipes).
  const wipeRow = a.roles.find((x) => x.key === 'wipe');
  const clean = a.stats.cleanWipes || [];
  const noCleanWipe = !!wipeRow && needsCleanWipe(a.stats, wipeRow.target) && a.stats.size >= tuning.wipes.noteFrom;
  const wipeNote = !wipeRow || !wipeRow.target ? ''
    : clean.length ? `Clears every creature: ${clean.join(', ')}.`
    : `${wipeRow.cards.length ? 'None of these clears every creature. ' : ''}Most decks want at least one wipe that destroys or exiles all creatures, flyers and big ones too. Swiping more board wipes leads with those.`;

  return (
    <div className="pad overview stats" ref={page}>
      {!start && <Guide id="stats" />}
      <GameNights key={deck.id} deck={deck} onAdd={() => setLogging(true)} onFind={setFinding} onSwap={setSwap} onOpenCard={setCard} />
      {logging && <Lazy quiet><GamesSheet onClose={() => setLogging(false)} /></Lazy>}
      {finding && <Lazy quiet><GamesSheet find={finding} onClose={() => setFinding(undefined)} /></Lazy>}
      {swap && <SwapSheet name={swap} onClose={() => setSwap(null)} />}
      {line && <p className="stats-line">{line}</p>}
      <div className="ov-cols">
        <div>
          {deck.budgetDeck && stats ? (
            <section className="panel">
              <h5>Budget</h5>
              <BudgetTracker deck={deck} stats={stats} detailed onOpenCard={setCard} />
            </section>
          ) : null}
          <section className="panel st-roles" ref={onScreen}>
            <h5>Roles</h5>
            {a.roles.map((r) => (
              <div key={r.key}>
                <RoleRow label={<>{r.label}{r.key === 'wipe' && noCleanWipe && r.level !== 'light' && <span className="level light">No Full Wipe</span>}</>}
                  have={r.count} want={r.target} level={early && r.level === 'light' ? 'ok' : r.level} open={open === 'role:' + r.key} onClick={() => toggle('role:' + r.key)} />
                {open === 'role:' + r.key && (
                  <div className="stats-drawer">
                    <CardList cards={r.cards} onOpen={setCard} dim={r.conditional} />
                    <div className="row">
                      <button className="btn ghost wide" onClick={() => setSwipeRole(r.key)}>Swipe More {r.label}</button>
                    </div>
                    {r.key === 'wipe' && wipeNote && <p className="muted small">{wipeNote}</p>}
                    {r.key === 'removal' && a.stats.removalFromCounters > 0 && <p className="muted small">Includes {+a.stats.removalFromCounters.toFixed(1)} from extra counterspells.</p>}
                    {r.conditional.length > 0 && <p className="muted small">Conditional cards count as half.</p>}
                    {r.cards.length > 0 && <p className="muted small">{r.fromOtags} of {r.cards.length} tagged by Scryfall, the rest read from card text.</p>}
                  </div>
                )}
              </div>
            ))}
            <RoleRow label={<>Interaction <span className="muted small">{a.interaction.roles.map((r) => INTERACTION_WORD[r] || r).join(', ')}</span></>} have={0} want={0} level="ok" bare
              right={<b>{a.interaction.count}</b>} open={open === 'interaction'} onClick={() => toggle('interaction')} />
            {open === 'interaction' && <div className="stats-drawer"><CardList cards={a.interaction.cards} onOpen={setCard} /></div>}

            <RoleRow label="Lands" have={a.lands.effective} want={a.lands.target} level={a.stats.size >= 60 ? a.lands.level : 'ok'} open={open === 'lands'} onClick={() => toggle('lands')} />
            {open === 'lands' && (
              <div className="stats-drawer">
                <p className="small">{a.lands.basics} basic, {a.lands.nonbasics} nonbasic{a.lands.mdfcs.length ? `, ${a.lands.mdfcs.length} spell/land MDFC${a.lands.mdfcs.length > 1 ? 's' : ''}` : ''}.</p>
                {a.lands.mdfcs.length > 0 && <CardList cards={a.lands.mdfcs} onOpen={setCard} />}
              </div>
            )}
            <p className="muted small stats-key">The mark is {baseline.deckCount ? `your ${baseline.deckCount} favorite decks` : 'a typical deck'}. Tap a row for its cards.</p>
          </section>
          {checks.length > 0 && (
            <section className="panel st-late" ref={onScreen}>
              <h5>Checks</h5>
              {checks.map((c) => (
                <div key={c.key}>
                  <RoleRow label={<>{c.label}{!c.ok && !early && <span className="level light">Missing</span>}</>} have={c.count} want={c.want} level={!c.ok && !early ? 'light' : 'ok'} open={open === 'check:' + c.key} onClick={() => toggle('check:' + c.key)} />
                  {open === 'check:' + c.key && (
                    <div className="stats-drawer">
                      <p className="muted small">{c.hint}.</p>
                      <CardList cards={c.cards} onOpen={setCard} />
                    </div>
                  )}
                </div>
              ))}
              <div className="muted small">Suggestions nudge toward anything missing.</div>
            </section>
          )}
          {balance.length > 0 && (
            <section className="panel st-late" ref={onScreen}>
              <h5>Payoffs and Enablers</h5>
              {balance.map((r) => {
                const want = Math.round(r.ratio * Math.max(1, r.payoffs.length));
                const set = (side: Side | undefined) => updateDeck(themeSteerPatch(deck?.themeSteer, r.key, side));
                return (
                  <div key={r.key} className="balance-row">
                    <div className="bar-label">
                      <span>{r.label}</span>
                      <span className="muted small">{r.short && !r.asked ? `Short on ${r.short === 'enabler' ? 'enablers' : 'payoffs'}` : ''}</span>
                    </div>
                    <div className="chips">
                      <button className={'chip' + (open === 'bal:' + r.key + ':payoff' ? ' on' : '')} onClick={() => toggle('bal:' + r.key + ':payoff')}>Payoffs {r.payoffs.length}</button>
                      <button className={'chip' + (open === 'bal:' + r.key + ':enabler' ? ' on' : '')} onClick={() => toggle('bal:' + r.key + ':enabler')}>Enablers {r.enablers.length}<span className="muted"> / about {want}</span></button>
                    </div>
                    {open === 'bal:' + r.key + ':payoff' && <div className="stats-drawer"><CardList cards={r.payoffs} onOpen={setCard} /></div>}
                    {open === 'bal:' + r.key + ':enabler' && <div className="stats-drawer"><CardList cards={r.enablers} onOpen={setCard} /></div>}
                    <div className="seg small" role="group" aria-label={`Steer ${r.label}`}>
                      <button className={!r.asked ? 'on' : ''} onClick={() => set(undefined)}>Balanced</button>
                      <button className={r.asked === 'enabler' ? 'on' : ''} onClick={() => set('enabler')}>More Enablers</button>
                      <button className={r.asked === 'payoff' ? 'on' : ''} onClick={() => set('payoff')}>More Payoffs</button>
                    </div>
                  </div>
                );
              })}
            </section>
          )}
        </div>
        <div>
          <section className="panel">
            <h5>Mana Curve</h5>
            {a.types.length > 1 && (
              <div className="chips curve-types" role="group" aria-label="Card types on the curve">
                {a.types.map(({ label }) => (
                  <button key={label} className={'chip small' + (curveTypes.includes(label) ? ' picked' : '')} style={typeColor(label)} aria-pressed={curveTypes.includes(label)}
                    onClick={() => setCurveTypes(curveTypes.includes(label) ? curveTypes.filter((x) => x !== label) : [...curveTypes, label])}><i className="swatch" />{typePlural(label)}</button>
                ))}
              </div>
            )}
            <div className="curve" ref={onScreen}>
              {(split?.counts ?? a.curve.counts).map((n, mv) => {
                const parts = split?.stacks.filter((s) => s.counts[mv]) ?? [];
                const detail = parts.map((s) => `${s.counts[mv]} ${s.counts[mv] === 1 ? s.label : typePlural(s.label)}`).join(', ');
                return (
                  <button key={mv} className={'curve-col' + (open === 'mv:' + mv ? ' on' : '')} onClick={() => toggle('mv:' + mv)} title={detail || undefined}
                    aria-label={`${n} cards at ${mv === 6 ? '6 or more' : mv}${detail ? `: ${detail}` : ''}`}>
                    <div className="curve-bars">
                      {split ? (
                        <>
                          <div className="curve-bar rest" style={{ height: `${(a.curve.counts[mv] / maxCurve) * 100}%` }} />
                          <div className="curve-stack" style={{ height: `${(n / maxCurve) * 100}%` }}>
                            {parts.map((s) => (
                              <div key={s.label} className="curve-part" style={{ ...typeColor(s.label), flexGrow: s.counts[mv] }}>
                                {parts.length > 1 && s.counts[mv] / maxCurve >= tuning.analytics.stackLabelFrom ? s.counts[mv] : ''}
                              </div>
                            ))}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="curve-target" style={{ height: `${((t[mv] || 0) / maxCurve) * 100}%` }} />
                          <div className="curve-bar" style={{ height: `${(n / maxCurve) * 100}%` }} />
                        </>
                      )}
                    </div>
                    <div className="small">{n}</div>
                    <div className="muted small">{mv === 6 ? '6+' : mv}</div>
                  </button>
                );
              })}
            </div>
            <div className="muted small">
              Average mana value {(split?.avgMv ?? a.stats.avgMv).toFixed(2)}. {split ? 'Faded is the whole deck.' : 'Outline is a typical curve.'}
              {split?.shared.map(([as, also]) => ` ${also} ${typePlural(as).toLowerCase()} count as ${typePlural(as).toLowerCase()}.`)}
            </div>
            {open?.startsWith('mv:') && (
              <div className="stats-drawer">
                <CardList cards={(split?.cards ?? a.curve.cards)[Number(open.slice(3))]} onOpen={setCard} empty="No cards at this mana value" />
              </div>
            )}
          </section>
          <section className="panel">
            <h5>Card Types</h5>
            <div className="chips">
              {TYPES.map((label) => (
                <button key={label} className={'chip' + (open === 'type:' + label ? ' on' : '')} onClick={() => toggle('type:' + label)}>{typePlural(label)} {a.types.find((x) => x.label === label)?.count ?? 0}</button>
              ))}
            </div>
            {openType && (
              <div className="stats-drawer">
                <div className="row">
                  <button className="btn ghost wide" onClick={() => setSwipeType(openType)}>Swipe {typePlural(openType)}</button>
                </div>
                <CardList cards={a.types.find((x) => x.label === openType)?.cards ?? []} onOpen={setCard} />
              </div>
            )}
          </section>
          {stats && <section className="panel"><ValueSection deck={deck} stats={stats} onOpenCard={setCard} /></section>}
          <section className="panel"><OpeningHand deck={deck} identity={identity} /></section>
          <section className="panel">
            <h5>Colors: Pips vs. Sources</h5>
            {a.colors.map((c) => (
              <div key={c.color}>
                <RoleRow label={<><ManaSymbol s={c.color} className="inline" /> {colorName(c.color)}</>} have={c.sources} want={Math.max(c.want, 1)} level={c.low ? 'light' : 'ok'}
                  right={<><b>{fmt(c.sources)}</b> source{c.sources === 1 ? '' : 's'} · {c.pips} pip{c.pips === 1 ? '' : 's'}</>} />
                {c.low && <p className="muted small stats-note">Aim for about {c.want} {colorName(c.color).toLowerCase()} sources{c.heaviest ? `; ${c.heaviest.name} needs ${c.heaviest.pips} pips` : ''}.</p>}
              </div>
            ))}
            <div className="muted small">The mark is what your pips call for. Rocks and dorks count half.</div>
          </section>
          <section className="panel">
            <h5>Top Themes</h5>
            {a.themes.length ? (
              <>
                <div className="chips">
                  {a.themes.map((x) => (
                    <button key={x.key} className={'chip' + (open === 'theme:' + x.key ? ' on' : '')} onClick={() => toggle('theme:' + x.key)}>{x.label} {x.count}</button>
                  ))}
                </div>
                {open?.startsWith('theme:') && <div className="stats-drawer"><CardList cards={a.themes.find((x) => 'theme:' + x.key === open)?.cards || []} onOpen={setCard} /></div>}
              </>
            ) : <p className="muted small">Themes show up once a few cards share one.</p>}
          </section>
        </div>
      </div>

      {openCard && (
        <Sheet onClose={() => setCard(null)}>
          <CardDetails card={openCard} />
        </Sheet>
      )}
    </div>
  );
}
