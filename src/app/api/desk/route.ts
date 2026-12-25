import { deskId } from "@/server/desk";
import { workInBackground } from "@/server/work";
import { deskNeedsWorker, listRuns } from "@/store/runs";

export const maxDuration = 300;

/** The desk's runs, newest first. The desk asks this while something is going on. */
export async function GET(request: Request) {
  const desk = await deskId();
  const runs = await listRuns(desk);
  if (await deskNeedsWorker(desk)) workInBackground(desk, request);
  return Response.json({ runs });
}
