const TEXT_AND_COMMENTS = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/.*/g;

/** True when a sketch's code switches p5 to degrees. Otherwise p5 works in radians. */
export const setsDegrees = (code: string) => /\bangleMode\(\s*DEGREES\s*\)/.test(code.replace(TEXT_AND_COMMENTS, ""));

/** p5 functions that angle blocks call in a sketch that works in radians, so its variables can't have these names. */
export const ANGLE_FUNCTIONS = ["radians", "degrees"];
