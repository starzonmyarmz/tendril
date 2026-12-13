const P = knobs({
  attempts: { type: "int", min: 500, max: 12000, value: 6000, label: "Attempts" },
  maxRadius: { min: 10, max: 300, value: 140, label: "Largest circle" },
  minRadius: { min: 1, max: 20, value: 3, label: "Smallest circle" },
  gap: { min: 0, max: 12, value: 3, label: "Gap" },
  rings: { type: "int", min: 1, max: 12, value: 5, label: "Rings in each circle" },
  margin: { min: 0, max: 0.2, value: 0.06, label: "Margin" },
  palette: ["#1f2a36", "#c8553d", "#e8c39e", "#6f8f8a", "#2f4858"],
  background: "#efe9df",
});

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  noLoop();
}

function draw() {
  background(P.background);
  const s = width / 1080;
  const m = P.margin * min(width, height);
  const circles = [];

  for (let i = 0; i < P.attempts; i++) {
    const x = random(m, width - m);
    const y = random(m, height - m);
    let r = min(P.maxRadius * s, x - m, width - m - x, y - m, height - m - y);
    for (const c of circles) {
      const d = dist(x, y, c.x, c.y) - c.r - P.gap * s;
      if (d < r) r = d;
      if (r < P.minRadius * s) break;
    }
    if (r >= P.minRadius * s) circles.push({ x, y, r, color: random(P.palette) });
  }

  noStroke();
  for (const c of circles) {
    const rings = max(1, min(P.rings, floor(c.r / (4 * s))));
    for (let k = 0; k < rings; k++) {
      const rr = c.r * (1 - k / rings);
      fill(k % 2 === 0 ? c.color : P.background);
      circle(c.x, c.y, rr * 2);
    }
  }
}
