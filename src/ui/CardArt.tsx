import { cached, shown } from '../data/cards';
import { Pic } from './picture';

/** A card's art, cropped, with its name for a fallback. */
export function CardArt({ name, children }: { name: string; children?: React.ReactNode }) {
  const c = cached(name);
  const src = (c && shown(c))?.images[0]?.replace('/normal/', '/art_crop/');
  return <span className="gp-art"><Pic src={src} alt="" loading="lazy" decoding="async" draggable={false} fallback={<span className="gp-noart" />} />{children}</span>;
}
