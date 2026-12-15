const P = knobs({
  paper: "#f4f2ee",
  count: { type: "int", min: 2, max: 30, value: 9 },
  palette: ["#264653", "#2a9d8f", "#e9c46a", "#f4a261", "#e76f51"],
});

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  angleMode(DEGREES);
  rectMode(CENTER);
  noLoop();
}

function draw() {
  background(P.paper);
  noStroke();
  for (let row = 0; row < P.count; row++) {
    for (let col = 0; col < P.count; col++) {
      let x = (col + 0.5) * (width / P.count);
      let y = (row + 0.5) * (height / P.count);
      let cell = min(width / P.count, height / P.count);
      fill(random(P.palette));
      circle(x, y, cell * random(0.3, 0.95));
    }
  }
}
