import { randomBytes } from "node:crypto";

/** Short, unguessable and safe in a link. */
export function newId(): string {
  return randomBytes(12).toString("base64url").replace(/[-_]/g, "x");
}
