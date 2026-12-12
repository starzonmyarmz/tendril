export function parseData(raw: string | undefined): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function jsonForScript(value: unknown) {
  return JSON.stringify(value ?? null).replace(/</g, "\\u003c");
}

export function scriptText(code: string) {
  return code.replace(/<\/(script)/gi, "<\\/$1");
}
