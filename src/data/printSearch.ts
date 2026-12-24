import type { Printing } from './types';
import { frontFace, isJunk, norm, printOf, trimCard } from './cards';
import { scryfallFetch } from './http';
import { tuning } from '../config/tuning';

/** Finding a card's printings on Scryfall, for the printing picker and for keeping chosen ones' prices fresh. */

const API = 'https://api.scryfall.com';

/** One printing in the picker. foilOnly: it was never sold nonfoil, so its price is the foil one. */
export interface PrintOption extends Printing { year?: string; foilOnly?: boolean }
export interface PrintPage { prints: PrintOption[]; total: number; next: string | null }

/* eslint-disable @typescript-eslint/no-explicit-any */
/** A chosen printing as the deck saves it. */
const slim = (raw: any): Printing => {
  const { flavorText: _f, ...p } = printOf(trimCard(raw), raw.collector_number);
  return p;
};

/** A card's paper printings, newest first, a page (175) at a time. Throws when Scryfall doesn't answer. */
export async function fetchPrints(name: string, next?: string): Promise<PrintPage> {
  const front = frontFace(name);
  const q = `!"${front.replace(/"/g, '')}" game:paper`;
  const res = await scryfallFetch(next || `${API}/cards/search?unique=prints&order=released&q=${encodeURIComponent(q)}`);
  if (res.status === 404) return { prints: [], total: 0, next: null };
  if (!res.ok) throw new Error(`printings: ${res.status}`);
  const json: any = await res.json();
  const prints = (json.data || [])
    .filter((r: any) => !isJunk(r) && r.border_color !== 'gold' && norm(frontFace(r.name || '')) === norm(front))
    .map((r: any): PrintOption => ({
      ...slim(r), year: r.released_at?.slice(0, 4),
      ...(Array.isArray(r.finishes) && r.finishes.length && !r.finishes.includes('nonfoil') ? { foilOnly: true } : {}),
    }))
    .filter((p: PrintOption) => p.images.length);
  return { prints, total: json.total_cards ?? prints.length, next: json.has_more ? json.next_page : null };
}

/** What gets saved on the deck for a picked option. */
export function toPick({ year: _y, foilOnly: _o, ...p }: PrintOption, now = Date.now()): Printing {
  return { ...p, at: now };
}

/** New prices for chosen printings last priced over tuning.budget.priceMaxAgeDays ago, by card name. Null when none are due. */
export async function refreshPicks(picks: Record<string, Printing> | undefined, now = Date.now()): Promise<Record<string, Printing> | null> {
  const old = Object.entries(picks || {}).filter(([, p]) => now - (p.at ?? 0) > tuning.budget.priceMaxAgeDays * 86400e3);
  const out: Record<string, Printing> = {};
  for (let i = 0; i < old.length; i += 75) {
    const batch = old.slice(i, i + 75);
    const res = await scryfallFetch(`${API}/cards/collection`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiers: batch.map(([, p]) => ({ id: p.id })) }),
    }, { background: true });
    if (!res.ok) break;
    const byId = new Map<string, any>(((await res.json()).data || []).map((r: any) => [r.id, r]));
    for (const [name, p] of batch) { const r = byId.get(p.id); if (r) out[name] = { ...slim(r), at: now }; }
  }
  return Object.keys(out).length ? out : null;
}
