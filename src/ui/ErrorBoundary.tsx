import { Component, type ReactNode } from 'react';
import { noteError } from '../engine/feedback';
import { reportError } from '../engine/errorLog';
import { FeedbackForm } from './Feedback';

/**
 * Catches render crashes so the app never goes blank. Shows a short note with
 * a way back; `onReset` can clear whatever state the crashed screen was using.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string; onHome: () => void; onReset?: () => void; resetLabel?: string }, { error: Error | null; reporting: boolean }> {
  state = { error: null as Error | null, reporting: false };
  static getDerivedStateFromError(error: Error) { return { error, reporting: false }; }
  componentDidCatch(error: Error) { console.error('Screen crashed', error); noteError(error); reportError('crash', error); }
  componentDidUpdate(prev: { resetKey?: string }) {
    // Moving to another screen clears the error, without remounting (and reloading) the app.
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    const clear = () => this.setState({ error: null });
    return (
      <div className="app"><main className="content">
        <div className="crash">
          <h2>Something went wrong on this screen</h2>
          <p className="muted">Your deck is saved.</p>
          <div className="row">
            {this.props.onReset && <button className="btn" onClick={() => { this.props.onReset!(); clear(); }}>{this.props.resetLabel || 'Start This Step Again'}</button>}
            <button className="btn ghost" onClick={() => { clear(); this.props.onHome(); }}>Back to Home</button>
          </div>
          <details className="muted small"><summary>Details</summary><code>{String(this.state.error.message || this.state.error)}</code></details>
          {this.state.reporting
            ? <div className="panel"><FeedbackForm initialKind="bug" withDeck={this.props.resetKey === 'deck' || this.props.resetKey === 'direction'} /></div>
            : <button className="link" onClick={() => this.setState({ reporting: true })}>Report This</button>}
        </div>
      </main></div>
    );
  }
}
