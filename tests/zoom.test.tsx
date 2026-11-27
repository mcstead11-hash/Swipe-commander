import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { CardImage, Zoomable } from '../src/ui/SwipeStack';

const card = { name: 'Erica Ortegas, Plucky Pilot', images: ['https://img/erica.jpg'], manaCost: '{3}{R}', typeLine: 'Legendary Creature', oracle: 'Haste' } as never;

describe('tap to magnify on small cards', () => {
  it('wraps the card in a tappable box only when asked', () => {
    expect(renderToStaticMarkup(<CardImage card={card} className="thumb" />)).not.toContain('zoomable');
    const html = renderToStaticMarkup(<CardImage card={card} className="thumb" zoom />);
    expect(html).toContain('class="zoomable"');
    expect(html).toContain('aria-label="Magnify Erica Ortegas, Plucky Pilot"');
  });
  it('the deck list art crop keeps its own class', () => {
    expect(renderToStaticMarkup(<Zoomable card={card} className="row-art"><img alt="" /></Zoomable>)).toContain('class="row-art zoomable"');
    expect(renderToStaticMarkup(<Zoomable className="row-art"><img alt="" /></Zoomable>)).not.toContain('zoomable');
  });
  it('the wrapper is a real box, since card images ignore taps', () => {
    const css = readFileSync('src/ui/styles.css', 'utf8');
    expect(css).toMatch(/\.card-img \{[^}]*pointer-events: none/);
    expect(css).toMatch(/\.zoomable \{ display: block;/);
  });
  it('the card details sheet thumbnail magnifies', () => {
    expect(readFileSync('src/ui/Sheets.tsx', 'utf8')).toContain('<CardImage card={card} className="thumb" zoom />');
  });
});
