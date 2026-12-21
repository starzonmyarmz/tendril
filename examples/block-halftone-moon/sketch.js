const P = knobs({
  night: "#11161c",
  moon: "#f3e7c9",
  orbit: { type: "int", min: 0, max: 600, value: 380 },
  dots: { type: "int", min: 16, max: 90, value: 44 },
  radius: { type: "int", min: 150, max: 520, value: 420 },
  glow: { type: "int", min: 300, max: 1500, value: 750 },
});

let lightX, lightY, toMiddle, toLight, inside, lit;

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  angleMode(DEGREES);
  rectMode(CENTER);
  loopLength(10);
}

function draw() {
  background(P.night);
  noStroke();
  fill(P.moon);
  lightX = width / 2 + cos(phase() * 360) * P.orbit;
  lightY = height / 2 + sin(phase() * 360) * P.orbit;
  for (let row = 0; row < P.dots; row++) {
    for (let col = 0; col < P.dots; col++) {
      let x = (col + 0.5) * (width / P.dots);
      let y = (row + 0.5) * (height / P.dots);
      let cell = min(width / P.dots, height / P.dots);
      toMiddle = dist(x, y, width / 2, height / 2);
      toLight = dist(x, y, lightX, lightY);
      inside = map(toMiddle, P.radius, P.radius - 15, 0, 1, true);
      lit = map(toLight, 0, P.glow, 1, 0, true);
      circle(x, y, cell * inside * lit);
    }
  }
}
