type Point = [number, number];
type Cubic = [Point, Point, Point, Point];

interface Sample {
  p: Point;
  s: number;
}

interface Outline {
  left: Point[];
  right: Point[];
  ring: Point[];
}

export const ICON_PAPER = "#F4F2EE";
export const ICON_INK = "#1A1917";

function cubic([p0, p1, p2, p3]: Cubic, t: number): Point {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
}

function chain(start: Point, controls: [Point, Point, Point][]): Cubic[] {
  let from = start;
  return controls.map(([a, b, c]) => {
    const seg: Cubic = [from, a, b, c];
    from = c;
    return seg;
  });
}

function sample(segments: Cubic[], perSeg = 120): Sample[] {
  const pts: Point[] = [];
  segments.forEach((seg, i) => {
    for (let k = i === 0 ? 0 : 1; k <= perSeg; k++) pts.push(cubic(seg, k / perSeg));
  });
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = len[len.length - 1];
  return pts.map((p, i) => ({ p, s: len[i] / total }));
}

const MAIN = sample(
  chain([300, 800], [
    [[300, 600], [420, 520], [520, 500]],
    [[640, 476], [720, 400], [700, 310]],
    [[684, 238], [600, 214], [552, 262]],
    [[508, 306], [540, 372], [596, 360]],
    [[628, 353], [636, 318], [614, 300]],
  ]),
);

const SIDE_START: Point = [510, 500];
const SIDE = sample(
  chain(SIDE_START, [
    [[400, 470], [380, 400], [420, 360]],
    [[450, 330], [492, 346], [488, 384]],
  ]),
);

const mainWidth = (s: number) => 14 + 46 * Math.pow(1 - s, 0.9);
const sideWidth = (s: number) => 10 + 26 * Math.pow(1 - s, 1.1);

/** How far along the stem the side curl branches off, from 0 to 1. */
export const SIDE_BRANCHES_AT = MAIN.reduce((best, m) =>
  Math.hypot(m.p[0] - SIDE_START[0], m.p[1] - SIDE_START[1]) < Math.hypot(best.p[0] - SIDE_START[0], best.p[1] - SIDE_START[1]) ? m : best,
).s;

const r = (n: number) => Math.round(n * 10) / 10;

function catmull(points: Point[]) {
  const n = points.length;
  const at = (i: number) => points[(i + n) % n];
  let d = `M${r(points[0][0])} ${r(points[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    d += ` C${r(p1[0] + (p2[0] - p0[0]) / 6)} ${r(p1[1] + (p2[1] - p0[1]) / 6)} ${r(p2[0] - (p3[0] - p1[0]) / 6)} ${r(p2[1] - (p3[1] - p1[1]) / 6)} ${r(p2[0])} ${r(p2[1])}`;
  }
  return `${d} Z`;
}

function cap(center: Point, from: Point, w: number, steps = 8): Point[] {
  const a0 = Math.atan2(from[1] - center[1], from[0] - center[0]);
  const pts: Point[] = [];
  for (let k = 1; k < steps; k++) {
    const a = a0 - (Math.PI * k) / steps;
    pts.push([center[0] + Math.cos(a) * w, center[1] + Math.sin(a) * w]);
  }
  return pts;
}

function outline(samples: Sample[], width: (s: number) => number): Outline {
  const left: Point[] = [], right: Point[] = [];
  samples.forEach(({ p: [x, y], s }, i) => {
    const a = samples[Math.max(0, i - 1)].p, b = samples[Math.min(samples.length - 1, i + 1)].p;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    const w = width(s) / 2;
    left.push([x + nx * w, y + ny * w]);
    right.push([x - nx * w, y - ny * w]);
  });
  const thin = (pts: Point[]) => pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1);
  const back = [...right].reverse();
  const end = samples[samples.length - 1], start = samples[0];
  return {
    left,
    right,
    ring: [
      ...thin(left),
      ...cap(end.p, left[left.length - 1], width(end.s) / 2),
      ...thin(back),
      ...cap(start.p, back[back.length - 1], width(start.s) / 2),
    ],
  };
}

function area(poly: Point[]) {
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) sum += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return sum / 2;
}

function inside(pt: Point, poly: Point[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function crossing(a: Point, b: Point, c: Point, d: Point) {
  const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
  if (!den) return null;
  const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
  const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u, pt: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] as Point } : null;
}

function walk(line: Point[], i: number, t: number, dir: 1 | -1, dist: number): Point {
  let pos: Point = [line[i][0] + t * (line[i + 1][0] - line[i][0]), line[i][1] + t * (line[i + 1][1] - line[i][1])];
  let k = dir > 0 ? i + 1 : i;
  let rest = dist;
  while (k >= 0 && k < line.length) {
    const seg = Math.hypot(line[k][0] - pos[0], line[k][1] - pos[1]);
    if (seg >= rest) {
      const f = rest / seg;
      return [pos[0] + f * (line[k][0] - pos[0]), pos[1] + f * (line[k][1] - pos[1])];
    }
    rest -= seg;
    pos = line[k];
    k += dir;
  }
  return pos;
}

const NEAR_JUNCTION = 140;

function fillets(stem: Outline, branch: Outline, radius: number) {
  const patches: string[] = [];
  const near = (p: Point) => Math.hypot(p[0] - SIDE_START[0], p[1] - SIDE_START[1]) < NEAR_JUNCTION;
  for (const ea of [stem.left, stem.right]) {
    for (const eb of [branch.left, branch.right]) {
      for (let i = 0; i < ea.length - 1; i++) {
        if (!near(ea[i])) continue;
        for (let j = 0; j < eb.length - 1; j++) {
          const hit = crossing(ea[i], ea[i + 1], eb[j], eb[j + 1]);
          if (!hit) continue;
          const pa = ([1, -1] as const).map((d) => walk(ea, i, hit.t, d, radius)).find((p) => !inside(p, branch.ring));
          const pb = ([1, -1] as const).map((d) => walk(eb, j, hit.u, d, radius)).find((p) => !inside(p, stem.ring));
          if (!pa || !pb) continue;
          const [p, q] = Math.sign(area([hit.pt, pa, pb])) === Math.sign(area(stem.ring)) ? [pa, pb] : [pb, pa];
          const mid: Point = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2];
          const away = Math.hypot(hit.pt[0] - mid[0], hit.pt[1] - mid[1]) || 1;
          const deep: Point = [hit.pt[0] + ((hit.pt[0] - mid[0]) / away) * 20, hit.pt[1] + ((hit.pt[1] - mid[1]) / away) * 20];
          patches.push(`M${r(deep[0])} ${r(deep[1])} L${r(p[0])} ${r(p[1])} Q${r(hit.pt[0])} ${r(hit.pt[1])} ${r(q[0])} ${r(q[1])} Z`);
        }
      }
    }
  }
  return patches;
}

function grownTo(samples: Sample[], progress: number): Sample[] {
  if (progress >= 1) return samples;
  const out: Sample[] = [];
  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i];
    if (cur.s <= progress) {
      out.push(cur);
      continue;
    }
    const prev = samples[i - 1];
    const f = (progress - prev.s) / (cur.s - prev.s);
    out.push({ p: [prev.p[0] + f * (cur.p[0] - prev.p[0]), prev.p[1] + f * (cur.p[1] - prev.p[1])], s: progress });
    break;
  }
  return out;
}

function growingWidth(full: (s: number) => number, progress: number) {
  if (progress >= 1) return full;
  const tip = full(1);
  const zone = 0.35 * Math.pow(1 - progress, 0.6);
  return (s: number) => {
    const x = Math.min(1, (progress - s) / zone);
    return tip + (full(s) - tip) * x * x * (3 - 2 * x);
  };
}

/**
 * The tendril's filled outline as SVG path data, in the icon's 1024 × 1024 space.
 * `stem` and `curl` say how far each has grown, from 0 to 1.
 */
export function tendrilPath(stem = 1, curl = 1): string {
  if (stem <= 0) return "";
  const mainSamples = grownTo(MAIN, stem);
  const m = outline(mainSamples, growingWidth(mainWidth, stem));
  const parts = [catmull(m.ring)];
  const sideSamples = grownTo(SIDE, curl);
  if (curl > 0 && sideSamples.length >= 2) {
    const s = outline(sideSamples, growingWidth(sideWidth, curl));
    if (Math.sign(area(s.ring)) !== Math.sign(area(m.ring))) s.ring.reverse();
    parts.push(catmull(s.ring), ...fillets(m, s, 44 * Math.min(1, curl * 4)));
  }
  return parts.join(" ");
}

export function iconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <rect x="64" y="64" width="896" height="896" rx="200" fill="${ICON_PAPER}"/>
  <rect x="64.5" y="64.5" width="895" height="895" rx="199.5" fill="none" stroke="${ICON_INK}" stroke-opacity="0.12"/>
  <path fill="${ICON_INK}" d="${tendrilPath()}"/>
</svg>
`;
}
