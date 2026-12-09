import * as Blockly from "blockly/core";

const HEX = /^#[0-9a-f]{6}$/i;

function normalizeHex(v: unknown): string | null {
  let s = String(v ?? "").trim().toLowerCase();
  if (!s.startsWith("#")) s = `#${s}`;
  if (/^#[0-9a-f]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return HEX.test(s) ? s : null;
}

/** A color swatch. Clicking it opens the system color picker. */
export class FieldSwatch extends Blockly.FieldTextInput {
  static fromJson(options: Blockly.FieldTextInputFromJsonConfig & { colour?: string }) {
    return new FieldSwatch(options.colour ?? options.text ?? "#1a1917");
  }

  protected override doClassValidation_(v?: unknown): string | null {
    return normalizeHex(v);
  }

  protected override getText_() {
    return "    ";
  }

  override getTooltip() {
    return this.getValue() || "";
  }

  protected override render_() {
    super.render_();
    this.paint();
  }

  override applyColour() {
    super.applyColour();
    this.paint();
  }

  private paint() {
    const value = this.getValue() || "#000000";
    if (this.borderRect_) {
      this.borderRect_.style.setProperty("fill", value, "important");
      this.borderRect_.style.setProperty("fill-opacity", "1", "important");
    }
  }

  protected override showEditor_() {
    const input = document.createElement("input");
    input.type = "color";
    input.value = this.getValue() || "#000000";
    const box = this.getSvgRoot()?.getBoundingClientRect();
    Object.assign(input.style, {
      position: "fixed",
      left: `${Math.round(box?.left ?? 0)}px`,
      top: `${Math.round(box?.bottom ?? 0)}px`,
      width: "1px",
      height: "1px",
      opacity: "0",
      border: "0",
      padding: "0",
    });
    document.body.appendChild(input);
    const cleanup = () => setTimeout(() => input.remove(), 0);
    input.addEventListener("input", () => this.setValue(input.value));
    input.addEventListener("change", () => {
      this.setValue(input.value);
      cleanup();
    });
    input.addEventListener("blur", cleanup);
    try {
      input.showPicker();
    } catch {
      input.click();
    }
  }
}

let registered = false;
export function registerFields() {
  if (registered) return;
  registered = true;
  Blockly.fieldRegistry.register("field_swatch", FieldSwatch);
}
