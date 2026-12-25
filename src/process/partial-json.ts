/**
 * Reads the finished objects of a top-level list out of JSON that is still arriving, so
 * findings can appear on screen one by one instead of all at the end.
 */
export function completeItems(json: string, key: string): unknown[] {
  const label = json.indexOf(`"${key}"`);
  if (label === -1) return [];
  const start = json.indexOf("[", label);
  if (start === -1) return [];

  const items: unknown[] = [];
  let depth = 0;
  let from = -1;
  let inString = false;
  for (let i = start + 1; i < json.length; i++) {
    const char = json[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "{") {
      if (depth === 0) from = i;
      depth++;
    } else if (char === "}") {
      depth--;
      if (depth > 0) continue;
      try {
        items.push(JSON.parse(json.slice(from, i + 1)));
      } catch {
        return items;
      }
    } else if (char === "]" && depth === 0) break;
  }
  return items;
}
