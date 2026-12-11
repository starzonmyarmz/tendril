export interface Point {
  x: number;
  y: number;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A place between statement blocks. */
export interface Gap extends Point {
  stack: Box;
  /** On top of the stack, where the dragged block's bottom edge can meet it too. */
  above?: boolean;
}

/** Weighs sideways distance against vertical, to pick between gaps at different depths. */
const SIDEWAYS = 0.25;

const between = (n: number, min: number, max: number) => n >= min && n <= max;

function distance(p: Point, b: Box) {
  return Math.hypot(Math.max(b.left - p.x, 0, p.x - b.right), Math.max(b.top - p.y, 0, p.y - b.bottom));
}

function area(b: Box) {
  return (b.right - b.left) * (b.bottom - b.top);
}

/** The nearest gap. `reach` only limits blocks outside the stack. */
export function nearestGap<T extends Gap>(gaps: T[], dragged: Box, pointer: Point, reach: number): T | null {
  let best: T | null = null;
  let bestScore = Infinity;
  for (const gap of gaps) {
    const { stack } = gap;
    const beside = [dragged.left, pointer.x].some((x) => between(x, stack.left - reach, stack.right + reach));
    if (!beside) continue;
    const sideways = Math.abs(dragged.left - gap.x) * SIDEWAYS;
    const fromTop = Math.abs(dragged.top - gap.y);
    if (fromTop < reach || between(dragged.top, stack.top, stack.bottom)) {
      const score = fromTop + sideways;
      if (score < bestScore) [best, bestScore] = [gap, score];
    }
    if (!gap.above) continue;
    const fromBottom = Math.abs(dragged.bottom - gap.y);
    const score = fromBottom + sideways;
    if (fromBottom < reach && score < bestScore) [best, bestScore] = [gap, score];
  }
  return best;
}

/** The innermost input under the pointer, or else the one nearest the block's corner. */
export function nearestSlot<T extends { box: Box }>(slots: T[], dragged: Box, pointer: Point, reach: number): T | null {
  const under = slots.filter((s) => distance(pointer, s.box) === 0).sort((a, b) => area(a.box) - area(b.box));
  if (under.length) return under[0];
  const corner = { x: dragged.left, y: dragged.top };
  let best: T | null = null;
  let bestDist = reach;
  for (const s of slots) {
    const dist = distance(corner, s.box);
    const closer = dist < bestDist || (best && dist === bestDist && area(s.box) < area(best.box));
    if (closer) [best, bestDist] = [s, dist];
  }
  return best;
}
