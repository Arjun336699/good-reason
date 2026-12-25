import "server-only";
import { cookies } from "next/headers";
import { openWorkspace } from "@/store/workspace";
import { DESK_COOKIE, isDeskId } from "./desk-cookie";

/** Desks this server has already set up, so that it asks the database only once. */
const opened = new Set<string>();

/** The desk of whoever is asking. The proxy makes sure that there always is one. */
export async function deskId(): Promise<string> {
  const id = (await cookies()).get(DESK_COOKIE)?.value;
  if (!isDeskId(id)) throw new Error("This request has no desk");
  if (!opened.has(id)) {
    await openWorkspace(id);
    opened.add(id);
  }
  return id;
}
