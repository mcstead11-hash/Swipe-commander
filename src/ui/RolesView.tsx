import { useState } from 'react';
import { tuning } from '../config/tuning';
import { useStore } from '../state/store';
import { targets } from '../engine/stats';
import { useStats } from './hooks';
import { SwipeView } from './SwipeView';

export function Bar({ have, want, label, right }: { have: number; want: number; label: React.ReactNode; right?: React.ReactNode }) {
  const pct = want ? Math.min(100, (have / want) * 100) : 0;
  const over = want > 0 && have > want;
  return (
    <div className="bar-row">
      <div className="bar-label"><span>{label}</span><span className="muted">{right ?? `${have} / ${want}`}</span></div>
      <div className="bar"><div className={'bar-fill' + (over ? ' over' : '')} style={{ width: pct + '%' }} /></div>
    </div>
  );
}

export function RolesView() {
  const { stats } = useStats();
  const baseline = useStore((s) => s.baseline);
  const [role, setRole] = useState<string | null>(null);
  if (!stats) return null;
  const t = targets(baseline);
  if (role) {
    const r = tuning.roles.find((x) => x.key === role)!;
    return (
      <SwipeView
        filter={{ kind: 'role', role }}
        header={
          <div className="subhead">
            <button className="link" onClick={() => setRole(null)}>‹ Roles</button>
            <span>{r.label}: {stats.roles[role]} / {t.roles[role]}</span>
          </div>
        }
      />
    );
  }
  return (
    <div className="pad">
      <p className="muted small">{baseline.deckCount ? `Targets from your ${baseline.deckCount} favorite decks.` : 'Default targets. Import favorite decks on the home screen to use your own.'} Tap a role to swipe just that role.</p>
      {tuning.roles.map((r) => (
        <button key={r.key} className="bar-button" onClick={() => setRole(r.key)}>
          <Bar have={stats.roles[r.key]} want={t.roles[r.key]} label={r.label} />
        </button>
      ))}
    </div>
  );
}
