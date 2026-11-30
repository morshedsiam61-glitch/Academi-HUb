// Lightweight 60fps canvas confetti burst on assignment submission.
// Automatically skips motion when the user prefers reduced motion.

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rotation: number;
  vRot: number;
  opacity: number;
}

const PALETTE = ['#6366f1', '#10b981', '#06b6d4', '#f59e0b', '#a855f7', '#ec4899'];

export function fireSubmissionConfetti(prefersReducedMotion?: boolean): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (
    prefersReducedMotion ||
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    return;
  }

  const canvas = document.createElement('canvas');
  canvas.style.position = 'fixed';
  canvas.style.inset = '0';
  canvas.style.width = '100vw';
  canvas.style.height = '100vh';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '9999';
  document.body.appendChild(canvas);

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return;
  }
  ctx.scale(dpr, dpr);

  const count = width < 640 ? 64 : 110;
  const pieces: ConfettiPiece[] = [];
  for (let i = 0; i < count; i++) {
    const fromLeft = i % 2 === 0;
    const originX = fromLeft ? width * 0.22 : width * 0.78;
    const originY = height * 0.58;
    const angle = fromLeft
      ? -Math.PI * (0.28 + Math.random() * 0.42)
      : -Math.PI * (0.3 + Math.random() * 0.42);
    const speed = 7 + Math.random() * 11;

    pieces.push({
      x: originX + (Math.random() - 0.5) * 40,
      y: originY + (Math.random() - 0.5) * 20,
      vx: Math.cos(angle) * speed * (fromLeft ? 1 : -1) + (Math.random() - 0.5) * 2.5,
      vy: Math.sin(angle) * speed - 2.5,
      w: 6 + Math.random() * 6,
      h: 4 + Math.random() * 5,
      color: PALETTE[i % PALETTE.length],
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.28,
      opacity: 1,
    });
  }

  let frameId = 0;
  const start = performance.now();
  const maxDurationMs = 2600;

  const render = (now: number) => {
    const elapsed = now - start;
    ctx.clearRect(0, 0, width, height);

    let alive = 0;
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.28; // gravity
      p.vx *= 0.992; // drag
      p.rotation += p.vRot;
      if (elapsed > 1500) {
        p.opacity = Math.max(0, 1 - (elapsed - 1500) / (maxDurationMs - 1500));
      }

      if (p.opacity > 0.02 && p.y < height + 30) {
        alive += 1;
        ctx.save();
        ctx.globalAlpha = p.opacity;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
    }

    if (alive > 0 && elapsed < maxDurationMs) {
      frameId = window.requestAnimationFrame(render);
    } else {
      window.cancelAnimationFrame(frameId);
      canvas.remove();
    }
  };

  frameId = window.requestAnimationFrame(render);
}
