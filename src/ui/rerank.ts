/**
 * Runs the feed's background re-rank (a sliced generator) and keeps it from starving.
 *
 * A change to the deck or pool restarts the run, so a swipe re-ranks from the newest state. But while a deck opens,
 * prices, mechanic tags and combo pieces keep arriving for a while, each one a change. Restarting on every one of
 * them meant the run never finished and the feed sat on its old ranking (empty, on a deck just opened: "Nothing left
 * in this feed"). So once the ranking has been out of date for `patienceMs`, the run in progress finishes and is shown,
 * then one more run picks up whatever changed meanwhile.
 */
export interface RerankOptions {
  /** Wait this long before the first slice (so the next card paints first). */
  delayMs: number;
  /** Past this long out of date, a newer change no longer restarts the run in progress. */
  patienceMs: number;
  now?: () => number;
}

type Make<R> = () => Generator<void, R>;

export class Reranker<R, T> {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private queued: { make: Make<R>; tag: T } | undefined;
  private staleSince: number | undefined;

  constructor(private opts: RerankOptions, private publish: (result: R, tag: T) => void) {}

  private now() { return this.opts.now ? this.opts.now() : Date.now(); }

  /** The inputs changed: rank again. `tag` comes back with the result (the inputs it was ranked from). */
  request(make: Make<R>, tag: T) {
    const now = this.now();
    if (this.staleSince === undefined) this.staleSince = now;
    if (this.running && now - this.staleSince >= this.opts.patienceMs) { this.queued = { make, tag }; return; }
    this.start(make, tag, this.opts.delayMs);
  }

  /** The ranking is current (ranked right away, or nothing changed): drop any run in progress. */
  cancel() {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.running = false;
    this.queued = undefined;
    this.staleSince = undefined;
  }

  get busy() { return this.running; }

  private start(make: Make<R>, tag: T, delay: number) {
    clearTimeout(this.timer);
    this.queued = undefined;
    this.running = true;
    let job: Generator<void, R> | undefined;
    const step = () => {
      job ??= make();
      const r = job.next();
      if (!r.done) { this.timer = setTimeout(step, 0); return; }
      this.running = false;
      const next = this.queued;
      if (next) this.start(next.make, next.tag, 0); // still out of date: go again from the newest inputs
      else this.staleSince = undefined;
      this.publish(r.value, tag);
    };
    this.timer = setTimeout(step, delay);
  }
}
