/** A JSON file in a sketch's folder, laid out for people to read. */
export function jsonFile(value: unknown) {
  return JSON.stringify(value, null, 2) + "\n";
}
