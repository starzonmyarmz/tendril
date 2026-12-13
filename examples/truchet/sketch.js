const P = knobs({
  columns: { type: "int", min: 3, max: 40, value: 12, label: "Columns" },
  style: { type: "choice", options: ["Arcs", "Diagonals", "Triangles"], value: "Arcs", label: "Tile style" },
  thickness: { min: 0.05, max: 0.6, value: 0.28, label: "Line thickness" },
  accentChance: { min: 0, max: 0.5, value: 0.08, label: "Accent tiles" },
  ink: "#1c1b19",
  accent: "#b5452f",
  background: "#f2ede4",
});

function setup() {
  createCanvas(...canvasSize(1080, 1350));
  noLoop();
}

function draw() {
  background(P.background);
  const cell = width / P.columns;
  const rows = ceil(height / cell);
  const top = (height - rows * cell) / 2;

  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < P.columns; i++) {
      const turn = floor(random(4));
      const accented = chance(P.accentChance);
      push();
      translate(i * cell + cell / 2, top + j * cell + cell / 2);
      rotate(turn * HALF_PI);
      drawTile(cell, accented ? P.accent : P.ink);
      pop();
    }
  }
}

function drawTile(c, col) {
  const h = c / 2;
  if (P.style === "Triangles") {
    noStroke();
    fill(col);
    triangle(-h, -h, h, -h, -h, h);
    return;
  }
  noFill();
  stroke(col);
  strokeWeight(c * P.thickness);
  strokeCap(P.style === "Arcs" ? SQUARE : ROUND);
  if (P.style === "Arcs") {
    arc(-h, -h, c, c, 0, HALF_PI);
    arc(h, h, c, c, PI, PI + HALF_PI);
  } else {
    line(-h, -h, h, h);
  }
}
