import { useEffect, useRef } from 'react';
import type { Scheme } from './season';

interface Flake {
  x: number;
  y: number;
  size: number;
  /** Pixels per second. */
  speed: number;
  sway: number;
  phase: number;
  angle: number;
  spin: number;
  opacity: number;
  crystal: boolean;
}

/** White is barely visible on the light background, so the light theme gets blue flakes. */
const FLAKE_COLOR: Record<Scheme, string> = { light: '#6fa3d0', dark: '#ffffff' };
const SPRITE = 64;

function drawSprite(crystal: boolean, color: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SPRITE;
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  c.translate(SPRITE / 2, SPRITE / 2);
  if (!crystal) {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, SPRITE / 2);
    g.addColorStop(0, color);
    g.addColorStop(0.45, color);
    g.addColorStop(1, `${color}00`);
    c.fillStyle = g;
    c.fillRect(-SPRITE / 2, -SPRITE / 2, SPRITE, SPRITE);
    return canvas;
  }
  c.strokeStyle = color;
  c.lineWidth = 4;
  c.lineCap = 'round';
  c.beginPath();
  for (let arm = 0; arm < 6; arm++) {
    c.moveTo(0, 0);
    c.lineTo(0, -28);
    c.moveTo(-8, -25);
    c.lineTo(0, -17);
    c.lineTo(8, -25);
    c.rotate(Math.PI / 3);
  }
  c.stroke();
  return canvas;
}

function createFlake(index: number, width: number, height: number): Flake {
  const crystal = index % 3 === 0;
  const depth = Math.random();
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    size: crystal ? 10 + depth * 8 : 3 + depth * 4,
    speed: 18 + depth * 30,
    sway: 6 + Math.random() * 14,
    phase: Math.random() * Math.PI * 2,
    angle: Math.random() * Math.PI,
    spin: (Math.random() - 0.5) * 0.8,
    opacity: 0.35 + depth * 0.4,
    crystal,
  };
}

/** Falling snow behind the cards. Never catches taps; stops while the app is hidden. */
export function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sprites = new Map<Scheme, { dot: HTMLCanvasElement; crystal: HTMLCanvasElement }>();
    let flakes: Flake[] = [];
    let width = 0;
    let height = 0;
    let frame = 0;
    let last = 0;

    const spritesFor = (scheme: Scheme) => {
      let set = sprites.get(scheme);
      if (!set) {
        const color = FLAKE_COLOR[scheme];
        set = { dot: drawSprite(false, color), crystal: drawSprite(true, color) };
        sprites.set(scheme, set);
      }
      return set;
    };

    const draw = (dt: number) => {
      const set = spritesFor(document.documentElement.dataset.scheme === 'dark' ? 'dark' : 'light');
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.speed * dt;
        f.phase += dt * 0.8;
        f.angle += f.spin * dt;
        if (f.y > height + f.size) {
          f.y = -f.size;
          f.x = Math.random() * width;
        }
        ctx.save();
        ctx.globalAlpha = f.opacity;
        ctx.translate(f.x + Math.sin(f.phase) * f.sway, f.y);
        ctx.rotate(f.angle);
        ctx.drawImage(f.crystal ? set.crystal : set.dot, -f.size / 2, -f.size / 2, f.size, f.size);
        ctx.restore();
      }
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const elapsed = now - last;
      // 120 Hz screens: every second frame is enough for snow.
      if (elapsed < 14) return;
      last = now;
      draw(Math.min(elapsed, 50) / 1000);
    };

    const restart = () => {
      cancelAnimationFrame(frame);
      if (document.hidden) return;
      if (reducedMotion.matches) {
        draw(0);
        return;
      }
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.max(16, Math.min(60, Math.round((width * height) / 11000)));
      // Keep the flakes already falling: the keyboard resizes the page too.
      flakes = Array.from({ length: count }, (_, i) => flakes[i] ?? createFlake(i, width, height));
      draw(0);
    };

    resize();
    restart();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', restart);
    reducedMotion.addEventListener('change', restart);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', restart);
      reducedMotion.removeEventListener('change', restart);
    };
  }, []);

  return <canvas ref={ref} className="snow" aria-hidden="true" />;
}
