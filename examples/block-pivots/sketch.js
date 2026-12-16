const P = knobs({
  paper: "#efe9dd",
  cells: { type: "int", min: 4, max: 30, value: 14 },
  wave: { type: "int", min: 800, max: 4000, value: 1200 },
  ink: "#243447",
  flash: "#e4572e",
});

let turn;

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  angleMode(DEGREES);
  rectMode(CENTER);
  loopLength(6);
}

function draw() {
  background(P.paper);
  noStroke();
  for (let row = 0; row < P.cells; row++) {
    for (let col = 0; col < P.cells; col++) {
      let x = (col + 0.5) * (width / P.cells);
      let y = (row + 0.5) * (height / P.cells);
      let cell = min(width / P.cells, height / P.cells);
      push();
        translate(x, y);
        turn = ease("inOut", constrain((((phase() + 1) - dist(x, y, width / 2, height / 2) / P.wave) % 1) * 3, 0, 1));
        rotate(turn * 180);
        fill(lerpColor(color(P.ink), color(P.flash), sin(turn * 180)));
        rect(0, 0, cell * 0.85, cell * 0.2);
      pop();
    }
  }
}
