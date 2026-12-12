const SEEDED_CALL = /(?<![.$\w])(seed|rand|randInt|pick|chance|loopNoise|random|randomGaussian|noise|shuffle)\s*\(/;
export const COMMENTS_AND_STRINGS = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g;

export function usesRandomness(sketchJs: string | undefined): boolean {
  if (!sketchJs) return false;
  return SEEDED_CALL.test(sketchJs.replace(COMMENTS_AND_STRINGS, '""'));
}
