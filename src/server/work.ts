import "server-only";
import { after } from "next/server";
import { workOnDesk } from "@/process/engine";

/**
 * Works on a desk's waiting runs once the answer to this request is out. When the time for
 * one request is up and prospects are still waiting, it asks itself to go on, so that a
 * long list gets done even if nobody keeps the page open.
 */
export function workInBackground(desk: string, request: Request): void {
  const next = new URL("/api/work", request.url);
  const cookie = request.headers.get("cookie") ?? "";
  after(async () => {
    const moreIsWaiting = await workOnDesk(desk);
    if (moreIsWaiting) {
      await fetch(next, { method: "POST", headers: { cookie } });
    }
  });
}
