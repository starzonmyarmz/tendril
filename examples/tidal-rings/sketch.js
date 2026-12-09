const P = params({
  seconds: { min: 2, max: 20, value: 8, label: "Loop length (seconds)" },
  rings: { type: "int", min: 4, max: 90, value: 42, label: "Rings" },
  innerRadius: { min: 0, max: 0.3, value: 0.06, label: "Inner radius" },
  outerRadius: { min: 0.2, max: 0.5, value: 0.42, label: "Outer radius" },
  wobble: { min: 0, max: 1, value: 0.45, label: "Wobble" },
  detail: { min: 0.2, max: 3, value: 1.1, label: "Noise detail" },
  drift: { min: 0.1, max: 2, value: 0.7, label: "Drift" },
  weight: { min: 0.3, max: 4, value: 1.4, label: "Line weight" },
  palette: ["#1e3a5f", "#4f6d7a", "#c0a27a", "#c8553d"],
  background: "#f2eee6",
});

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  loopLength(P.seconds);
}

function draw() {
  background(P.background);
  translate(width / 2, height / 2);
  noFill();
  strokeWeight(P.weight * (width / 1080));
  const size = min(width, height);
  const steps = 200;

  for (let i = 0; i < P.rings; i++) {
    const t = P.rings > 1 ? i / (P.rings - 1) : 0;
    const r = size * lerp(P.innerRadius, P.outerRadius, t);
    stroke(paletteAt(P.palette, t));
    beginShape();
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * TWO_PI;
      const n = loopNoise(cos(a) * P.detail + i * 0.06, sin(a) * P.detail + i * 0.06, P.drift);
      const rr = r + (n - 0.5) * size * 0.25 * P.wobble * (0.3 + t);
      vertex(rr * cos(a), rr * sin(a));
    }
    endShape(CLOSE);
  }
}

function paletteAt(colors, t) {
  if (colors.length === 1) return colors[0];
  const x = constrain(t, 0, 1) * (colors.length - 1);
  const i = min(floor(x), colors.length - 2);
  return lerpColor(color(colors[i]), color(colors[i + 1]), x - i);
}
