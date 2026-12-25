/** Finished decks toward unlocking Your Style: one small card each. */
export function StylePips({ have, need }: { have: number; need: number }) {
  return (
    <i className="style-pips" role="img" aria-label={`${have} of ${need} decks finished`}>
      {Array.from({ length: need }, (_, i) => <i key={i} className={i < have ? 'on' : ''} />)}
    </i>
  );
}
