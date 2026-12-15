const P = knobs({
  paper: "#1c1410",
  bars: { type: "int", min: 12, max: 300, value: 150 },
  hole: { type: "int", min: 0, max: 300, value: 70 },
  roughness: { min: 0.2, max: 6, value: 2 },
  reach: { type: "int", min: 200, max: 1400, value: 750 },
  ember: "#9e1f1a",
  flame: "#ffe08a",
  thickness: { type: "int", min: 2, max: 40, value: 8 },
});

let heat, flare;

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  angleMode(DEGREES);
  rectMode(CENTER);
  loopLength(8);
}

function draw() {
  background(P.paper);
  noStroke();
  for (let i = 0; i < P.bars; i++) {
    let angle = (360 * i) / P.bars;
    push();
    translate(width / 2, height / 2);
    rotate(angle);
    translate(P.hole, 0);
    heat = loopNoise(cos(angle) * P.roughness, sin(angle) * P.roughness, 0.8);
    flare = heat * heat * P.reach;
    fill(lerpColor(color(P.ember), color(P.flame), constrain(flare / 380, 0, 1)));
    rect(flare / 2, 0, flare, P.thickness);
    pop();
  }
}
