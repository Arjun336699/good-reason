import type { Metadata } from "next";
import { hasDatabase } from "@/store/db";
import { MissingDatabase } from "@/ui/missing-database";
import { TopBar } from "@/ui/top-bar";
import { fonts } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Good Reason", template: "%s · Good Reason" },
  description:
    "Finds a good reason to write to a prospect, proves it, and drafts the email for you to review.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={fonts}>
      <body className="flex min-h-dvh flex-col">
        <TopBar />
        <main className="mx-auto w-full max-w-[86rem] flex-1 px-4 pb-16 sm:px-6">
          {hasDatabase() ? children : <MissingDatabase />}
        </main>
        <footer className="mx-auto w-full max-w-[86rem] px-4 pb-8 text-small text-ink-3 sm:px-6">
          Good Reason is an independent demo, not a product of any company named
          here. It drafts emails and never sends them.
        </footer>
      </body>
    </html>
  );
}
