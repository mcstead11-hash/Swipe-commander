/**
 * Static public pages (help, what's new, terms, about), written into dist at build time by vite.config.ts
 * from the same content the app shows. Plain HTML, no JS, styled like privacy.html.
 */
import { HELP } from './help';
import { CHANGES } from './changes';
import { TERMS, TERMS_UPDATED } from './terms';
import { ABOUT } from './about';

export const FAN_CONTENT = 'SwipeForge is unofficial Fan Content permitted under the Fan Content Policy. Not approved or endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const NAV: [file: string, label: string][] = [
  ['about.html', 'About'], ['help.html', 'Help'], ['whats-new.html', 'What\'s New'], ['privacy.html', 'Privacy'], ['terms.html', 'Terms'],
];

export const PAGE_STYLE = `
  :root { color-scheme: dark; }
  body { margin: 0; background: #110c0a; color: #efe6df; font: 16px/1.6 system-ui, -apple-system, Segoe UI, sans-serif; }
  main { max-width: 680px; margin: 0 auto; padding: 24px 20px 48px; }
  header.top { display: flex; align-items: center; gap: 10px; }
  header.top a.brand { display: flex; align-items: center; gap: 10px; color: #efe6df; text-decoration: none; font-weight: 800; font-size: 18px; }
  header.top a.brand span { color: #ff8a4c; }
  header.top a.open { margin-left: auto; background: #ef5a2c; color: #fff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 8px 14px; border-radius: 10px; }
  h1 { font-size: 30px; line-height: 1.2; margin: 28px 0 6px; }
  h2 { font-size: 19px; margin: 30px 0 8px; color: #ff8a4c; }
  h3 { font-size: 16px; margin: 0; }
  p, li { color: #cdbfb5; } a { color: #ff8a4c; }
  .muted { color: #a8968a; font-size: 14px; }
  details { border-top: 1px solid #2b211c; padding: 10px 0; }
  details summary { cursor: pointer; font-weight: 600; color: #efe6df; list-style: none; }
  details summary::-webkit-details-marker { display: none; }
  details summary::after { content: '+'; float: right; color: #a8968a; }
  details[open] summary::after { content: '–'; }
  details p { margin: 6px 0 0; }
  .release { border-top: 1px solid #2b211c; padding-top: 6px; }
  .release ul { padding-left: 20px; margin: 6px 0 0; }
  .steps { display: grid; gap: 12px; padding: 0; list-style: none; counter-reset: s; }
  .steps li { background: #1b1411; border: 1px solid #2b211c; border-radius: 14px; padding: 14px 16px; counter-increment: s; }
  .steps li h3::before { content: counter(s) '. '; color: #ff8a4c; }
  .steps li p { margin: 4px 0 0; }
  .cta { display: inline-block; margin-top: 8px; background: #ef5a2c; color: #fff; text-decoration: none; font-weight: 700; padding: 13px 24px; border-radius: 12px; }
  footer { margin-top: 48px; border-top: 1px solid #2b211c; padding-top: 16px; }
  footer nav { display: flex; flex-wrap: wrap; gap: 6px 16px; }
  footer p { font-size: 12px; color: #8a7a6f; }
`;

function page(file: string, title: string, description: string, body: string, siteUrl: string) {
  const nav = NAV.map(([f, l]) => f === file ? `<span>${esc(l)}</span>` : `<a href="./${f}">${esc(l)}</a>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)} · SwipeForge</title>
<meta name="description" content="${esc(description)}" />
<link rel="canonical" href="${siteUrl}${file}" />
<meta property="og:title" content="${esc(title)} · SwipeForge" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:image" content="${siteUrl}og.png" />
<meta name="theme-color" content="#110c0a" />
<link rel="icon" href="./icon.svg" />
<style>${PAGE_STYLE}</style>
</head>
<body>
<main>
  <header class="top">
    <a class="brand" href="./about.html"><img src="./icon.svg" alt="" width="36" height="36" /><b>Swipe<span>Forge</span></b></a>
    <a class="open" href="./">Open the App</a>
  </header>
${body}
  <footer>
    <nav>${nav}</nav>
    <p>${esc(FAN_CONTENT)}</p>
  </footer>
</main>
</body>
</html>
`;
}

export function helpPage(siteUrl: string) {
  const body = `  <h1>Help &amp; FAQ</h1>
  <p class="muted">Quick answers. Still stuck? Use Feedback in the app.</p>
${HELP.map((s) => `  <h2>${esc(s.title)}</h2>
${s.items.map((i) => `  <details><summary>${esc(i.q)}</summary><p>${esc(i.a)}</p></details>`).join('\n')}`).join('\n')}`;
  return page('help.html', 'Help & FAQ', 'How to swipe, where suggestions come from, spice, brackets, budgets, accounts and more.', body, siteUrl);
}

export function whatsNewPage(siteUrl: string) {
  const body = `  <h1>What's New</h1>
${CHANGES.map((r) => `  <section class="release">
    <h2>${esc(r.title)}</h2>
    <div class="muted">${esc(r.date)}</div>
    <ul>${r.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
  </section>`).join('\n')}`;
  return page('whats-new.html', 'What\'s New', 'Recent updates to SwipeForge, the swipe-to-build Commander deck builder.', body, siteUrl);
}

export function termsPage(siteUrl: string) {
  const body = `  <h1>Terms of Use</h1>
  <p class="muted">Last updated ${esc(TERMS_UPDATED)}.</p>
${TERMS.map((s) => `  <h2>${esc(s.title)}</h2>
${s.body.map((p) => `  <p>${esc(p)}</p>`).join('\n')}`).join('\n')}`;
  return page('terms.html', 'Terms of Use', 'The plain-language terms for using SwipeForge.', body, siteUrl);
}

export function aboutPage(siteUrl: string) {
  const body = `  <h1>Build a Commander deck one swipe at a time.</h1>
  <p>${esc(ABOUT.lead)}</p>
  <a class="cta" href="./">Start a Deck</a>
  <h2>How It Works</h2>
  <ol class="steps">${ABOUT.steps.map((s) => `<li><h3>${esc(s.title)}</h3><p>${esc(s.body)}</p></li>`).join('')}</ol>
  <h2>What You Get</h2>
  <ul>${ABOUT.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
  <h2>Credits</h2>
  <p>${esc(ABOUT.credits)}</p>`;
  return page('about.html', 'About', 'SwipeForge is a free web app for building Magic: The Gathering Commander decks by swiping. Suggestions blend EDHREC, Scryfall and Commander Spellbook and learn from every swipe.', body, siteUrl);
}

export const STATIC_PAGES = { 'help.html': helpPage, 'whats-new.html': whatsNewPage, 'terms.html': termsPage, 'about.html': aboutPage } as const;
