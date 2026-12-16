const P = knobs({
  paper: "#f2ede3",
  thread: { type: "int", min: 1, max: 12, value: 4 },
  cells: { type: "int", min: 3, max: 20, value: 9 },
  palette: ["#2b2d42", "#8d5a97", "#d17a22", "#3e7cb1", "#6b8f71"],
  most: { type: "int", min: 4, max: 20, value: 10 },
});

let threads, across;

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  angleMode(DEGREES);
  rectMode(CENTER);
  noLoop();
}

function draw() {
  background(P.paper);
  strokeWeight(P.thread);
  for (let row = 0; row < P.cells; row++) {
    for (let col = 0; col < P.cells; col++) {
      let x = (col + 0.5) * (width / P.cells);
      let y = (row + 0.5) * (height / P.cells);
      let cell = min(width / P.cells, height / P.cells);
      push();
        translate(x, y);
        rotate(random([0, 90]));
        stroke(random(P.palette));
        threads = floor(random(4, P.most + 1));
        for (let j = 0; j < threads; j++) {
          across = ((j + 0.5) / threads - 0.5) * cell * 0.8;
          line(cell * -0.4, across, cell * 0.4, across);
        }
      pop();
    }
  }
}
