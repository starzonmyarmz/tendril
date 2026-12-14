import type { Block, Workspace } from "./model";

/** JavaScript operator precedence, lowest number binds tightest (same values Blockly used). */
export const Order = {
  ATOMIC: 0,
  NEW: 1.1,
  MEMBER: 1.2,
  FUNCTION_CALL: 2,
  INCREMENT: 3,
  DECREMENT: 3,
  BITWISE_NOT: 4.1,
  UNARY_PLUS: 4.2,
  UNARY_NEGATION: 4.3,
  LOGICAL_NOT: 4.4,
  TYPEOF: 4.5,
  VOID: 4.6,
  DELETE: 4.7,
  AWAIT: 4.8,
  EXPONENTIATION: 5,
  MULTIPLICATION: 5.1,
  DIVISION: 5.2,
  MODULUS: 5.3,
  SUBTRACTION: 6.1,
  ADDITION: 6.2,
  BITWISE_SHIFT: 7,
  RELATIONAL: 8,
  IN: 8,
  INSTANCEOF: 8,
  EQUALITY: 9,
  BITWISE_AND: 10,
  BITWISE_XOR: 11,
  BITWISE_OR: 12,
  LOGICAL_AND: 13,
  LOGICAL_OR: 14,
  CONDITIONAL: 15,
  ASSIGNMENT: 16,
  YIELD: 17,
  COMMA: 18,
  NONE: 99,
} as const;

const ORDER_OVERRIDES: Array<[number, number]> = [
  [Order.FUNCTION_CALL, Order.MEMBER],
  [Order.FUNCTION_CALL, Order.FUNCTION_CALL],
  [Order.MEMBER, Order.MEMBER],
  [Order.MEMBER, Order.FUNCTION_CALL],
  [Order.LOGICAL_NOT, Order.LOGICAL_NOT],
  [Order.MULTIPLICATION, Order.MULTIPLICATION],
  [Order.ADDITION, Order.ADDITION],
  [Order.LOGICAL_AND, Order.LOGICAL_AND],
  [Order.LOGICAL_OR, Order.LOGICAL_OR],
];

const JS_RESERVED =
  "break,case,catch,class,const,continue,debugger,default,delete,do,else,export,extends,finally,for,function,if,import,in,instanceof,new,return,super,switch,this,throw,try,typeof,var,void,while,with,yield,enum,implements,interface,let,package,private,protected,public,static,await,null,true,false,arguments";

export type NameType = "VARIABLE" | "PROCEDURE" | "DEVELOPER_VARIABLE";

/** Hands out names that don't collide with each other or with reserved words. */
export class Names {
  private db = new Map<NameType, Map<string, string>>();
  private dbReverse = new Set<string>();
  private reserved: Set<string>;

  constructor(reserved: string) {
    this.reserved = new Set(reserved.split(",").filter(Boolean));
  }

  reset() {
    this.db.clear();
    this.dbReverse.clear();
  }

  getName(name: string, type: NameType) {
    const key = name.toLowerCase();
    if (!this.db.has(type)) this.db.set(type, new Map());
    const map = this.db.get(type)!;
    const hit = map.get(key);
    if (hit !== undefined) return hit;
    const distinct = this.getDistinctName(name, type);
    map.set(key, distinct);
    return distinct;
  }

  getDistinctName(name: string, _type: NameType = "VARIABLE") {
    const safe = this.safeName(name);
    let suffix: number | null = null;
    while (this.dbReverse.has(safe + (suffix ?? "")) || this.reserved.has(safe + (suffix ?? ""))) suffix = suffix ? suffix + 1 : 2;
    const out = safe + (suffix ?? "");
    this.dbReverse.add(out);
    return out;
  }

  safeName(name: string) {
    if (!name) return "unnamed";
    let s = encodeURI(name.replace(/ /g, "_")).replace(/[^\w]/g, "_");
    if ("0123456789".includes(s[0])) s = `my_${s}`;
    return s;
  }
}

export type GenOutput = string | [string, number] | null;
export type GenFn<G> = (block: Block, g: G) => GenOutput;

const COMMENT_WRAP = 60;

/** Generates JavaScript from a workspace. Mirrors Blockly's JavaScript generator closely enough to produce the same text. */
export class CodeGenerator {
  forBlock: Record<string, GenFn<this>> = {};
  INDENT = "  ";
  readonly FUNCTION_NAME_PLACEHOLDER_ = "{leCUI8hutHZI4480Dc}";
  private readonly placeholderRe = new RegExp(this.FUNCTION_NAME_PLACEHOLDER_.replace(/[{}]/g, "\\$&"), "g");
  definitions_: Record<string, string> = Object.create(null);
  protected functionNames_: Record<string, string> = Object.create(null);
  nameDB_: Names | null = null;
  protected RESERVED_WORDS_ = "";
  protected workspace: Workspace | null = null;

  constructor(readonly name_ = "JavaScript") {
    this.addReservedWords(`${JS_RESERVED},${Object.getOwnPropertyNames(globalThis).join(",")}`);
  }

  addReservedWords(words: string) {
    this.RESERVED_WORDS_ += `${words},`;
  }

  /** Starts on a workspace, whose variables can't have the names in `taken`. */
  init(ws: Workspace, taken: string[] = []) {
    this.workspace = ws;
    this.definitions_ = Object.create(null);
    this.functionNames_ = Object.create(null);
    if (this.nameDB_) this.nameDB_.reset();
    else this.nameDB_ = new Names(this.RESERVED_WORDS_);
    for (const name of taken) this.nameDB_.getDistinctName(name);
    for (const v of ws.usedVariables()) this.nameDB_.getName(v, "VARIABLE");
  }

  finish(code: string) {
    const defs = Object.values(this.definitions_);
    this.definitions_ = Object.create(null);
    this.functionNames_ = Object.create(null);
    this.nameDB_?.reset();
    return `${defs.join("\n\n")}\n\n\n${code}`;
  }

  getVariableName(name: string) {
    return this.nameDB_!.getName(name, "VARIABLE");
  }

  blockToCode(block: Block | null, thisOnly = false): string | [string, number] {
    if (!block) return "";
    if (!block.isEnabled()) return thisOnly ? "" : this.blockToCode(block.getNextBlock());
    const fn = this.forBlock[block.type];
    if (typeof fn !== "function") throw new Error(`${this.name_} generator does not know how to generate code for block type "${block.type}".`);
    const out = fn.call(block, block, this);
    if (Array.isArray(out)) {
      if (!block.outputConnection) throw new TypeError(`Expecting string from statement block: ${block.type}`);
      return [this.scrub_(block, out[0], thisOnly), out[1]];
    }
    if (typeof out === "string") return this.scrub_(block, out, thisOnly);
    if (out === null) return "";
    throw new SyntaxError(`Invalid code generated: ${out}`);
  }

  valueToCode(block: Block, name: string, outerOrder: number): string {
    const target = block.getInputTargetBlock(name);
    if (!target && !block.getInput(name)) throw new ReferenceError(`Input "${name}" doesn't exist on "${block.type}"`);
    if (!target) return "";
    const tuple = this.blockToCode(target);
    if (tuple === "") return "";
    if (!Array.isArray(tuple)) throw new TypeError(`Expecting tuple from value block: ${target.type}`);
    let [code, innerOrder] = tuple;
    if (!code) return "";
    const outer = Math.floor(outerOrder);
    const inner = Math.floor(innerOrder);
    let paren = false;
    if (outer <= inner && (outer !== inner || (outer !== 0 && outer !== 99))) {
      paren = true;
      for (const [o, i] of ORDER_OVERRIDES) {
        if (o === outerOrder && i === innerOrder) {
          paren = false;
          break;
        }
      }
    }
    if (paren) code = `(${code})`;
    return code;
  }

  statementToCode(block: Block, name: string): string {
    const target = block.getInputTargetBlock(name);
    if (!target && !block.getInput(name)) throw new ReferenceError(`Input "${name}" doesn't exist on "${block.type}"`);
    const code = this.blockToCode(target);
    if (typeof code !== "string") throw new TypeError(`Expecting code from statement block: ${target?.type}`);
    return code ? this.prefixLines(code, this.INDENT) : code;
  }

  prefixLines(text: string, prefix: string) {
    return prefix + text.replace(/(?!\n$)\n/g, `\n${prefix}`);
  }

  allNestedComments(block: Block) {
    const out: string[] = [];
    for (const d of block.getDescendants(true)) {
      const c = d.getCommentText();
      if (c) out.push(c);
    }
    if (out.length) out.push("");
    return out.join("\n");
  }

  scrub_(block: Block, code: string, thisOnly = false): string {
    let comments = "";
    if (!block.outputConnection || !block.parent) {
      const c = block.getCommentText();
      if (c) comments += this.prefixLines(`${wrap(c, COMMENT_WRAP - 3)}\n`, "// ");
      for (const p of block.inputParts()) {
        if (p.kind !== "value") continue;
        const child = block.slots.get(p.name)?.block ?? block.slots.get(p.name)?.shadow;
        if (!child) continue;
        const nested = this.allNestedComments(child);
        if (nested) comments += this.prefixLines(nested, "// ");
      }
    }
    const next = thisOnly ? "" : this.blockToCode(block.getNextBlock());
    return comments + code + next;
  }

  provideFunction_(name: string, code: string | string[]) {
    if (!this.definitions_[name]) {
      const fnName = this.nameDB_!.getDistinctName(name, "PROCEDURE");
      this.functionNames_[name] = fnName;
      let text = (Array.isArray(code) ? code.join("\n") : code).trim().replace(this.placeholderRe, fnName);
      let prev: string | undefined;
      while (prev !== text) {
        prev = text;
        text = text.replace(/^(( {2})*) {2}/gm, "$1\0");
      }
      text = text.replace(/\0/g, this.INDENT);
      this.definitions_[name] = text;
    }
    return this.functionNames_[name];
  }
}

// ---------- comment wrapping (Blockly's algorithm, so comments wrap the same way) ----------

export function wrap(text: string, limit: number) {
  return text
    .split("\n")
    .map((l) => wrapLine(l, limit))
    .join("\n");
}

function wrapLine(text: string, limitIn: number) {
  if (text.length <= limitIn) return text;
  let limit = limitIn;
  const words = text.trim().split(/\s+/);
  for (const w of words) if (w.length > limit) limit = w.length;
  let lastScore: number;
  let score = -Infinity;
  let lastText: string;
  let lineCount = 1;
  let current = text;
  do {
    lastScore = score;
    lastText = current;
    let breaks: boolean[] = [];
    const steps = words.length / lineCount;
    let inserted = 1;
    for (let i = 0; i < words.length - 1; i++) {
      if (inserted < (i + 1.5) / steps) {
        inserted++;
        breaks[i] = true;
      } else breaks[i] = false;
    }
    breaks = wrapMutate(words, breaks, limit);
    score = wrapScore(words, breaks, limit);
    current = wrapToText(words, breaks);
    lineCount++;
  } while (score > lastScore);
  return lastText;
}

function wrapScore(words: string[], breaks: boolean[], limit: number) {
  const lengths = [0];
  const punct: string[] = [];
  for (let i = 0; i < words.length; i++) {
    lengths[lengths.length - 1] += words[i].length;
    if (breaks[i] === true) {
      lengths.push(0);
      punct.push(words[i].charAt(words[i].length - 1));
    } else if (breaks[i] === false) lengths[lengths.length - 1]++;
  }
  const max = Math.max(...lengths);
  let score = 0;
  for (let i = 0; i < lengths.length; i++) {
    score -= Math.pow(Math.abs(limit - lengths[i]), 1.5) * 2;
    score -= Math.pow(max - lengths[i], 1.5);
    if (".?!".includes(punct[i])) score += limit / 3;
    else if (",;)]}".includes(punct[i])) score += limit / 4;
  }
  if (lengths.length > 1 && lengths[lengths.length - 1] <= lengths[lengths.length - 2]) score += 0.5;
  return score;
}

function wrapMutate(words: string[], breaks: boolean[], limit: number): boolean[] {
  let best = wrapScore(words, breaks, limit);
  let bestBreaks: boolean[] | undefined;
  for (let i = 0; i < breaks.length - 1; i++) {
    if (breaks[i] === breaks[i + 1]) continue;
    const mutated = [...breaks];
    mutated[i] = !mutated[i];
    mutated[i + 1] = !mutated[i + 1];
    const s = wrapScore(words, mutated, limit);
    if (s > best) {
      best = s;
      bestBreaks = mutated;
    }
  }
  return bestBreaks ? wrapMutate(words, bestBreaks, limit) : breaks;
}

function wrapToText(words: string[], breaks: boolean[]) {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    out.push(words[i]);
    if (breaks[i] !== undefined) out.push(breaks[i] ? "\n" : " ");
  }
  return out.join("");
}
