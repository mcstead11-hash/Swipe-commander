import { createPortal } from 'react-dom';
import { captchaOn, setCaptchaHost, useCaptcha } from '../engine/captcha';
import { useBack } from './back';

/** Holds the "are you a person?" check (engine/captcha.ts). Invisible unless someone has to tap it. */
export function HumanCheck() {
  const cancel = useCaptcha((s) => s.cancel);
  useBack(!!cancel, () => cancel?.());
  if (!captchaOn()) return null;
  return createPortal(
    <div className={'human-check' + (cancel ? ' on' : '')} role={cancel ? 'dialog' : undefined} aria-label={cancel ? 'Quick Check' : undefined} aria-hidden={!cancel}>
      <div className="human-check-card">
        <b>Quick Check</b>
        <p className="muted small">Just making sure you’re a person.</p>
        <div ref={setCaptchaHost} className="human-check-box" />
        {cancel && <button type="button" className="link" onClick={cancel}>Cancel</button>}
      </div>
    </div>,
    document.body, // styles.css repositions everything directly inside #root
  );
}
