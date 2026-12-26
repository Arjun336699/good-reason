import { refuse } from "@/server/answers";
import { deskId } from "@/server/desk";
import { toRecording } from "@/store/recordings";
import { loadRun } from "@/store/runs";

/** One of your own runs as a file, with everything it found. */
export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/runs/[id]/recording">,
) {
  const [{ id }, desk] = await Promise.all([params, deskId()]);
  const run = await loadRun(id);
  if (run?.workspaceId !== desk) {
    return refuse(404, "This run doesn't exist, or was deleted.");
  }
  return Response.json(await toRecording(run));
}
