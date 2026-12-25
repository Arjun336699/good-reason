"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button, buttonClass } from "@/ui/kit";

export default function ErrorPage({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="max-w-[40rem] pt-10">
      <h1 className="text-display font-bold">This page broke</h1>
      <p className="mt-2 text-lead text-ink-2">
        Your desk is safe, because every step is saved as it happens. Trying
        again usually helps.
      </p>
      <div className="mt-6 flex gap-2">
        <Button look="main" onClick={retry}>
          Try again
        </Button>
        <Link href="/" className={buttonClass()}>
          Go to your desk
        </Link>
      </div>
    </div>
  );
}
