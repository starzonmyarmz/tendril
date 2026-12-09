const P = params({
  lines: { type: "int", min: 10, max: 120, value: 64, label: "Lines" },
  height: { min: 0, max: 300, value: 120, label: "Peak height" },
  roughness: { min: 0.001, max: 0.03, value: 0.009, label: "Roughness" },
  focus: { min: 0.1, max: 1, value: 0.32, label: "Width of the peaks" },
  margin: { min: 0.05, max: 0.3, value: 0.16, label: "Margin" },
  weight: { min: 0.5, max: 4, value: 1.6, label: "Line weight" },
  ink: "#ece6da",
  background: "#151515",
});

function setup() {
  createCanvas(...canvasSize(1080, 1350));
  noLoop();
}

function draw() {
  background(P.background);
  const s = width / 1080;
  const left = width * P.margin;
  const right = width - left;
  const top = height * P.margin + P.height * s;
  const bottom = height - height * P.margin;
  const gapY = (bottom - top) / max(1, P.lines - 1);
  const step = 4 * s;

  stroke(P.ink);
  strokeWeight(P.weight * s);
  strokeJoin(ROUND);
  fill(P.background);

  for (let i = 0; i < P.lines; i++) {
    const y0 = top + i * gapY;
    beginShape();
    vertex(left, y0);
    for (let x = left; x <= right; x += step) {
      const u = (x - left) / (right - left) - 0.5;
      const envelope = exp(-(u * u) / (2 * pow(P.focus * 0.25, 2)));
      const n = noise(x * P.roughness / s, i * 0.35);
      const bump = pow(n, 2.2) * P.height * s * 2.2 * envelope;
      vertex(x, y0 - bump - noise(x * 0.05 / s, i) * 3 * s * envelope);
    }
    vertex(right, y0);
    endShape();
  }
}
