const P = knobs({
  paper: "#f3eee3",
  seeds: { type: "int", min: 50, max: 1500, value: 700 },
  palette: ["#3d2c1e", "#c8553d", "#f2a541", "#588b8b", "#2f4858"],
  spacing: { type: "int", min: 6, max: 40, value: 17 },
  dot: { type: "int", min: 4, max: 40, value: 15 },
  angle: { min: 130, max: 145, value: 137.5 },
});

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  angleMode(DEGREES);
  rectMode(CENTER);
  loopLength(6);
}

function draw() {
  background(P.paper);
  noStroke();
  translate(width / 2, height / 2);
  for (let i = 0; i < P.seeds; i++) {
    fill(P.palette[floor(i) % P.palette.length]);
    circle(P.spacing * sqrt(i), 0, P.dot + 7 * sin(sqrt(i) * 40 - phase() * 360));
    rotate(P.angle);
  }
}
