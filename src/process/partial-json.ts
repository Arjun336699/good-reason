/**
 * Reads the finished objects in the lists of an answer that is still arriving, so findings
 * can appear on screen one by one instead of all at the end.
 */
export function completeItems(json: string): unknown[] {
  const items: unknown[] = [];
  let depth = 0;
  let from = 0;
  let inString = false;
  for (let i = 0; i < json.length; i++) {
    const char = json[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === "{") {
      depth++;
      // The answer itself is the first level.
      if (depth === 2) from = i;
    } else if (char === "}") {
      if (depth === 2) {
        try {
          items.push(JSON.parse(json.slice(from, i + 1)));
        } catch {
          return items;
        }
      }
      depth--;
    }
  }
  return items;
}
