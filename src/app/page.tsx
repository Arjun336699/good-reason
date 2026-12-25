import { Suspense } from "react";
import { hasKey } from "@/process/claude";
import { deskId } from "@/server/desk";
import { listRuns } from "@/store/runs";
import { Desk } from "@/ui/desk/desk";

export default function Page() {
  return (
    <Suspense fallback={<p className="pt-10 text-ink-2">Opening your desk…</p>}>
      <YourDesk />
    </Suspense>
  );
}

async function YourDesk() {
  const runs = await listRuns(await deskId());
  return <Desk initial={runs} canStart={hasKey()} />;
}
