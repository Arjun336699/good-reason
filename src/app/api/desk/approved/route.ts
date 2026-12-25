import { approvedCsv } from "@/process/approved-csv";
import { deskId } from "@/server/desk";
import { approvedRuns } from "@/store/runs";

/** Every approved draft of this desk, as one file. */
export async function GET() {
  const runs = await approvedRuns(await deskId());
  return new Response(approvedCsv(runs), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="approved-drafts.csv"',
    },
  });
}
