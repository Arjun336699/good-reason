import { Suspense } from "react";
import { hasKey } from "@/process/gemini";
import { deskId } from "@/server/desk";
import { listRuns } from "@/store/runs";
import { Desk } from "@/ui/desk/desk";

export default function Page({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="pt-10 text-ink-2">Opening your desk…</p>}>
      <YourDesk link={searchParams} />
    </Suspense>
  );
}

async function YourDesk({ link }: { link: PageProps<"/">["searchParams"] }) {
  const [runs, query] = await Promise.all([deskId().then(listRuns), link]);
  const text = (key: string) => String(query[key] ?? "").slice(0, 160);
  return (
    <Desk
      initial={runs}
      canStart={hasKey()}
      asked={{
        name: text("name"),
        company: text("company"),
        role: text("role"),
        note: "",
      }}
    />
  );
}
