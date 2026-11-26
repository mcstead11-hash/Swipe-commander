/** Browser entry for the steering evaluation: collect snapshots and run the simulator in the page. */
export { collect, pack } from './collect';
export { directionReport } from './direction';
export { confidenceReport } from './confidence';
export { report, simOpts, snapshots, SCENARIOS, PIVOTS, AVOIDS, run, install } from './sim';
export { tuning } from '../../src/config/tuning';
export { themeOtags } from '../../src/engine/themes';
import type { Snapshot } from './collect';

export async function unpack(b64: string): Promise<Snapshot> {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const stream = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}

/** Deep-merge a patch into tuning (for trying knobs without rebuilding). */
export function patch(target: Record<string, unknown>, p: Record<string, unknown>) {
  for (const [k, v] of Object.entries(p)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) patch(target[k] as Record<string, unknown>, v as Record<string, unknown>);
    else target[k] = v;
  }
}
export * as pressure from './pressure';
