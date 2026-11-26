import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ManaCost, ManaText } from '../src/ui/Mana';

describe('mana symbols', () => {
  it('draws one symbol per cost symbol, front face only', () => {
    const html = renderToStaticMarkup(<ManaCost cost="{2}{W}{U} // {3}{B}" />);
    expect(html.match(/<svg/g)?.length).toBe(3);
    expect(html).toContain('aria-label="{W}"');
    expect(html).not.toContain('aria-label="{B}"');
  });
  it('splits hybrids and keeps unknown symbols as text', () => {
    const html = renderToStaticMarkup(<ManaCost cost="{G/U}{HW}" />);
    expect(html).toContain('#9bd3ae');
    expect(html).toContain('#aae0fa');
    expect(html).toContain('>HW</text>');
  });
  it('replaces symbols inside oracle text', () => {
    const html = renderToStaticMarkup(<ManaText text="{T}: Add {G}." />);
    expect(html.match(/<svg/g)?.length).toBe(2);
    expect(html).toContain(': Add ');
  });
  it('renders nothing for a cost-less card', () => {
    expect(renderToStaticMarkup(<ManaCost cost="" />)).toBe('');
  });
});
