import { useEffect, useState } from 'react';
import { useAccount } from '../state/account';

let answered: { uid: string; sees: boolean } | undefined; // asked once per visit

/** Whether this account may open App Stats. The server decides (and checks again when the page loads). */
export function useSeesStats(): boolean {
  const uid = useAccount((s) => (s.status === 'signedIn' ? s.user?.id : undefined));
  const [sees, setSees] = useState(!!uid && answered?.uid === uid && answered.sees);
  useEffect(() => {
    if (!uid) return setSees(false);
    if (answered?.uid === uid) return setSees(answered.sees);
    let live = true;
    setSees(false);
    import('../state/account').then((m) => m.canSeeStats()).then((ok) => {
      answered = { uid, sees: ok };
      if (live) setSees(ok);
    }).catch(() => undefined); // offline, or the server doesn't have it yet
    return () => { live = false; };
  }, [uid]);
  return sees;
}
