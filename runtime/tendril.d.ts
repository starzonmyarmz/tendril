export type ParamSpec =
  | { type: "range" | "int"; min: number; max: number; step: number; value: number; label: string; help?: string }
  | { type: "bool"; value: boolean; label: string; help?: string }
  | { type: "color"; value: string; label: string; help?: string }
  | { type: "palette"; value: string[]; label: string; help?: string }
  | { type: "choice"; options: string[]; value: string; label: string; help?: string };

export type ParamSchema = Record<string, ParamSpec>;
export type ParamValue = number | boolean | string | string[];
export type ParamValues = Record<string, ParamValue>;

export type ParamAnimation =
  | { kind: "oscillate"; from: number; to: number; period?: number }
  | { kind: "ease"; from: number; to: number; period?: number; easing?: string; pingpong?: boolean }
  | {
      kind: "keyframes";
      keys: { t: number; value: number; easing?: string }[];
      period?: number;
      easing?: string;
      loop?: boolean;
    };
