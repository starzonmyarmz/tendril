const P = knobs({
  depth: { type: "int", min: 1, max: 10, value: 7, label: "Depth" },
  stopChance: { min: 0, max: 0.6, value: 0.18, label: "Chance to stop early" },
  minSize: { min: 10, max: 200, value: 48, label: "Smallest block" },
  gap: { min: 0, max: 24, value: 8, label: "Gap" },
  balance: { min: 0.1, max: 0.5, value: 0.32, label: "Split balance" },
  plainChance: { min: 0, max: 1, value: 0.45, label: "Plain blocks" },
  details: { type: "choice", options: ["Mixed", "Lines", "Dots", "None"], value: "Mixed", label: "Details" },
  palette: ["#203040", "#d2a24c", "#b6462f", "#e9e2d3", "#6d8a86"],
  background: "#f3efe7",
});

function setup() {
  createCanvas(...canvasSize(1080, 1350));
  noLoop();
}

function draw() {
  background(P.background);
  const s = width / 1080;
  const m = 40 * s;
  divide(m, m, width - m * 2, height - m * 2, P.depth, s);
}

function divide(x, y, w, h, level, s) {
  const tooSmall = min(w, h) < P.minSize * s * 2;
  if (level === 0 || tooSmall || (level < P.depth - 1 && chance(P.stopChance))) {
    block(x, y, w, h, s);
    return;
  }
  const t = random(P.balance, 1 - P.balance);
  if (w > h * random(0.7, 1.3)) {
    divide(x, y, w * t, h, level - 1, s);
    divide(x + w * t, y, w * (1 - t), h, level - 1, s);
  } else {
    divide(x, y, w, h * t, level - 1, s);
    divide(x, y + h * t, w, h * (1 - t), level - 1, s);
  }
}

function block(x, y, w, h, s) {
  const g = (P.gap * s) / 2;
  x += g;
  y += g;
  w -= g * 2;
  h -= g * 2;
  if (w <= 0 || h <= 0) return;
  const base = random(P.palette);
  noStroke();
  fill(base);
  rect(x, y, w, h);
  if (chance(P.plainChance) || P.details === "None") return;

  const others = P.palette.filter((c) => c !== base);
  const ink = others.length ? random(others) : P.background;
  const kind = P.details === "Mixed" ? random(["Lines", "Dots", "Circle"]) : P.details;
  const step = 9 * s;
  if (kind === "Lines") {
    stroke(ink);
    strokeWeight(1.6 * s);
    const vertical = chance(0.5);
    if (vertical) for (let lx = x + step / 2; lx < x + w; lx += step) line(lx, y, lx, y + h);
    else for (let ly = y + step / 2; ly < y + h; ly += step) line(x, ly, x + w, ly);
  } else if (kind === "Dots") {
    fill(ink);
    for (let dy = y + step; dy < y + h - step / 2; dy += step * 1.4) {
      for (let dx = x + step; dx < x + w - step / 2; dx += step * 1.4) circle(dx, dy, 3 * s);
    }
  } else {
    fill(ink);
    circle(x + w / 2, y + h / 2, min(w, h) * 0.6);
  }
}
