import * as Blockly from "blockly/core";
import { iconPaths } from "../ui/iconPaths";

/** Category keys. Each maps to a `--cat-*` token (or a neutral ink) and a Blockly block style. */
export type CategoryKey = "canvas" | "shapes" | "repeat" | "random" | "color" | "transform" | "data" | "time" | "knobs" | "math" | "code";

const TOKEN_FOR: Record<CategoryKey, string> = {
  canvas: "--ink-2",
  shapes: "--cat-shapes",
  repeat: "--cat-repeat",
  random: "--cat-random",
  color: "--cat-color",
  transform: "--cat-transform",
  data: "--cat-data",
  time: "--cat-time",
  knobs: "--cat-params",
  math: "--ink-3",
  code: "--ink-2",
};

export const styleFor = (key: CategoryKey) => `tendril_${key}`;

const BUILTIN_STYLES: Record<string, CategoryKey> = {
  logic_blocks: "math",
  math_blocks: "math",
  loop_blocks: "repeat",
  list_blocks: "math",
  text_blocks: "math",
  colour_blocks: "color",
  variable_blocks: "math",
  variable_dynamic_blocks: "math",
  procedure_blocks: "math",
};

function parseColor(raw: string): [number, number, number] {
  const s = raw.trim();
  if (s.startsWith("#")) {
    const h = s.length === 4 ? s.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3") : s;
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  const m = s.match(/[\d.]+/g);
  return m ? [Number(m[0]), Number(m[1]), Number(m[2])] : [128, 128, 128];
}

function toHex([r, g, b]: [number, number, number]) {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function mix(a: string, b: string, t: number) {
  const ca = parseColor(a);
  const cb = parseColor(b);
  return toHex([0, 1, 2].map((i) => ca[i] + (cb[i] - ca[i]) * t) as [number, number, number]);
}

function token(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888888";
}

export function isDark() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** The resolved tint color for a category, for use outside Blockly (info card dots, previews). */
export function categoryColor(key: CategoryKey) {
  return token(TOKEN_FOR[key]);
}

/** Builds a flat, mostly neutral theme from the app's tokens: a soft tint fill and a tinted outline. */
export function buildTheme() {
  const dark = isDark();
  const base = token("--paper-raised");
  const paper = token("--paper");
  const blockStyles: Record<string, Partial<Blockly.Theme.BlockStyle>> = {};
  const keys = Object.keys(TOKEN_FOR) as CategoryKey[];
  for (const key of keys) {
    const tint = token(TOKEN_FOR[key]);
    blockStyles[styleFor(key)] = {
      colourPrimary: mix(base, tint, dark ? 0.2 : 0.13),
      colourSecondary: mix(base, tint, dark ? 0.1 : 0.06),
      colourTertiary: mix(base, tint, dark ? 0.6 : 0.55),
    };
  }
  for (const [name, key] of Object.entries(BUILTIN_STYLES)) blockStyles[name] = blockStyles[styleFor(key)];
  blockStyles.hat_blocks = blockStyles[styleFor("canvas")];

  return Blockly.Theme.defineTheme(dark ? "tendril-dark" : "tendril-light", {
    name: dark ? "tendril-dark" : "tendril-light",
    base: Blockly.Themes.Classic,
    blockStyles: blockStyles as Record<string, Blockly.Theme.BlockStyle>,
    categoryStyles: {},
    componentStyles: {
      workspaceBackgroundColour: paper,
      toolboxBackgroundColour: paper,
      toolboxForegroundColour: token("--ink-2"),
      flyoutBackgroundColour: base,
      flyoutForegroundColour: token("--ink-2"),
      flyoutOpacity: 1,
      scrollbarColour: token("--ink-4"),
      scrollbarOpacity: 0.5,
      insertionMarkerColour: token("--ink"),
      insertionMarkerOpacity: 0.2,
      cursorColour: token("--ink"),
    },
    fontStyle: { family: '"Instrument Sans", system-ui, sans-serif', weight: "500", size: 11.5 },
  });
}

const INPUT_RADIUS = 6;
const INPUT_HEIGHT = 28;
const BLOCK_PADDING = 8;
const BLOCK_INSET = 12;
const VALUE_PADDING = 4;
const VALUE_INSET = 6;
const INPUT_TEXT_INSET = 10;
const NOTCH_DEPTH = 6;

class TendrilConstants extends Blockly.zelos.ConstantProvider {
  constructor() {
    super();
    this.CORNER_RADIUS = INPUT_RADIUS;
    this.NOTCH_HEIGHT = NOTCH_DEPTH;
    this.STATEMENT_BOTTOM_SPACER = -NOTCH_DEPTH;
    this.MEDIUM_PADDING = BLOCK_PADDING;
    this.TOP_ROW_MIN_HEIGHT = BLOCK_PADDING;
    this.TOP_ROW_PRECEDES_STATEMENT_MIN_HEIGHT = BLOCK_PADDING;
    this.BOTTOM_ROW_MIN_HEIGHT = BLOCK_PADDING;
    this.BOTTOM_ROW_AFTER_STATEMENT_MIN_HEIGHT = BLOCK_PADDING;
    this.STATEMENT_INPUT_PADDING_LEFT = BLOCK_PADDING * 2;
    this.DUMMY_INPUT_MIN_HEIGHT = INPUT_HEIGHT;
    this.DUMMY_INPUT_SHADOW_MIN_HEIGHT = INPUT_HEIGHT;
    this.EMPTY_INLINE_INPUT_HEIGHT = INPUT_HEIGHT;
    this.FIELD_COLOUR_DEFAULT_HEIGHT = INPUT_HEIGHT;
    this.FIELD_BORDER_RECT_X_PADDING = INPUT_TEXT_INSET;
    this.FIELD_TEXTINPUT_BOX_SHADOW = false;
    this.FIELD_DROPDOWN_NO_BORDER_RECT_SHADOW = false;
    this.FIELD_BORDER_RECT_RADIUS = INPUT_RADIUS;
    this.FULL_BLOCK_FIELDS = false;
    this.REPLACEMENT_GLOW_SIZE = 1;
    this.FIELD_TEXT_FONTWEIGHT = "500";
  }

  override setFontConstants_(theme: Blockly.Theme) {
    super.setFontConstants_(theme);
    this.FIELD_BORDER_RECT_HEIGHT = INPUT_HEIGHT;
    this.FIELD_DROPDOWN_BORDER_RECT_HEIGHT = INPUT_HEIGHT;
  }

  override setDynamicProperties_(theme: Blockly.Theme) {
    super.setDynamicProperties_(theme);
    this.SELECTED_GLOW_COLOUR = token("--ink");
    this.REPLACEMENT_GLOW_COLOUR = token("--ink");
    const arrow = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="5 5 10 10"><path d="${iconPaths.chevronDown}" fill="none" stroke="${token("--ink-3")}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    this.FIELD_DROPDOWN_SVG_ARROW_DATAURI = `data:image/svg+xml,${encodeURIComponent(arrow)}`;
  }

  override shapeFor(connection: Blockly.RenderedConnection) {
    const shape = super.shapeFor(connection);
    return shape === this.ROUNDED && this.SQUARED ? this.SQUARED : shape;
  }
}

class TendrilTopRow extends Blockly.zelos.TopRow {
  override hasLeftSquareCorner(block: Blockly.BlockSvg) {
    return super.hasLeftSquareCorner(block) || block.getPreviousBlock()?.getNextBlock() === block;
  }
}

class TendrilBottomRow extends Blockly.zelos.BottomRow {
  override hasLeftSquareCorner(block: Blockly.BlockSvg) {
    return super.hasLeftSquareCorner(block) || !!block.getNextBlock();
  }
}

class TendrilRenderInfo extends Blockly.zelos.RenderInfo {
  constructor(renderer: Blockly.zelos.Renderer, block: Blockly.BlockSvg) {
    super(renderer, block);
    this.topRow = new TendrilTopRow(this.constants_);
    this.bottomRow = new TendrilBottomRow(this.constants_);
  }

  override getInRowSpacing_(prev: Blockly.blockRendering.Measurable | null, next: Blockly.blockRendering.Measurable | null) {
    const { Types } = Blockly.blockRendering;
    if (prev && next && Types.isLeftSquareCorner(prev) && (Types.isPreviousConnection(next) || Types.isNextConnection(next))) {
      return next.notchOffset;
    }
    const isContent = (e: Blockly.blockRendering.Measurable | null) => !!e && (Types.isField(e) || Types.isInlineInput(e));
    if (!this.outputConnection && !prev && isContent(next)) {
      return this.topRow.hasPreviousConnection ? this.constants_.NOTCH_OFFSET_LEFT + this.constants_.NOTCH_WIDTH : BLOCK_INSET;
    }
    if (!this.outputConnection && isContent(prev) && !next) return BLOCK_INSET;
    return super.getInRowSpacing_(prev, next);
  }

  override getSpacerRowHeight_(prev: Blockly.blockRendering.Row, next: Blockly.blockRendering.Row) {
    const { Types } = Blockly.blockRendering;
    const nearStatement = (row: Blockly.blockRendering.Row) => Types.isInputRow(row) && row.hasStatement;
    if (nearStatement(prev) || nearStatement(next)) return BLOCK_PADDING;
    if (!this.outputConnection && Types.isBottomRow(next)) return this.constants_.NO_PADDING;
    return super.getSpacerRowHeight_(prev, next);
  }

  protected override populateTopRow_() {
    super.populateTopRow_();
    if (this.outputConnection) this.topRow.minHeight = this.valuePadding();
  }

  protected override populateBottomRow_() {
    super.populateBottomRow_();
    if (this.outputConnection) this.bottomRow.minHeight = this.valuePadding();
  }

  private valuePadding() {
    return isLoneInput(this.block_) ? 0 : VALUE_PADDING;
  }

  protected override adjustXPosition_() {}

  protected override finalizeVerticalAlignment_() {}

  protected override finalizeHorizontalAlignment_() {
    if (this.outputConnection?.shape !== this.constants_.SQUARED) return super.finalizeHorizontalAlignment_();
    if (!this.rightSide || this.hasStatementInput || this.bottomRow.hasNextConnection) return;
    const trim = this.outputConnection.width - (isLoneInput(this.block_) ? 0 : VALUE_INSET);
    const { InRowSpacer, Types } = Blockly.blockRendering;
    for (const row of this.rows) {
      if (Types.isInputRow(row)) {
        row.elements.unshift(new InRowSpacer(this.constants_, -trim));
        row.elements.push(new InRowSpacer(this.constants_, -trim));
      }
      if (Types.isTopOrBottomRow(row)) row.elements[1].width -= trim * 2;
      row.width -= trim * 2;
      row.widthWithConnectedBlocks -= trim * 2;
    }
    this.width -= trim * 2;
    this.widthWithChildren -= trim * 2;
    this.rightSide.xPos -= trim * 2;
  }
}

/** A value block that is nothing but one editable field: drawn as that input, not a block around it. */
function isLoneInput(block: Blockly.BlockSvg) {
  if (!block.outputConnection) return false;
  const fields = block.inputList.flatMap((input) => (input.connection ? [null, null] : input.fieldRow));
  return fields.length === 1 && !!fields[0]?.EDITABLE;
}

class TendrilRenderer extends Blockly.zelos.Renderer {
  protected override makeConstants_() {
    return new TendrilConstants();
  }

  override render(block: Blockly.BlockSvg) {
    super.render(block);
    if (isLoneInput(block)) block.addClass("tendril-lone-input");
    else block.removeClass("tendril-lone-input");
  }

  protected override makeRenderInfo_(block: Blockly.BlockSvg) {
    return new TendrilRenderInfo(this, block);
  }
}

const COMMENT_SIZE = { width: 260, height: 120 };
const COMMENT_GAP = 12;
const ICON_GRID = 20;
const SCROLLBAR_THICKNESS = 8;

class TendrilCommentIcon extends Blockly.icons.CommentIcon {
  constructor(block: Blockly.Block) {
    super(block);
    this.setBubbleSize(new Blockly.utils.Size(COMMENT_SIZE.width, COMMENT_SIZE.height));
  }

  override loadState(state: Blockly.icons.CommentState) {
    super.loadState({ ...COMMENT_SIZE, ...state });
  }

  override async setBubbleVisible(visible: boolean) {
    await super.setBubbleVisible(visible);
    this.pinBubble();
  }

  override onLocationChange(blockOrigin: Blockly.utils.Coordinate) {
    super.onLocationChange(blockOrigin);
    this.pinBubble();
  }

  private pinBubble() {
    if (!this.bubbleIsVisible()) return;
    const block = this.sourceBlock as Blockly.BlockSvg;
    let row = block;
    while (row.outputConnection && row.getParent()) row = row.getParent()!;
    const left = row.getRelativeToSurfaceXY().x + row.width + COMMENT_GAP;
    this.setBubbleLocation(new Blockly.utils.Coordinate(left, block.getRelativeToSurfaceXY().y));
  }

  override initView(pointerdownListener: (e: PointerEvent) => void) {
    if (this.svgRoot) return;
    super.initView(pointerdownListener);
    const root = this.svgRoot as SVGGElement | null;
    if (!root) return;
    root.replaceChildren();
    const { Svg } = Blockly.utils;
    const draw = Blockly.utils.dom.createSvgElement;
    const { width } = this.getSize();
    draw(Svg.RECT, { class: "tendril-icon-hit", width, height: width }, root);
    draw(Svg.PATH, { class: "tendril-icon-line", d: iconPaths.note, transform: `scale(${width / ICON_GRID})` }, root);
  }
}

let registered = false;
export function registerAppearance() {
  if (registered) return;
  registered = true;
  Blockly.Scrollbar.scrollbarThickness = SCROLLBAR_THICKNESS;
  const FieldInput = Object.getPrototypeOf(Blockly.FieldTextInput) as typeof Blockly.FieldTextInput & { BORDERRADIUS: number };
  FieldInput.BORDERRADIUS = INPUT_RADIUS;
  const field = FieldInput.prototype as unknown as { widgetCreate_(): HTMLInputElement; getTextElement(): SVGTextElement };
  const createEditor = field.widgetCreate_;
  field.widgetCreate_ = function () {
    const input = createEditor.call(this);
    input.style.fontFamily = getComputedStyle(this.getTextElement()).fontFamily;
    return input;
  };
  Blockly.blockRendering.register("tendril", TendrilRenderer);
  Blockly.icons.registry.unregister(Blockly.icons.IconType.COMMENT.toString());
  Blockly.icons.registry.register(Blockly.icons.IconType.COMMENT, TendrilCommentIcon);
}

export function gridColour() {
  return token("--ink-4");
}
