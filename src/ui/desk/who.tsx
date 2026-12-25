import Link from "next/link";
import type { RunSummary } from "@/process/types";
import { ago } from "../format";

/** The person a row is about. The link covers the whole row, so any click opens the run. */
export function Who({ run }: { run: RunSummary }) {
  const { name, role, company } = run.prospect;
  return (
    <p className="min-w-0 flex-1">
      <Link
        href={`/runs/${run.id}`}
        className="font-semibold after:absolute after:inset-0"
      >
        {name}
      </Link>
      <span className="text-ink-2">
        {(role || company) && ", "}
        {[role, company].filter(Boolean).join(", ")}
      </span>
    </p>
  );
}

export function Ago({ iso }: { iso: string }) {
  return (
    <time
      dateTime={iso}
      suppressHydrationWarning
      className="shrink-0 text-small text-ink-3"
    >
      {ago(iso)}
    </time>
  );
}
