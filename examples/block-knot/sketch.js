const P = knobs({
  night: "#0e1120",
  copies: { type: "int", min: 60, max: 720, value: 360 },
  twists: { type: "int", min: 1, max: 9, value: 3 },
  far: "#1c2452",
  near: "#6e4426",
  size: { type: "int", min: 60, max: 160, value: 125 },
});

let t, ring, depth;

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  angleMode(DEGREES);
  rectMode(CENTER);
  loopLength(12);
}

function draw() {
  blendMode(BLEND);
  background(P.night);
  blendMode(SCREEN);
  noStroke();
  translate(width / 2, height / 2);
  for (let i = 0; i < P.copies; i++) {
    t = (360 * i) / P.copies + phase() * 360;
    ring = 2 + cos(P.twists * t);
    depth = sin(P.twists * t);
    fill(lerpColor(color(P.far), color(P.near), (depth + 1) / 2));
    circle(P.size * ring * cos(2 * t), P.size * ring * sin(2 * t), 60 + 30 * depth);
  }
}
