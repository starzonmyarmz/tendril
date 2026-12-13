import type { Completion, CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import { completionPath } from "@codemirror/lang-javascript";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { RUNTIME } from "../reference/runtime";
import { helpCard } from "./helpCard";

const words = (text: string) => text.trim().split(/\s+/);

const RUNTIME_ENTRIES = RUNTIME.flatMap((g) => g.entries);

export const TENDRIL_FUNCTIONS = RUNTIME_ENTRIES.map((e) => e.name);

/** The parts of p5.js a sketch is likely to use. Sound, DOM, most file loading and browser sensors are left out. */
export const P5_FUNCTIONS = words(`
  createCanvas resizeCanvas createGraphics createImage createVector loadImage loadJSON pixelDensity frameRate noLoop loop isLooping redraw print
  background clear fill noFill stroke noStroke strokeWeight strokeCap strokeJoin erase noErase blendMode smooth noSmooth
  color colorMode lerpColor red green blue alpha hue saturation brightness lightness
  circle ellipse rect square line point triangle quad arc bezier spline bezierPoint bezierTangent splinePoint splineTangent splineProperty
  beginShape endShape vertex splineVertex bezierVertex bezierOrder beginContour endContour beginClip endClip clip
  rectMode ellipseMode imageMode angleMode
  push pop translate rotate rotateX rotateY rotateZ scale shearX shearY applyMatrix resetMatrix
  random randomGaussian randomSeed noise noiseDetail noiseSeed shuffle
  abs ceil floor round sqrt sq pow exp log min max mag dist norm map constrain lerp fract sin cos tan asin acos atan atan2 degrees radians
  text textAlign textFont textLeading textSize textStyle textWidth textAscent textDescent textWrap
  image tint noTint filter get set loadPixels updatePixels
  box sphere plane cone cylinder ellipsoid torus camera perspective ortho orbitControl lights ambientLight directionalLight pointLight noLights
  normalMaterial ambientMaterial specularMaterial shader createShader resetShader
  keyIsDown millis second minute hour day month year nf
`);

export const P5_VARIABLES = words(`
  width height frameCount deltaTime mouseX mouseY pmouseX pmouseY mouseIsPressed mouseButton key keyCode keyIsPressed pixels
  windowWidth windowHeight
`);

export const P5_CONSTANTS = words(`
  PI TWO_PI HALF_PI QUARTER_PI TAU DEGREES RADIANS WEBGL P2D
  CENTER CORNER CORNERS RADIUS LEFT RIGHT TOP BOTTOM BASELINE
  CLOSE OPEN CHORD PIE POINTS LINES TRIANGLES TRIANGLE_FAN TRIANGLE_STRIP QUADS QUAD_STRIP
  ROUND SQUARE PROJECT MITER BEVEL RGB HSB HSL NORMAL ITALIC BOLD
  BLEND ADD DARKEST LIGHTEST DIFFERENCE EXCLUSION MULTIPLY SCREEN REPLACE OVERLAY HARD_LIGHT SOFT_LIGHT DODGE BURN REMOVE
`);

const options = (names: string[], type: string, detail?: string) => names.map((label): Completion => ({ label, type, detail }));

const GLOBALS = [
  ...RUNTIME_ENTRIES.filter((e) => !e.deprecated).map(
    (entry): Completion => ({ label: entry.name, type: "function", detail: "Tendril", info: () => helpCard({ from: "Tendril", entry }, { link: false }) }),
  ),
  ...options(P5_FUNCTIONS, "function", "p5.js"),
  ...options(P5_VARIABLES, "variable", "p5.js"),
  ...options(P5_CONSTANTS, "constant", "p5.js"),
  ...options(["Math"], "variable"),
  // Without an exact match, Enter after `else` would accept a looser one, like `ellipse`.
  { label: "else", type: "keyword" },
];

const MATH = Object.getOwnPropertyNames(Math).map((label): Completion => ({ label, type: label === label.toUpperCase() ? "constant" : "function" }));

/**
 * The knobs a sketch makes, and the variables that hold them. Read from the editor's syntax tree,
 * because acorn can't parse code that's in the middle of being typed.
 */
export function findKnobs(state: EditorState) {
  const variables = new Set<string>();
  const names = new Set<string>();
  const text = (node: { from: number; to: number }) => state.sliceDoc(node.from, node.to);
  const tree = ensureSyntaxTree(state, state.doc.length, 100) ?? syntaxTree(state);
  tree.iterate({
    enter({ node }) {
      if (node.name !== "CallExpression") return;
      const callee = node.getChild("VariableName");
      if (!callee || !["knobs", "params"].includes(text(callee))) return;
      const target = node.prevSibling?.name === "Equals" ? node.prevSibling.prevSibling : null;
      if (target && /^Variable(Definition|Name)$/.test(target.name)) variables.add(text(target));
      const schema = node.getChild("ArgList")?.getChild("ObjectExpression");
      for (const property of schema?.getChildren("Property") ?? []) {
        const key = property.firstChild;
        if (key?.name !== "PropertyDefinition" && key?.name !== "String") continue;
        const name = text(key).replace(/^["']|["']$/g, "");
        if (/^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
      }
    },
  });
  return { variables, names: [...names] };
}

/** Suggests knob names after a knobs variable and a dot, and p5.js and Tendril names elsewhere. */
export function sketchCompletions(context: CompletionContext): CompletionResult | null {
  if (context.state.readOnly) return null;
  const at = completionPath(context);
  if (!at || /^\d/.test(at.name)) return null;
  const result = (list: Completion[]): CompletionResult => ({ from: context.pos - at.name.length, options: list, validFor: /^[\w$]*$/ });
  if (!at.path.length) return result(GLOBALS);
  if (at.path.length > 1) return null;
  const knobs = findKnobs(context.state);
  if (knobs.variables.has(at.path[0])) return result(options(knobs.names, "property"));
  return at.path[0] === "Math" ? result(MATH) : null;
}
