const P = knobs({
  particles: { type: "int", min: 50, max: 3000, value: 1200, label: "Particles" },
  attractors: { type: "int", min: 1, max: 6, value: 3, label: "Attractors" },
  steps: { type: "int", min: 20, max: 400, value: 180, label: "Steps" },
  pull: { min: 0.1, max: 3, value: 1, label: "Pull" },
  launch: { min: 0, max: 8, value: 2.5, label: "Launch speed" },
  swirl: { min: 0, max: 2, value: 0.3, label: "Swirl" },
  friction: { min: 0.9, max: 1, value: 0.985, label: "Friction" },
  alpha: { type: "int", min: 5, max: 255, value: 40, label: "Ink strength" },
  weight: { min: 0.2, max: 2, value: 0.7, label: "Line weight" },
  palette: ["#22313f", "#8c3b2a", "#c79a4e"],
  background: "#f2eee6",
});

function setup() {
  createCanvas(...canvasSize(1080, 1350));
  noLoop();
}

function draw() {
  background(P.background);
  const s = width / 1080;
  const wells = [];
  for (let i = 0; i < P.attractors; i++) {
    wells.push({ x: random(0.25, 0.75) * width, y: random(0.25, 0.75) * height, m: random(0.6, 1.4) });
  }
  noFill();
  strokeWeight(P.weight * s);

  for (let i = 0; i < P.particles; i++) {
    const a = (i / P.particles) * TWO_PI;
    const r = min(width, height) * random(0.42, 0.48);
    let x = width / 2 + r * cos(a);
    let y = height / 2 + r * sin(a);
    let vx = -sin(a) * P.launch * s;
    let vy = cos(a) * P.launch * s;
    const c = color(P.palette[floor((i / P.particles) * P.palette.length)]);
    c.setAlpha(P.alpha);
    stroke(c);
    beginShape();
    for (let k = 0; k < P.steps; k++) {
      vertex(x, y);
      for (const w of wells) {
        const dx = w.x - x;
        const dy = w.y - y;
        const d2 = dx * dx + dy * dy + 900 * s * s;
        const f = (P.pull * w.m * 1400 * s) / d2;
        vx += dx * f * 0.05 - dy * f * 0.05 * P.swirl;
        vy += dy * f * 0.05 + dx * f * 0.05 * P.swirl;
      }
      vx *= P.friction;
      vy *= P.friction;
      x += vx;
      y += vy;
    }
    endShape();
  }
}
