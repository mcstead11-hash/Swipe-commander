import { useStore } from '../state/store';
import { useAccount } from '../state/account';
import { Icon } from './Icons';
import { hasNews } from '../engine/news';

/** The account picture when signed in, else the first letter of the name, else a person glyph. */
export function Avatar({ size = 34 }: { size?: number }) {
  const local = useStore((s) => s.settings.profileName?.trim());
  const pic = useStore((s) => s.settings.profilePic);
  const user = useAccount((s) => s.user);
  const name = local || user?.name?.trim();
  if (pic) return <img className="avatar" src={pic} alt="" width={size} height={size} style={{ width: size, height: size, objectFit: 'cover' }} />;
  if (user?.avatar) return <img className="avatar" src={user.avatar} alt="" referrerPolicy="no-referrer" width={size} height={size} style={{ width: size, height: size, objectFit: 'cover' }} />;
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.44 }} aria-hidden>
      {name ? name[0].toUpperCase() : <Icon name="user" size={Math.round(size * 0.58)} />}
    </span>
  );
}

/** Round avatar shown top-right on Home; opens the Profile screen. */
export function ProfileButton({ onClick }: { onClick: () => void }) {
  const news = useStore((s) => hasNews(s.settings.newsSeen, s.decks.length));
  const label = news ? 'Profile and settings (something new)' : 'Profile and settings';
  return (
    <button className="profile-btn" onClick={onClick} aria-label={label} title={label}>
      <Avatar />
      {news && <span className="news-dot" aria-hidden />}
    </button>
  );
}
