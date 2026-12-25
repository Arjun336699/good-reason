"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PLACES = [
  { href: "/", name: "Desk" },
  { href: "/playbook", name: "Playbook" },
  { href: "/how-it-works", name: "How it works" },
] as const;

export function PlacesHere() {
  return <Places here={usePathname()} />;
}

export function Places({ here }: { here: string | null }) {
  return (
    <nav aria-label="Main" className="ml-auto flex gap-1">
      {PLACES.map(({ href, name }) => (
        <Link
          key={href}
          href={href}
          aria-current={here === href ? "page" : undefined}
          className="rounded-control px-2 py-1.5 text-ink-2 hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink max-sm:text-small sm:px-3"
        >
          {name}
        </Link>
      ))}
    </nav>
  );
}
