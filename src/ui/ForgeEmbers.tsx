import { useEffect, useRef } from 'react';

/**
 * Sparks rising off an open forge: a warm glow along the bottom edge and
 * embers that lift, swirl and cool from white-hot to orange to deep red.
 * Canvas, additive blending, paused when hidden, off for reduced motion.
 */
type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; seed: number; streak: boolean };

export function ForgeEmbers({ density = 1 }: { density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    // Phones get a lighter canvas: lower resolution, fewer frames. The sparks are
    // thin streaks, so 1.5x still looks crisp, and it is under a quarter of the
    // pixels of a 3x backing store. Mobile Safari kills tabs that hold too much
    // GPU memory, so the canvas is also emptied whenever it isn't on screen.
    const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
    const dpr = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2);
    const minFrame = mobile ? 1000 / 31 : 0;
    let w = 0, h = 0, raf = 0, last = performance.now(), running = false, alive = true, drawn = 0;
    const ps: P[] = [];
    const size = (force = false) => {
      const nw = innerWidth, nh = innerHeight;
      // The phone toolbar sliding in and out only nudges the height: keep the taller canvas instead of reallocating.
      if (!force && nw === w && nh <= h && h - nh < 160) return;
      w = nw; h = nh;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); glow = null;
    };
    let resizeTimer = 0;
    const resize = () => { clearTimeout(resizeTimer); resizeTimer = window.setTimeout(() => { if (running) size(); }, 150); };
    addEventListener('resize', resize);
    const target = () => Math.round(Math.min(50, (w * h) / 13000) * density);
    let burstX = -1, burstLeft = 0;
    const spawn = (warm = false): P => {
      // Sparks pop off the forge in little bursts, mostly near the middle.
      if (burstLeft <= 0 && Math.random() < .035) { burstX = (.25 + Math.random() * .5) * w; burstLeft = 6 + Math.floor(Math.random() * 10); }
      const inBurst = burstLeft > 0; if (inBurst) burstLeft--;
      const spread = (Math.random() + Math.random() + Math.random()) / 3;
      const max = 1.6 + Math.random() * 2.4;
      const speed = 260 + Math.random() * 420;
      const angle = -Math.PI / 2 + (Math.random() - .5) * (inBurst ? 1.1 : .5);
      return {
        x: inBurst ? burstX + (Math.random() - .5) * 30 : spread * w, y: h + 4,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: warm ? Math.random() * max : 0, max, size: .7 + Math.random() * 1.1,
        seed: Math.random() * 1000, streak: true,
      };
    };
    const seed = () => { ps.length = 0; for (let i = 0; i < target(); i++) { const p = spawn(true); p.y = h - Math.random() * h * .9; ps.push(p); } };
    // Color by temperature: white-yellow when fresh, orange, then dull red.
    // Built once as a lookup table: the frame loop allocates nothing (no gradients, no color strings),
    // because thousands of short-lived gradient objects a second pile up native memory on phones.
    const STEPS = 48;
    const temp = Array.from({ length: STEPS + 1 }, (_, i) => {
      const t = i / STEPS;
      return `rgb(255,${Math.round(235 - 175 * Math.min(1, t * 1.4))},${Math.round(170 * Math.max(0, 1 - t * 3))})`;
    });
    const color = (t: number) => temp[Math.round(Math.min(1, t) * STEPS)];
    // The forge-mouth glow is one gradient, rebuilt only when the canvas resizes; it breathes through globalAlpha.
    let glow: CanvasGradient | null = null, glowW = 0, glowH = 0;
    const glowFor = () => {
      if (!glow || glowW !== w || glowH !== h) {
        glow = ctx.createRadialGradient(w / 2, h + h * .1, 0, w / 2, h + h * .1, Math.max(w * .7, h * .45));
        glow.addColorStop(0, 'rgba(255,120,40,.30)');
        glow.addColorStop(.4, 'rgba(220,70,25,.08)');
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        glowW = w; glowH = h;
      }
      return glow;
    };
    const frame = (now: number) => {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (now - drawn < minFrame) return;
      drawn = now;
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      ctx.clearRect(0, 0, w, h);
      // Forge mouth glow along the bottom, breathing slowly.
      const breathe = .75 + .25 * Math.sin(now / 900) + .08 * Math.sin(now / 170);
      ctx.globalAlpha = Math.min(1, breathe);
      ctx.fillStyle = glowFor();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      while (ps.length < target()) ps.push(spawn());
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.life += dt;
        const t = p.life / p.max;
        if (t >= 1 || p.y < -20) { ps[i] = spawn(); continue; }
        // Heat rises fast then slows; turbulence swirls sideways.
        const swirl = Math.sin(p.seed + now / 300) * 60 + Math.sin(p.seed * 2 + now / 130) * 30;
        p.vx += (swirl - p.vx) * dt * .9;
        p.vy *= 1 - dt * .55;
        p.vy += 40 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        const flicker = .65 + .35 * Math.sin(p.seed + now / (40 + (p.seed % 50)));
        const fade = t < .08 ? t / .08 : 1 - Math.pow((t - .08) / .92, 1.6);
        const a = Math.max(0, fade * flicker);
        const s = p.size * (1 - t * .5);
        // A hot streak along the direction of travel (motion blur), brightest at the head.
        const len = .05;
        const tx = p.x - p.vx * len, ty = p.y - p.vy * len;
        // Drawn as a few segments that cool and fade toward the tail, the look of a gradient without making one.
        ctx.lineWidth = s; ctx.lineCap = 'butt';
        for (let k = 0; k < 3; k++) {
          const f0 = k / 3, f1 = (k + 1) / 3;
          ctx.globalAlpha = a * (1 - f0 * .9);
          ctx.strokeStyle = color(t + f0 * .3);
          ctx.beginPath();
          ctx.moveTo(p.x + (tx - p.x) * f0, p.y + (ty - p.y) * f0);
          ctx.lineTo(p.x + (tx - p.x) * f1, p.y + (ty - p.y) * f1);
          ctx.stroke();
        }
      }
    };
    // Run only while the tab is visible and the screen wants sparks (not the swipe stack).
    // When stopped, the loop is cancelled and the canvas shrinks to nothing so its memory is freed.
    const start = () => {
      if (running || !alive) return;
      running = true; size(true); seed();
      last = drawn = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      if (!running) return;
      running = false; cancelAnimationFrame(raf); ps.length = 0;
      canvas.width = 0; canvas.height = 0; w = h = 0;
    };
    // Leaving for the swipe stack, let the CSS fade finish before freeing the canvas.
    let stopTimer = 0;
    const sync = () => {
      clearTimeout(stopTimer);
      if (document.visibilityState !== 'visible') stop();
      else if (embersHeldOff()) stopTimer = window.setTimeout(stop, 450);
      else start();
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    addEventListener('pagehide', stop);
    addEventListener('pageshow', sync);
    const watch = new MutationObserver(sync);
    watch.observe(document.body, { attributes: true, attributeFilter: ['data-embers', 'data-swiping'] });
    return () => {
      alive = false; stop(); clearTimeout(resizeTimer); clearTimeout(stopTimer); watch.disconnect();
      removeEventListener('resize', resize); removeEventListener('pagehide', stop); removeEventListener('pageshow', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [density]);
  return <canvas ref={ref} className="forge-embers" aria-hidden />;
}

/** Sparks are off on the screen (App's data-embers) or while any swipe stack is up (data-swiping). */
export const embersHeldOff = () => document.body.dataset.embers === 'off' || !!document.body.dataset.swiping;

let swipeStacks = 0;
/**
 * A swipe stack is on screen: stop the sparks and free their canvas. Every swipe screen counts (main feed,
 * Lands, Cut, role feeds, Find Replacement, Free Swipe), not just the Swipe tab: running a full-screen canvas
 * behind the flying card and hammer is what got iPhone tabs killed on the Lands tab (2026-12-21).
 */
export function useEmbersOff() {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    swipeStacks++;
    document.body.dataset.swiping = '1';
    return () => { if (--swipeStacks <= 0) { swipeStacks = 0; delete document.body.dataset.swiping; } };
  }, []);
}
