const P = knobs({
  paper: "#f5efe4",
  thickness: { type: "int", min: 2, max: 40, value: 22 },
  rings: { type: "int", min: 2, max: 16, value: 10 },
  palette: ["#1b3a4b", "#e07a5f", "#3d8a7a", "#f2cc8f", "#81425b"],
  sweep: { type: "int", min: 30, max: 330, value: 190 },
  gap: { type: "int", min: 40, max: 120, value: 80 },
});

let start, sweep;

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  angleMode(DEGREES);
  rectMode(CENTER);
  loopLength(8);
}

function draw() {
  background(P.paper);
  noFill();
  strokeWeight(P.thickness);
  translate(width / 2, height / 2);
  for (let i = 0; i < P.rings; i++) {
    stroke(P.palette[floor(i) % P.palette.length]);
    start = i * 37 + phase() * 360 * ((i % 2) * 2 - 1);
    sweep = P.sweep + 110 * sin(phase() * 360 * 2 + i * 40);
    arc(0, 0, 110 + i * P.gap, 110 + i * P.gap, start, start + sweep);
  }
}
