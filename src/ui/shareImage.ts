import { GLYPHS } from './manaGlyphs';
import { tuning } from '../config/tuning';
import type { SharedDeck } from '../engine/share';

/**
 * "Built with SwipeForge" share image (Matt 2026-12-13): commander art, deck name, colors, bracket,
 * top themes and a few counts, with the site address at the bottom. Drawn on a canvas on the device,
 * 1080x1350 (fits Reddit, Discord and phone screens). No WotC marks besides the card art itself.
 */
export interface ShareImageInput {
  deck: SharedDeck;
  /** Art crop URL per commander (Scryfall). */
  art: (string | undefined)[];
  colors: string[];
  /** Short counts shown in a row: [label, value]. */
  counts: [string, string][];
  /** Site address printed at the bottom, without https://. */
  site: string;
}

const W = 1080, H = 1350;
const BG = '#110c0a', PANEL = '#1d1612', ACCENT = '#ff8a4c', ACCENT_LO = '#ef5a2c', TEXT = '#f6ece4', MUTED = '#b9a89b';
const MANA: Record<string, string> = { W: '#fffbd5', U: '#aae0fa', B: '#cbc2bf', R: '#f9aa8f', G: '#9bd3ae', C: '#ccc2c0' };
const DISPLAY = "'Bricolage Grotesque', system-ui, sans-serif";
const BODY = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';

function loadImage(src: string, cors = true): Promise<HTMLImageElement | undefined> {
  return new Promise((done) => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';
    const t = setTimeout(() => done(undefined), 8000);
    img.onload = () => { clearTimeout(t); done(img); };
    img.onerror = () => { clearTimeout(t); done(undefined); };
    img.src = src;
  });
}

/** Cover-fit an image into a box. */
function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height);
  const sw = w / s, sh = h / s;
  ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2.6, sw, sh, x, y, w, h);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Lines that fit a width, at most `max` lines, the last one cut with an ellipsis. */
export function wrapText(measure: (s: string) => number, text: string, width: number, max: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (measure(next) <= width || !cur) cur = next;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length <= max) return lines;
  const out = lines.slice(0, max);
  let last = out[max - 1];
  while (last && measure(last + '…') > width) last = last.slice(0, -1);
  out[max - 1] = last.trimEnd() + '…';
  return out;
}

function manaSymbol(ctx: CanvasRenderingContext2D, k: string, cx: number, cy: number, r: number) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.85)';
  ctx.beginPath(); ctx.arc(cx - r * 0.07, cy + r * 0.1, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = MANA[k] || MANA.C;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  const d = GLYPHS[k];
  if (d && typeof Path2D !== 'undefined') {
    const s = (r * 1.25) / 32;
    ctx.translate(cx - 16 * s, cy - 16 * s);
    ctx.scale(s, s);
    ctx.fillStyle = '#0d0f0f';
    ctx.fill(new Path2D(d));
  }
  ctx.restore();
}

export async function drawShareImage(input: ShareImageInput): Promise<HTMLCanvasElement> {
  const { deck } = input;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  try { await document.fonts?.load(`800 80px ${DISPLAY}`); } catch { /* falls back to system font */ }

  // Background
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);

  // Commander art: one image full width, partners split side by side.
  const ART_H = 760;
  const imgs = await Promise.all(input.art.slice(0, 2).map((u) => (u ? loadImage(u) : Promise.resolve(undefined))));
  const shown = imgs.filter((i): i is HTMLImageElement => !!i);
  if (shown.length) {
    const w = W / shown.length;
    shown.forEach((img, i) => cover(ctx, img, i * w, 0, w, ART_H));
    if (shown.length > 1) { ctx.fillStyle = BG; ctx.fillRect(W / 2 - 3, 0, 6, ART_H); }
  } else {
    const g = ctx.createRadialGradient(W / 2, ART_H, 40, W / 2, ART_H, 900);
    g.addColorStop(0, ACCENT_LO); g.addColorStop(0.45, '#4a1d0c'); g.addColorStop(1, BG);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, ART_H);
  }
  // Fade the art into the page.
  const fade = ctx.createLinearGradient(0, ART_H - 360, 0, ART_H);
  fade.addColorStop(0, 'rgba(17,12,10,0)'); fade.addColorStop(1, BG);
  ctx.fillStyle = fade; ctx.fillRect(0, ART_H - 360, W, 362);
  const top = ctx.createLinearGradient(0, 0, 0, 140);
  top.addColorStop(0, 'rgba(17,12,10,.55)'); top.addColorStop(1, 'rgba(17,12,10,0)');
  ctx.fillStyle = top; ctx.fillRect(0, 0, W, 140);

  const X = 72;
  let y = 640;

  // Deck name
  ctx.fillStyle = TEXT;
  ctx.textBaseline = 'alphabetic';
  let size = 84;
  ctx.font = `800 ${size}px ${DISPLAY}`;
  let lines = wrapText((s) => ctx.measureText(s).width, deck.name, W - X * 2, 2);
  if (lines.length > 1) { size = 70; ctx.font = `800 ${size}px ${DISPLAY}`; lines = wrapText((s) => ctx.measureText(s).width, deck.name, W - X * 2, 2); }
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 18;
  for (const l of lines) { ctx.fillText(l, X, y); y += size * 1.05; }
  ctx.shadowBlur = 0;

  // Commander names (only when the deck has its own nickname)
  const cmdr = deck.commanders.join(' + ');
  if (deck.name !== cmdr) {
    ctx.font = `500 36px ${BODY}`;
    ctx.fillStyle = MUTED;
    const [c] = wrapText((s) => ctx.measureText(s).width, cmdr, W - X * 2, 1);
    ctx.fillText(c, X, y + 4);
    y += 56;
  } else y += 8;

  // Colors + bracket + size
  y += 30;
  let x = X + 26;
  for (const c of input.colors) { manaSymbol(ctx, c, x, y, 26); x += 64; }
  x = x - 64 + 26 + 24; // just past the last symbol
  ctx.font = `600 34px ${BODY}`;
  ctx.fillStyle = TEXT;
  const meta = deck.format === 'pauper' ? 'Pauper Commander' : `Bracket ${deck.bracket} · ${tuning.brackets[deck.bracket]?.label ?? ''}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(meta, x, y + 2);
  ctx.textBaseline = 'alphabetic';
  y += 60;

  // Theme chips
  if (deck.themes.length) {
    ctx.font = `600 32px ${BODY}`;
    x = X;
    for (const t of deck.themes) {
      const w = ctx.measureText(t).width + 48;
      if (x + w > W - X) break;
      roundRect(ctx, x, y, w, 60, 30);
      ctx.fillStyle = 'rgba(255,138,76,.14)'; ctx.fill();
      ctx.strokeStyle = ACCENT; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#ffd2b8';
      ctx.textBaseline = 'middle';
      ctx.fillText(t, x + 24, y + 31);
      ctx.textBaseline = 'alphabetic';
      x += w + 16;
    }
    y += 92;
  }

  // Counts
  const counts = input.counts.slice(0, 4);
  if (counts.length) {
    const gap = 18, bw = (W - X * 2 - gap * (counts.length - 1)) / counts.length, bh = 128;
    counts.forEach(([label, val], i) => {
      const bx = X + i * (bw + gap);
      roundRect(ctx, bx, y, bw, bh, 22);
      ctx.fillStyle = PANEL; ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = TEXT; ctx.font = `800 52px ${DISPLAY}`;
      ctx.fillText(val, bx + bw / 2, y + 66);
      ctx.fillStyle = MUTED; ctx.font = `500 26px ${BODY}`;
      ctx.fillText(label, bx + bw / 2, y + 104);
      ctx.textAlign = 'left';
    });
  }

  // Footer: logo, "Built with SwipeForge", address.
  const FY = H - 70;
  ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(X, FY - 66, W - X * 2, 2);
  const logo = await loadImage('./icon.svg', false);
  if (logo) ctx.drawImage(logo, X, FY - 40, 64, 64);
  ctx.textBaseline = 'middle';
  ctx.font = `600 32px ${BODY}`; ctx.fillStyle = MUTED;
  ctx.fillText('Built with', X + 84, FY - 7);
  const bw = ctx.measureText('Built with ').width;
  ctx.font = `800 34px ${DISPLAY}`; ctx.fillStyle = TEXT;
  ctx.fillText('Swipe', X + 84 + bw, FY - 8);
  ctx.fillStyle = ACCENT;
  ctx.fillText('Forge', X + 84 + bw + ctx.measureText('Swipe').width, FY - 8);
  ctx.textAlign = 'right'; ctx.font = `600 32px ${BODY}`; ctx.fillStyle = ACCENT;
  ctx.fillText(input.site, W - X, FY - 7);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  return canvas;
}

/** PNG of the canvas; undefined when the art couldn't be read back (shouldn't happen with Scryfall's open images). */
export function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob | undefined> {
  return new Promise((done) => {
    try { canvas.toBlob((b) => done(b ?? undefined), 'image/png'); } catch { done(undefined); }
  });
}
