import Link from "next/link";
import { Suspense } from "react";
import { Places, PlacesHere } from "./places";

export function TopBar() {
  return (
    <header className="mx-auto flex w-full max-w-[86rem] items-center gap-6 px-4 py-4 sm:px-6">
      <Link
        href="/"
        className="text-lead font-bold tracking-tight"
        aria-label="Good Reason, back to the desk"
      >
        Good <span className="marked">Reason</span>
      </Link>
      {/* The page around it is ready before anyone knows which address was asked for. */}
      <Suspense fallback={<Places here={null} />}>
        <PlacesHere />
      </Suspense>
    </header>
  );
}
