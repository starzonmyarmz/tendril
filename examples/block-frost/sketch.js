const P = knobs({
  sky: "#1f3b57",
  ice: "#e8f1f8",
  thickness: { type: "int", min: 1, max: 20, value: 8 },
  reach: { type: "int", min: 200, max: 500, value: 420 },
  branches: { type: "int", min: 1, max: 12, value: 6 },
});

let x, twig;

function setup() {
  createCanvas(...canvasSize(1080, 1080));
  angleMode(DEGREES);
  rectMode(CENTER);
  noLoop();
}

function draw() {
  background(P.sky);
  stroke(P.ice);
  strokeWeight(P.thickness);
  noFill();
  for (let arm = 0; arm < 6; arm++) {
    push();
    translate(width / 2, height / 2);
    rotate((360 * arm) / 6);
    translate(0, 0);
    line(40, 0, P.reach, 0);
    for (let j = 0; j < P.branches; j++) {
      x = ((j + 1) * P.reach) / (P.branches + 1);
      twig = (2 * noise(j * 0.6, 0 * 0.6) * x * (P.reach - x)) / P.reach;
      line(x, 0, x + twig * 0.5, twig * 0.87);
      line(x, 0, x + twig * 0.5, twig * -0.87);
    }
    circle(P.reach, 0, 40);
    pop();
  }
  translate(width / 2, height / 2);
  circle(0, 0, 70);
}
