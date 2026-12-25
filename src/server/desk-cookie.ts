/** Shared with the proxy, so nothing in this file may need a database. */
export const DESK_COOKIE = "desk";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function isDeskId(value: string | undefined): value is string {
  return value !== undefined && UUID.test(value);
}
