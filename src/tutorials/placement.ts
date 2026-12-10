export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Obstacle {
  box: Box;
  weight: number;
}

export interface Spot {
  left: number;
  top: number;
  width: number;
}

const STAY = 0.7;
const NARROWER = [1, 0.9, 0.8];

function overlap(a: Box, b: Box) {
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * Picks the corner of one of the areas where a card covers the least of the obstacles.
 * Areas are tried in order, bottom corners before top ones, so ties keep the earlier spot.
 * It narrows a little when that clears an obstacle, guessing that its text grows taller in proportion.
 * The current spot wins unless another covers clearly less, so the card doesn't hop around.
 */
export function placeCard(
  areas: Box[],
  card: { width: number; height: number; renderedWidth?: number },
  inset: number,
  obstacles: Obstacle[],
  current: Spot | null = null,
): Spot | null {
  const rendered = card.renderedWidth ?? card.width;
  let best: Spot | null = null;
  let bestCost = Infinity;
  for (const area of areas) {
    const widths = new Set(NARROWER.map((s) => Math.round(Math.min(card.width * s, area.width - inset * 2))));
    for (const width of widths) {
      const height = (card.height * rendered) / width;
      if (width <= 0 || height > area.height - inset * 2) continue;
      const right = area.left + area.width - inset - width;
      const left = area.left + inset;
      const bottom = area.top + area.height - inset - height;
      const top = area.top + inset;
      for (const [x, y] of [
        [right, bottom],
        [left, bottom],
        [right, top],
        [left, top],
      ]) {
        const spot = { left: x, top: y, width, height };
        const raw = obstacles.reduce((sum, o) => sum + overlap(spot, o.box) * o.weight, 0) + (card.width - width);
        const isCurrent = current && Math.abs(current.left - x) < 1 && Math.abs(current.top - y) < 1 && current.width === width;
        const cost = isCurrent ? raw * STAY - 1 : raw;
        if (cost < bestCost) {
          bestCost = cost;
          best = { left: Math.round(x), top: Math.round(y), width };
        }
      }
    }
  }
  return best;
}
