import { z } from "zod";
import { hasKey } from "@/process/claude";
import { MOST_AT_ONCE, RUNS_A_DAY } from "@/process/limits";
import { readBody, refuse } from "@/server/answers";
import { deskId } from "@/server/desk";
import { workInBackground } from "@/server/work";
import { createRun, runsToday } from "@/store/runs";
import { budgetIsSpent } from "@/store/spend";

export const maxDuration = 300;

const field = (most: number) => z.string().trim().max(most).default("");

const NewRuns = z.object({
  prospects: z
    .array(
      z.object({
        name: z
          .string("Every prospect needs a name.")
          .trim()
          .min(1, "Every prospect needs a name.")
          .max(120, "One of the names is too long."),
        company: field(160),
        role: field(160),
        note: field(6000),
      }),
    )
    .min(1, "Add at least one prospect.")
    .max(MOST_AT_ONCE, `${MOST_AT_ONCE} prospects at once is the most.`),
});

export async function POST(request: Request) {
  const desk = await deskId();
  const input = await readBody(request, NewRuns);
  if (!input.ok) return input.refusal;
  const { prospects } = input.body;

  if (!hasKey()) {
    return refuse(503, "New runs need a Claude key, and none is set yet.");
  }
  if (await budgetIsSpent()) {
    return refuse(
      429,
      "Today's budget for research is used up. It starts again tomorrow.",
    );
  }
  if ((await runsToday(desk)) + prospects.length > RUNS_A_DAY) {
    return refuse(
      429,
      `${RUNS_A_DAY} prospects a day is the most for one desk.`,
    );
  }

  const ids: string[] = [];
  for (const prospect of prospects) ids.push(await createRun(desk, prospect));
  workInBackground(desk, request);
  return Response.json({ ids }, { status: 201 });
}
