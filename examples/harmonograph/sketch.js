const P = knobs({
  seconds: { min: 2, max: 30, value: 12, label: "Loop length (seconds)" },
  turns: { min: 10, max: 200, value: 90, label: "Length of the line" },
  damping: { min: 0, max: 0.05, value: 0.012, label: "Damping" },
  detune: { min: 0, max: 0.05, value: 0.012, label: "Detune" },
  size: { min: 0.1, max: 0.5, value: 0.4, label: "Size" },
  weight: { min: 0.3, max: 3, value: 0.9, label: "Line weight" },
  palette: ["#22313f", "#4f6d7a", "#b5452f"],
  background: "#f3efe7",
});

let freq;

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  loopLength(P.seconds);
  const a = random([2, 3, 4]);
  const b = a + random([0, 1, 1, 2]);
  freq = [a, b, b, a].map((f) => f + random(-1, 1) * P.detune);
}

function draw() {
  background(P.background);
  translate(width / 2, height / 2);
  noFill();
  strokeWeight(P.weight * (width / 1080));
  const A = min(width, height) * P.size;
  const spin = phase() * TWO_PI;
  const total = P.turns * TWO_PI;
  const steps = floor(P.turns * 80);
  const chunk = 60;

  for (let start = 0; start < steps; start += chunk) {
    stroke(paletteAt(P.palette, start / steps));
    beginShape();
    for (let k = start; k <= min(steps, start + chunk); k++) {
      const t = (k / steps) * total;
      const decay = exp(-P.damping * t);
      const x = A * 0.5 * decay * (sin(freq[0] * t + spin) + sin(freq[1] * t));
      const y = A * 0.5 * decay * (cos(freq[2] * t) + cos(freq[3] * t + spin));
      vertex(x, y);
    }
    endShape();
  }
}

function paletteAt(colors, t) {
  if (colors.length === 1) return colors[0];
  const x = constrain(t, 0, 1) * (colors.length - 1);
  const i = min(floor(x), colors.length - 2);
  return lerpColor(color(colors[i]), color(colors[i + 1]), x - i);
}
