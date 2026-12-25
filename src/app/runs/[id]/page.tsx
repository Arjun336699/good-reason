import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadRunForScreen } from "@/server/run-for-screen";
import { loadRun } from "@/store/runs";
import { RunScreen } from "@/ui/run/run-screen";

type Props = PageProps<"/runs/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const run = await loadRun((await params).id);
  return { title: run?.prospect.name ?? "Not found" };
}

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      {params.then(({ id }) => (
        <Run id={id} />
      ))}
    </Suspense>
  );
}

async function Run({ id }: { id: string }) {
  const found = await loadRunForScreen(id, 0);
  if (!found) notFound();
  return <RunScreen id={id} initial={found.screen} />;
}

function Loading() {
  return <p className="pt-10 text-ink-2">Opening…</p>;
}
