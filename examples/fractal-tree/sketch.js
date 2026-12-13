const P = knobs({
  depth: { type: "int", min: 1, max: 12, value: 10, label: "Depth" },
  trunk: { min: 0.1, max: 0.35, value: 0.2, label: "Trunk length" },
  shrink: { min: 0.55, max: 0.85, value: 0.72, label: "Branch shrink" },
  spread: { min: 5, max: 60, value: 20, label: "Spread (degrees)" },
  jitter: { min: 0, max: 1, value: 0.35, label: "Irregularity" },
  bend: { min: -30, max: 30, value: 4, label: "Wind" },
  blossoms: { min: 0, max: 1, value: 0.6, label: "Blossoms" },
  bark: "#2b2622",
  palette: ["#a2543a", "#c9a66b", "#7d8c6a", "#e3c9b8"],
  background: "#f1ece3",
});

function setup() {
  createCanvas(...canvasSize(1080, 1350));
  noLoop();
}

function draw() {
  background(P.background);
  stroke(P.bark);
  strokeCap(ROUND);
  noFill();
  const ground = height * 0.92;
  line(width * 0.2, ground, width * 0.8, ground);
  translate(width / 2, ground);
  branch(height * P.trunk, P.depth, width * 0.022);
}

function branch(len, level, weight) {
  strokeWeight(weight);
  stroke(P.bark);
  line(0, 0, 0, -len);
  translate(0, -len);
  if (level <= 1) {
    if (chance(P.blossoms)) {
      noStroke();
      const c = color(random(P.palette));
      c.setAlpha(200);
      fill(c);
      circle(random(-3, 3), random(-3, 3), random(4, 11) * (width / 1080));
    }
    return;
  }
  const spread = radians(P.spread);
  const wind = radians(P.bend) / P.depth;
  for (const side of [-1, 1]) {
    push();
    rotate(side * spread * (1 + random(-P.jitter, P.jitter)) + wind);
    branch(len * P.shrink * (1 + random(-P.jitter, P.jitter) * 0.4), level - 1, weight * 0.7);
    pop();
  }
  if (chance(P.jitter * 0.5) && level > 2) {
    push();
    rotate(random(-spread, spread) * 0.4 + wind);
    branch(len * P.shrink * 0.8, level - 2, weight * 0.6);
    pop();
  }
}
