const P = knobs({
  lines: { type: "int", min: 1, max: 30, value: 10 },
  splitChance: { type: "int", min: 30, max: 100, value: 80 },
  depth: { type: "int", min: 1, max: 12, value: 7 },
  palette: ["#d62828", "#1d3557", "#f2c14e", "#f2efe6", "#f2efe6"],
});

function setup() {
  createCanvas(...canvasSize(1080, 1350));
  angleMode(DEGREES);
  rectMode(CENTER);
  noLoop();
}

function draw() {
  background("#1a1917");
  stroke("#1a1917");
  strokeWeight(P.lines);
  function split(x, y, w, h, depth) {
    if (depth > 0 && chance(P.splitChance / 100)) {
      if (w > h) {
        split(x - w / 4, y, w / 2, h, depth - 1);
        split(x + w / 4, y, w / 2, h, depth - 1);
      } else {
        split(x, y - h / 4, w, h / 2, depth - 1);
        split(x, y + h / 4, w, h / 2, depth - 1);
      }
      return;
    }
    fill(random(["#f2efe6", "#f2efe6", random(P.palette)]));
    rect(x, y, w, h);
  }
  split(width / 2, height / 2, width, height, P.depth);
}
