/** Whether two JSON values, such as knob values, are the same inside. */
export function sameValue(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
