const P = params({
  sky: "#eef0ea",
  bark: "#2b2a26",
  spread: { type: "int", min: 5, max: 60, value: 22 },
  shrink: { min: 0.5, max: 0.85, value: 0.72 },
  trunk: { type: "int", min: 100, max: 450, value: 300 },
  levels: { type: "int", min: 2, max: 13, value: 10 },
});

function setup() {
  createCanvas(...canvasSize(1080, 1350));
  angleMode(DEGREES);
  rectMode(CENTER);
  loopLength(8);
}

function draw() {
  background(P.sky);
  stroke(P.bark);
  function branch(len, level) {
    strokeWeight(level * 1.4);
    line(0, 0, 0, -len);
    translate(0, -len);
    if (level > 1) {
      push();
      rotate(P.spread + osc(-6, 6, 8));
      branch(len * P.shrink, level - 1);
      pop();
      push();
      rotate(-(P.spread + osc(-6, 6, 8)));
      branch(len * P.shrink, level - 1);
      pop();
    }
  }
  push();
  translate(width / 2, height);
  branch(P.trunk, P.levels);
  pop();
}
