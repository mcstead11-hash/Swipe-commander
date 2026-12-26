import { cloneElement, type ReactElement, type ReactNode } from 'react';

/**
 * A button on the swipe action bar. The two main ones (Skip, Add) are wide and carry their word; the `small` ones
 * (Undo, Maybe) are just the icon, so the bar stays one short row and the card gets the height.
 */
export function Cap({ label, children }: { label: string; children: ReactElement<{ className?: string; children?: ReactNode }> }) {
  if (/\bsmall\b/.test(children.props.className ?? '')) return <div className="cap">{children}</div>;
  return (
    <div className="cap wide">
      {cloneElement(children, undefined, <span aria-hidden>{children.props.children}</span>, <span className="cap-word">{label}</span>)}
    </div>
  );
}
