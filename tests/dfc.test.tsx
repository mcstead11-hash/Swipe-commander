import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { trimCard } from '../src/data/cards';
import { CardImage } from '../src/ui/SwipeStack';
import { readFileSync } from 'node:fs';

// A transform card as Scryfall sends it: no top-level image_uris, one per face.
const raw = {
  id: 'x', oracle_id: 'o', name: 'Front // Back', layout: 'transform', cmc: 3, type_line: 'Creature — Human // Creature — Werewolf',
  color_identity: ['R'], legalities: { commander: 'legal' }, keywords: [],
  card_faces: [
    { name: 'Front', mana_cost: '{2}{R}', type_line: 'Creature — Human', oracle_text: 'Front text.', image_uris: { normal: 'https://img/front.jpg' } },
    { name: 'Back', mana_cost: '', type_line: 'Creature — Werewolf', oracle_text: 'Back text.', image_uris: { normal: 'https://img/back.jpg' } },
  ],
};

describe('double-faced swipe card', () => {
  it('takes each face image when there is no top-level image', () => {
    expect(trimCard(raw).images).toEqual(['https://img/front.jpg', 'https://img/back.jpg']);
  });
  it('renders the front face with a size that never depends on the picture loading', () => {
    const html = renderToStaticMarkup(<CardImage card={trimCard(raw)} />);
    expect(html).toContain('card-flip');
    expect(html).toContain('src="https://img/front.jpg"');
    expect(html).toContain('width="488"');
    expect(html).toContain('flip-btn');
    // The flip box is sized from the stack (container units), not from the image inside it (iPhone showed it at zero width).
    const css = readFileSync('src/ui/styles.css', 'utf8');
    expect(css).toMatch(/\.stack-card \{ container-type: size; \}/);
    expect(css).toMatch(/\.card-flip \{[^}]*width: min\(100cqw/);
    expect(css).toMatch(/\.card-flip > \.face-img \{ position: absolute; inset: 0;/);
  });
  it('a card with no images shows its text, never a blank', () => {
    const html = renderToStaticMarkup(<CardImage card={{ ...trimCard(raw), images: [] }} />);
    expect(html).toContain('card-fallback');
    expect(html).toContain('Front // Back');
  });
});
