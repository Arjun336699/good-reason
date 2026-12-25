import { LoaderCircle } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

/** The few parts that every screen is made of. */

const LOOKS = {
  /** The one thing to do next. */
  main: "bg-you text-sheet hover:bg-you-dark font-semibold",
  /** Something you may also do. */
  other:
    "bg-sheet text-ink shadow-[inset_0_0_0_1px_var(--color-line)] hover:shadow-[inset_0_0_0_1px_var(--color-ink)]",
  /** Something small, inside a line of text or a row. */
  quiet: "text-you hover:text-you-dark hover:bg-you-soft",
  /** Something you will rarely want. */
  faint: "text-ink-3 hover:text-ink hover:bg-rule/60",
  /** Something you can't take back. */
  gone: "bg-stop text-sheet font-semibold",
} as const;

const SIZES = {
  small: "min-h-8 px-3 text-small",
  normal: "min-h-10 px-3 max-sm:text-small sm:px-4",
} as const;

type Looks = {
  look?: keyof typeof LOOKS;
  size?: keyof typeof SIZES;
  className?: string;
};

export function buttonClass({
  look = "other",
  size = "normal",
  className = "",
}: Looks = {}): string {
  return `inline-flex shrink-0 items-center justify-center gap-2 rounded-control whitespace-nowrap transition-[background-color,box-shadow,color] duration-150 disabled:opacity-45 disabled:pointer-events-none ${SIZES[size]} ${LOOKS[look]} ${className}`;
}

export function Button({
  look,
  size,
  className,
  busy = false,
  disabled,
  children,
  ...rest
}: ComponentProps<"button"> & Looks & { busy?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      className={buttonClass({ look, size, className })}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner({ className = "size-4" }: { className?: string }) {
  return (
    <LoaderCircle
      aria-hidden
      className={`animate-turn shrink-0 ${className}`}
    />
  );
}

export const inputClass =
  "w-full rounded-control bg-sheet px-3 min-h-10 shadow-[inset_0_0_0_1px_var(--color-line)] placeholder:text-ink-3 focus:outline-2 focus:outline-you focus:-outline-offset-1";

export function Field({
  label,
  hint,
  children,
  className = "",
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control comes in as a child
    <label className={`block ${className}`}>
      <span className="mb-1.5 flex items-baseline gap-2 text-small font-medium">
        {label}
        {hint && <span className="font-normal text-ink-3">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

/** A problem that the person can do something about, right where it happened. */
export function Problem({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-small text-stop">
      {children}
    </p>
  );
}
