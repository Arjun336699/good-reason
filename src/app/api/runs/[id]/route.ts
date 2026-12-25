import type { NextRequest } from "next/server";
import { z } from "zod";
import { act, NotNow } from "@/process/actions";
import { isGoing } from "@/process/types";
import { readBody, refuse } from "@/server/answers";
import { deskId } from "@/server/desk";
import { loadRunForScreen } from "@/server/run-for-screen";
import { workInBackground } from "@/server/work";
import { deleteRun, deskNeedsWorker, loadRun } from "@/store/runs";

export const maxDuration = 300;

type Context = RouteContext<"/api/runs/[id]">;

/** What happened since the last look. The run page asks this about once a second. */
export async function GET(request: NextRequest, { params }: Context) {
  const { id } = await params;
  const after = Number(request.nextUrl.searchParams.get("after")) || 0;
  const found = await loadRunForScreen(id, after);
  if (!found) return refuse(404, "This run doesn't exist, or was deleted.");
  const { run, screen } = found;
  if (isGoing(run.status) && (await deskNeedsWorker(run.workspaceId))) {
    workInBackground(run.workspaceId, request);
  }
  return Response.json(screen);
}

const text = z.string().max(6000, "That text is too long.");

const Action = z.discriminatedUnion("do", [
  z.object({ do: z.literal("answer"), option: z.string().nullable(), text }),
  z.object({ do: z.literal("carry_on") }),
  z.object({ do: z.literal("use_reason"), findingId: z.string() }),
  z.object({ do: z.literal("ask_for_change"), text }),
  z.object({ do: z.literal("add_note"), text }),
  z.object({
    do: z.literal("edit"),
    subject: z.string().max(200, "That subject is too long."),
    body: text,
  }),
  z.object({ do: z.literal("approve") }),
  z.object({ do: z.literal("skip"), reason: text }),
  z.object({ do: z.literal("stop") }),
  z.object({ do: z.literal("try_again") }),
  z.object({ do: z.literal("look_again") }),
]);

/** Everything a person can do to a run. */
export async function POST(request: NextRequest, { params }: Context) {
  const { id } = await params;
  const desk = await deskId();
  const input = await readBody(request, Action);
  if (!input.ok) return input.refusal;

  const run = await loadRun(id);
  if (!run) return refuse(404, "This run doesn't exist, or was deleted.");
  if (run.workspaceId !== desk) {
    return refuse(
      403,
      "This run is on someone else's desk. You can only look.",
    );
  }
  try {
    await act(run, input.body);
  } catch (error) {
    if (error instanceof NotNow) return refuse(409, error.message);
    throw error;
  }
  workInBackground(desk, request);
  return new Response(null, { status: 204 });
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  const { id } = await params;
  await deleteRun(id, await deskId());
  return new Response(null, { status: 204 });
}
