import { tuning } from '../config/tuning';
import { goalFeatures } from './goal';
import { givesBody } from './goalBodies';

/**
 * What a "How did it play?" note asks for ("this deck needs haste enablers, too much ramp"). The goal box reads the
 * ideas; this decides which way each one points, since a note is half complaints: "not enough draw" wants draw, "too
 * many wipes" wants fewer. A part that says neither ("kept getting wiped") is only a note, never a guess.
 */
export interface NoteRead { f: string; up: boolean }

const SPLIT = /[,;.!?\n]+|\b(?:but|and|or|also|plus|though)\b/;
const NOT_ENOUGH = /(?:\b(?:not|never|hardly|barely)|n't)\b.*?\benough\b(?: of)?/;
const FINE = /\b(?:enough|plenty|(?:do|does|did)(?:n't| not) (?:need|want)(?: any)?(?: more)?)\b/; // it has what it needs: asks for nothing
const LESS = /\b(?:(?:way |far )?too (?:many|much)|no more|fewer|less|cut (?:down on|back on|some|the)|drop(?: some| the)?|take out)\b/;
const MORE = /\b(?:needs?|needed|more|lack(?:s|ed|ing)?|missing|could use|could have used|wants?|wish(?:ed)?|short on|light on|low on|without|add|no|zero|r[au]n(?:ning)? out of|never (?:saw|drew|found|had)|(?:did|could)n't (?:have|draw|see|find)|would (?:help|be (?:nice|good|great)))\b/g;
/** Whole complaints that name no mechanic. `slow:5` is the "Cards at 5+ mana" lean that Too Slow uses. */
const SAYS: [RegExp, NoteRead][] = [
  [/\br[au]n(?:ning)? out of (?:cards|gas|steam)\b|\btop ?-?decking\b|\bempty hand/, { f: 'role:draw', up: true }],
  [/\btoo slow\b|\bearly (?:plays?|game)\b|\blower curve\b|\bcheaper (?:cards|spells|stuff)\b|\btop[ -]heavy\b|\bclunky\b/, { f: 'slow:5', up: false }],
  [/(?:\b(?:no way to|hard to|cannot|can not)|n't) (?:deal with|answer|remove|get rid of|kill)\b/, { f: 'role:removal', up: true }],
];

/** The one idea a few words name. The goal box casts wide ("ramp" brings Landfall along); a note means just the thing it says. */
function idea(words: string): string[] {
  const gives = givesBody(words);
  if (gives) return [gives];
  if (/\b(?:answers?|interaction)\b/.test(words)) return ['role:removal'];
  if (/\blands?\b/.test(words) && !/\bextra\b|\bfall\b/.test(words)) return []; // the Lands tab's job
  const role = tuning.roles.find((r) => new RegExp(`\\b${r.key}\\b`).test(words)); // named outright: "ramp", "protection"
  if (role) return ['role:' + role.key];
  const fs = goalFeatures(words);
  const roles = fs.filter((f) => f.startsWith('role:'));
  if (roles.length) return roles.slice(0, 1);
  const named = fs.filter((f) => words.includes(f.slice(f.indexOf(':') + 1).replace(/-/g, ' '))).sort((a, b) => b.length - a.length);
  const f = named[0] ?? fs[0];
  if (!f) return [];
  const giver = f.startsWith('kw:') && givesBody(`${f.slice(3)} enablers`); // "more haste": cards that have it, and cards that hand it out
  return giver ? [giver, f] : [f];
}

const seen = new Map<string, NoteRead[]>();
export function noteReads(note: string | undefined): NoteRead[] {
  const text = (note || '').toLowerCase().replace(/[’`]/g, "'").trim();
  if (!text) return [];
  const hit = seen.get(text);
  if (hit) return hit;
  const out = new Map<string, NoteRead>();
  const add = (r: NoteRead) => { if (!out.has(r.f)) out.set(r.f, r); };
  let dir: boolean | undefined; // "too much ramp and draw": the second one goes the same way
  for (const part of text.split(SPLIT).map((x) => x.trim()).filter(Boolean)) {
    const said = SAYS.filter(([re]) => re.test(part));
    if (said.length) { said.forEach(([, r]) => add(r)); dir = undefined; continue; }
    const short = part.split(/\s+/).length <= 3;
    const none = NOT_ENOUGH.exec(part);
    const less = none ? null : LESS.exec(part);
    const more = none ?? (less || FINE.test(part) ? null : [...part.matchAll(MORE)].pop());
    const mark = less ?? more;
    if (!mark) {
      if (FINE.test(part) || !short) { dir = undefined; continue; }
      for (const f of idea(part)) add({ f, up: dir ?? true });
      continue;
    }
    dir = !less;
    const after = part.slice(mark.index! + mark[0].length).trim(), before = part.slice(0, mark.index).trim();
    for (const f of idea(after || before)) add({ f, up: dir });
  }
  const reads = [...out.values()];
  seen.set(text, reads);
  return reads;
}
