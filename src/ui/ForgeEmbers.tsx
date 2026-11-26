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
    const dpr = Math.min(devicePixelRatio || 1, 2);
    let w = 0, h = 0, raf = 0, last = performance.now(), running = true;
    const ps: P[] = [];
    const resize = () => {
      w = innerWidth; h = innerHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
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
    for (let i = 0; i < target(); i++) { const p = spawn(true); p.y = h - Math.random() * h * .9; ps.push(p); }
    // Color by temperature: white-yellow when fresh, orange, then dull red.
    const color = (t: number, a: number) => {
      const r = 255, g = Math.round(235 - 175 * Math.min(1, t * 1.4)), b = Math.round(170 * Math.max(0, 1 - t * 3));
      return `rgba(${r},${g},${b},${a})`;
    };
    const frame = (now: number) => {
      if (!running) return;
      // Quiet screens (the swipe stack) get no sparks; skip drawing until we leave.
      if (document.body.dataset.embers === 'off') { if (ps.length) { ctx.clearRect(0, 0, w, h); ps.length = 0; } last = now; raf = requestAnimationFrame(frame); return; }
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      ctx.clearRect(0, 0, w, h);
      // Forge mouth glow along the bottom, breathing slowly.
      const breathe = .75 + .25 * Math.sin(now / 900) + .08 * Math.sin(now / 170);
      const g = ctx.createRadialGradient(w / 2, h + h * .1, 0, w / 2, h + h * .1, Math.max(w * .7, h * .45));
      g.addColorStop(0, `rgba(255,120,40,${.30 * breathe})`);
      g.addColorStop(.4, `rgba(220,70,25,${.08 * breathe})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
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
        const grad = ctx.createLinearGradient(p.x, p.y, tx, ty);
        grad.addColorStop(0, color(t, a));
        grad.addColorStop(1, color(Math.min(1, t + .3), 0));
        ctx.strokeStyle = grad; ctx.lineWidth = s; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(tx, ty); ctx.stroke();
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const vis = () => {
      running = document.visibilityState === 'visible';
      if (running) { last = performance.now(); raf = requestAnimationFrame(frame); } else cancelAnimationFrame(raf);
    };
    document.addEventListener('visibilitychange', vis);
    return () => { running = false; cancelAnimationFrame(raf); removeEventListener('resize', resize); document.removeEventListener('visibilitychange', vis); };
  }, [density]);
  return <canvas ref={ref} className="forge-embers" aria-hidden />;
}
