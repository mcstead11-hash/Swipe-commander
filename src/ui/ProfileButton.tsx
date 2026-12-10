import { useStore } from '../state/store';
import { Icon } from './Icons';

/** First letter of the local profile name, or a person glyph when there isn't one. */
export function Avatar({ size = 34 }: { size?: number }) {
  const name = useStore((s) => s.settings.profileName?.trim());
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.44 }} aria-hidden>
      {name ? name[0].toUpperCase() : <Icon name="user" size={Math.round(size * 0.58)} />}
    </span>
  );
}

/** Round avatar shown top-right on Home; opens the Profile screen. */
export function ProfileButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="profile-btn" onClick={onClick} aria-label="Profile and settings" title="Profile and settings">
      <Avatar />
    </button>
  );
}
