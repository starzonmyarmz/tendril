import { COMMENTS_AND_STRINGS } from "./usesRandomness";

const P5_KEYS = /(?<![.$\w])(keyPressed|keyReleased|keyTyped|keyIsDown|keyIsPressed|keyCode)\b|\bonkey(down|up|press)\b/;
const KEY_EVENT = /^(["'])key(down|up|press)\1$/;

/** Whether a sketch listens for keys itself. */
export function usesKeyboard(sketchJs: string | undefined): boolean {
  if (!sketchJs) return false;
  let listens = false;
  const code = sketchJs.replace(COMMENTS_AND_STRINGS, (m) => {
    listens ||= KEY_EVENT.test(m);
    return '""';
  });
  return listens || P5_KEYS.test(code);
}
