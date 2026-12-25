import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/ui/kit";

export const metadata: Metadata = { title: "Nothing here" };

export default function NotFound() {
  return (
    <div className="max-w-[40rem] pt-10">
      <h1 className="text-display font-bold">There is nothing here</h1>
      <p className="mt-2 text-lead text-ink-2">
        The link is wrong, or the run was deleted.
      </p>
      <Link
        href="/"
        className={buttonClass({ look: "main", className: "mt-6" })}
      >
        Go to your desk
      </Link>
    </div>
  );
}
