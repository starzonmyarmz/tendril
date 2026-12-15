import { prefersReducedMotion } from "../lib/motion";

type Draw = (ctx: CanvasRenderingContext2D, s: number, t: number, ink: string) => void;

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function smooth(x: number) {
  const i = Math.floor(x);
  const f = x - i;
  const r = (n: number) => rng(n * 7919)();
  const u = f * f * (3 - 2 * f);
  return r(i) * (1 - u) + r(i + 1) * u;
}

const dot = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
};

const PALETTE = ["#264653", "#2a9d8f", "#e9c46a", "#f4a261", "#e76f51"];

const previews: Record<string, Draw> = {
  shape_circle: (c, s) => {
    c.beginPath();
    c.arc(s / 2, s / 2, s * 0.3, 0, Math.PI * 2);
    c.stroke();
  },
  shape_ellipse: (c, s) => {
    c.beginPath();
    c.ellipse(s / 2, s / 2, s * 0.36, s * 0.2, 0, 0, Math.PI * 2);
    c.stroke();
  },
  shape_rect: (c, s) => c.strokeRect(s * 0.15, s * 0.3, s * 0.7, s * 0.4),
  shape_square: (c, s) => c.strokeRect(s * 0.22, s * 0.22, s * 0.56, s * 0.56),
  shape_line: (c, s) => {
    c.beginPath();
    c.moveTo(s * 0.18, s * 0.78);
    c.lineTo(s * 0.82, s * 0.22);
    c.stroke();
  },
  shape_point: (c, s) => dot(c, s / 2, s / 2, 2.5),
  shape_triangle: (c, s) => {
    c.beginPath();
    c.moveTo(s * 0.5, s * 0.2);
    c.lineTo(s * 0.82, s * 0.76);
    c.lineTo(s * 0.18, s * 0.76);
    c.closePath();
    c.stroke();
  },
  shape_arc: (c, s) => {
    c.beginPath();
    c.arc(s / 2, s / 2, s * 0.32, 0, Math.PI * 1.5);
    c.stroke();
  },
  shape_polygon: (c, s) => {
    c.beginPath();
    for (let k = 0; k <= 6; k++) {
      const a = (Math.PI * 2 * k) / 6 - Math.PI / 2;
      c.lineTo(s / 2 + Math.cos(a) * s * 0.32, s / 2 + Math.sin(a) * s * 0.32);
    }
    c.stroke();
  },
  shape_custom: (c, s) => {
    c.beginPath();
    c.moveTo(s * 0.2, s * 0.7);
    c.bezierCurveTo(s * 0.2, s * 0.1, s * 0.8, s * 0.2, s * 0.75, s * 0.6);
    c.lineTo(s * 0.45, s * 0.8);
    c.closePath();
    c.stroke();
  },
  repeat_times: (c, s) => {
    for (let i = 0; i < 6; i++) dot(c, s * 0.15 + i * s * 0.14, s / 2, 3);
  },
  repeat_grid: (c, s) => {
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) dot(c, s * (0.15 + x * 0.175), s * (0.15 + y * 0.175), 2.5);
  },
  repeat_radial: (c, s, t) => {
    for (let i = 0; i < 10; i++) {
      const a = (Math.PI * 2 * i) / 10 + t * 0.3;
      dot(c, s / 2 + Math.cos(a) * s * 0.32, s / 2 + Math.sin(a) * s * 0.32, 3);
    }
  },
  repeat_split: (c, s) => {
    const r = rng(7);
    const split = (x: number, y: number, w: number, h: number, d: number) => {
      if (d > 0 && r() < 0.8) {
        if (w > h) {
          split(x, y, w / 2, h, d - 1);
          split(x + w / 2, y, w / 2, h, d - 1);
        } else {
          split(x, y, w, h / 2, d - 1);
          split(x, y + h / 2, w, h / 2, d - 1);
        }
        return;
      }
      c.strokeRect(x, y, w, h);
    };
    split(s * 0.1, s * 0.1, s * 0.8, s * 0.8, 5);
  },
  repeat_tree: (c, s, t) => {
    const branch = (len: number, level: number) => {
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, -len);
      c.stroke();
      c.translate(0, -len);
      if (level > 1) {
        const spread = 0.42 + Math.sin(t) * 0.06;
        c.save();
        c.rotate(spread);
        branch(len * 0.7, level - 1);
        c.restore();
        c.save();
        c.rotate(-spread);
        branch(len * 0.7, level - 1);
        c.restore();
      }
    };
    c.save();
    c.translate(s / 2, s * 0.95);
    branch(s * 0.26, 7);
    c.restore();
  },
  random_between: (c, s) => {
    const r = rng(3);
    for (let i = 0; i < 40; i++) dot(c, s * (0.1 + r() * 0.8), s * (0.1 + r() * 0.8), 1.5);
  },
  random_int: (c, s) => {
    const r = rng(5);
    for (let i = 0; i < 6; i++) dot(c, s * (0.2 + Math.floor(r() * 4) * 0.2), s * (0.2 + i * 0.12), 2.5);
  },
  random_noise: (c, s) => {
    c.beginPath();
    for (let x = 0; x <= s; x += 2) c.lineTo(x, s * (0.2 + smooth(x / 12) * 0.6));
    c.stroke();
  },
  time_loop_noise: (c, s, t) => {
    c.beginPath();
    for (let k = 0; k <= 64; k++) {
      const a = (Math.PI * 2 * k) / 64;
      const r = s * (0.22 + smooth(3 + Math.cos(a) * 1.5 + Math.sin(t * 0.8) * 0.6) * 0.18);
      c.lineTo(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r);
    }
    c.stroke();
  },
  random_chance: (c, s) => {
    const r = rng(11);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if (r() < 0.5) dot(c, s * (0.15 + x * 0.175), s * (0.15 + y * 0.175), 3);
  },
  random_pick: (c, s) => {
    const r = rng(2);
    for (let i = 0; i < 5; i++) dot(c, s * (0.15 + i * 0.175), s / 2, [2, 4, 7][Math.floor(r() * 3)]);
  },
  color_random_from_palette: (c, s) => {
    const r = rng(9);
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) {
        c.fillStyle = PALETTE[Math.floor(r() * PALETTE.length)];
        dot(c, s * (0.2 + x * 0.2), s * (0.2 + y * 0.2), 5);
      }
  },
  color_from_palette: (c, s) => {
    PALETTE.forEach((p, i) => {
      c.fillStyle = p;
      c.fillRect(s * 0.1 + i * s * 0.16, s * 0.35, s * 0.15, s * 0.3);
    });
  },
  color_palette: (c, s) => previews.color_from_palette(c, s, 0, ""),
  knob_palette: (c, s) => previews.color_from_palette(c, s, 0, ""),
  color_lerp: (c, s) => {
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      c.fillStyle = `rgb(${Math.round(29 + (230 - 29) * t)} ${Math.round(53 + (57 - 53) * t)} ${Math.round(87 + (70 - 87) * t)})`;
      c.fillRect(s * 0.1 + i * s * 0.1, s * 0.35, s * 0.1, s * 0.3);
    }
  },
  color_blend: (c, s) => {
    c.globalCompositeOperation = "multiply";
    c.fillStyle = PALETTE[2];
    dot(c, s * 0.38, s / 2, s * 0.24);
    c.fillStyle = PALETTE[1];
    dot(c, s * 0.62, s / 2, s * 0.24);
    c.globalCompositeOperation = "source-over";
  },
  color_alpha: (c, s) => {
    c.globalAlpha = 0.45;
    dot(c, s * 0.4, s * 0.45, s * 0.22);
    dot(c, s * 0.6, s * 0.55, s * 0.22);
    c.globalAlpha = 1;
  },
  transform_rotate: (c, s) => {
    for (let i = 0; i < 4; i++) {
      c.save();
      c.translate(s / 2, s / 2);
      c.rotate((i * Math.PI) / 8);
      c.strokeRect(-s * 0.25, -s * 0.25, s * 0.5, s * 0.5);
      c.restore();
    }
  },
  transform_move: (c, s) => {
    c.globalAlpha = 0.35;
    c.strokeRect(s * 0.15, s * 0.15, s * 0.35, s * 0.35);
    c.globalAlpha = 1;
    c.strokeRect(s * 0.5, s * 0.5, s * 0.35, s * 0.35);
  },
  transform_scale: (c, s) => {
    for (let i = 1; i <= 3; i++) c.strokeRect(s / 2 - i * s * 0.12, s / 2 - i * s * 0.12, i * s * 0.24, i * s * 0.24);
  },
  transform_mirror: (c, s) => {
    for (const f of [1, -1]) {
      c.save();
      c.translate(s / 2, 0);
      c.scale(f, 1);
      c.beginPath();
      c.moveTo(s * 0.05, s * 0.2);
      c.quadraticCurveTo(s * 0.4, s * 0.3, s * 0.15, s * 0.8);
      c.stroke();
      dot(c, s * 0.25, s * 0.45, 3);
      c.restore();
    }
  },
  time_osc: (c, s, t) => dot(c, s / 2 + Math.sin(t * 2) * s * 0.3, s / 2, 5),
  time_phase: (c, s, t) => {
    const p = (t / 3) % 1;
    c.beginPath();
    c.arc(s / 2, s / 2, s * 0.3, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    c.stroke();
  },
  time_seconds: (c, s, t) => {
    c.beginPath();
    c.moveTo(s / 2, s / 2);
    c.lineTo(s / 2 + Math.cos(t - Math.PI / 2) * s * 0.3, s / 2 + Math.sin(t - Math.PI / 2) * s * 0.3);
    c.stroke();
    c.beginPath();
    c.arc(s / 2, s / 2, s * 0.34, 0, Math.PI * 2);
    c.stroke();
  },
  time_ease: (c, s, t) => {
    const p = (t / 2) % 2;
    const u = p < 1 ? p : 2 - p;
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    dot(c, s * 0.15 + e * s * 0.7, s / 2, 5);
  },
  time_frame: (c, s, t) => {
    const n = Math.floor(t * 4) % 8;
    for (let i = 0; i < 8; i++) {
      c.globalAlpha = i === n ? 1 : 0.25;
      dot(c, s * 0.15 + i * s * 0.1, s / 2, 3);
    }
    c.globalAlpha = 1;
  },
  knob_number: (c, s) => {
    c.beginPath();
    c.moveTo(s * 0.12, s / 2);
    c.lineTo(s * 0.88, s / 2);
    c.stroke();
    dot(c, s * 0.62, s / 2, 5);
  },
  data_each_row_numbered: (c, s) => {
    const vals = [0.3, 0.7, 0.5, 0.9, 0.4];
    vals.forEach((v, i) => c.fillRect(s * 0.12 + i * s * 0.16, s * 0.85 - v * s * 0.7, s * 0.1, v * s * 0.7));
  },
  data_map: (c, s) => {
    c.beginPath();
    c.moveTo(s * 0.15, s * 0.3);
    c.lineTo(s * 0.45, s * 0.3);
    c.moveTo(s * 0.15, s * 0.7);
    c.lineTo(s * 0.85, s * 0.7);
    c.stroke();
    dot(c, s * 0.3, s * 0.3, 3);
    dot(c, s * 0.5, s * 0.7, 3);
  },
};

const STILL_TIME = 1;

const animated = new Set(["repeat_radial", "repeat_tree", "time_loop_noise", "time_osc", "time_phase", "time_seconds", "time_ease", "time_frame"]);

export function hasPreview(type: string) {
  return type in previews;
}

/** Draws a tiny illustration of a block into `canvas`. Returns a stop function for animated previews. */
export function drawPreview(canvas: HTMLCanvasElement, type: string, ink: string) {
  const fn = previews[type];
  const ctx = canvas.getContext("2d");
  if (!fn || !ctx) return () => {};
  const size = canvas.clientWidth || 64;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  let raf = 0;
  const animate = animated.has(type) && !prefersReducedMotion();
  const start = performance.now();
  const frame = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineWidth = 1.5;
    fn(ctx, size, animate ? (performance.now() - start) / 1000 : STILL_TIME, ink);
    if (animate) raf = requestAnimationFrame(frame);
  };
  frame();
  return () => cancelAnimationFrame(raf);
}
