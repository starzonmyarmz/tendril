/** A knob as the app gets it. `computed`: worked out from the canvas or other knobs, because the sketch gives it functions. */
export type KnobSpec = { computed?: boolean } & (
  | { type: "range" | "int"; min: number; max: number; step: number; value: number; label: string; help?: string }
  | { type: "bool"; value: boolean; label: string; help?: string }
  | { type: "color"; value: string; label: string; help?: string }
  | { type: "palette"; value: string[]; label: string; help?: string }
  | { type: "choice"; options: string[]; value: string; label: string; help?: string }
);

export type KnobSchema = Record<string, KnobSpec>;
export type KnobValue = number | boolean | string | string[];
export type KnobValues = Record<string, KnobValue>;

export type KnobAnimation =
  | { kind: "oscillate"; from: number; to: number; period?: number }
  | { kind: "ease"; from: number; to: number; period?: number; easing?: string; pingpong?: boolean }
  | {
      kind: "keyframes";
      keys: { t: number; value: number; easing?: string }[];
      period?: number;
      easing?: string;
      loop?: boolean;
    };
