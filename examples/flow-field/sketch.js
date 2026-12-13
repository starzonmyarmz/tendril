const P = knobs({
  particles: { type: "int", min: 100, max: 4000, value: 1400 },
  noiseScale: { min: 0.0005, max: 0.01, value: 0.0028 },
  steps: { type: "int", min: 10, max: 400, value: 160 },
  stepLength: { min: 0.5, max: 6, value: 2 },
  weight: { min: 0.2, max: 3, value: 0.6 },
  curl: { min: 0.5, max: 6, value: 2.4 },
  palette: ["#1d3557", "#457b9d", "#a8dadc", "#e63946", "#f1faee"],
  background: "#f4f2ee",
});

function setup() {
  createCanvas(...canvasSize(1080, 1350));
  noLoop();
}

function draw() {
  background(P.background);
  noFill();
  strokeWeight(P.weight);
  for (let i = 0; i < P.particles; i++) {
    let x = random(width);
    let y = random(height);
    const c = color(random(P.palette));
    c.setAlpha(150);
    stroke(c);
    beginShape();
    for (let s = 0; s < P.steps; s++) {
      vertex(x, y);
      const angle = noise(x * P.noiseScale, y * P.noiseScale) * TWO_PI * P.curl;
      x += cos(angle) * P.stepLength;
      y += sin(angle) * P.stepLength;
      if (x < 0 || x > width || y < 0 || y > height) break;
    }
    endShape();
  }
}
