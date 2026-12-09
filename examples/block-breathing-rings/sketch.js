const P = params({
  paper: "#f4f2ee",
  thickness: { type: "int", min: 1, max: 8, value: 2 },
  rings: { type: "int", min: 1, max: 12, value: 5 },
  palette: ["#1d3557", "#457b9d", "#e63946", "#a8dadc", "#1a1917"],
  copies: { type: "int", min: 3, max: 36, value: 12 },
  size: { type: "int", min: 10, max: 300, value: 90 },
});

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  angleMode(DEGREES);
  rectMode(CENTER);
  loopLength(6);
}

function draw() {
  background(P.paper);
  noFill();
  strokeWeight(P.thickness);
  for (let ring = 0; ring < P.rings; ring++) {
    stroke(P.palette[floor(ring) % P.palette.length]);
    for (let i = 0; i < P.copies; i++) {
      push();
      translate(width / 2, height / 2);
      rotate((360 * i) / P.copies);
      translate(ring * 50 + osc(40, 160, 6), 0);
      circle(0, 0, P.size);
      pop();
    }
  }
}
