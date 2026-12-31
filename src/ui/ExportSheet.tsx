import { SITE_INFO } from '../engine/importExport';
import { useStore } from '../state/store';
import { useCopyDeck } from './CopyExport';
import { Sheet } from './Sheets';

/** Every way to take the list somewhere else: Overview's Export button and the Deck tab's ••• menu. */
export function ExportSheet({ onClose }: { onClose: () => void }) {
  const site = useStore((s) => s.settings.deckSite ?? 'moxfield');
  const { copy, copied, hasMaybe, hasSide } = useCopyDeck();
  const openSite = async () => { await copy('site'); window.open(SITE_INFO[site].open, '_blank'); };
  return (
    <Sheet onClose={onClose} title="Export">
      <button className="btn wide" onClick={openSite}>{copied === 'site' ? 'Copied' : `Open in ${SITE_INFO[site].label}`}</button>
      <p className="muted small">Copies the list and opens {SITE_INFO[site].label}, ready to paste.</p>
      <button className="btn ghost wide" onClick={() => copy('plain')}>{copied === 'plain' ? 'Copied' : 'Copy for Cockatrice / Text'}</button>
      {hasMaybe && <button className="btn ghost wide" onClick={() => copy('maybe')}>{copied === 'maybe' ? 'Copied' : 'Copy Maybe Pile'}</button>}
      {hasSide && <button className="btn ghost wide" onClick={() => copy('side')}>{copied === 'side' ? 'Copied' : 'Copy Sideboard'}</button>}
    </Sheet>
  );
}
