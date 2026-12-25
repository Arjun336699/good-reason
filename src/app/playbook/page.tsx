import type { Metadata } from "next";
import { Suspense } from "react";
import { deskId } from "@/server/desk";
import { getPlaybook, listContacts } from "@/store/workspace";
import { PlaybookScreen } from "@/ui/playbook/playbook-screen";

export const metadata: Metadata = { title: "Playbook" };

export default function Page() {
  return (
    <Suspense
      fallback={<p className="pt-10 text-ink-2">Opening your playbook…</p>}
    >
      <YourPlaybook />
    </Suspense>
  );
}

async function YourPlaybook() {
  const desk = await deskId();
  const [playbook, contacts] = await Promise.all([
    getPlaybook(desk),
    listContacts(desk),
  ]);
  return <PlaybookScreen initial={playbook} contacts={contacts} />;
}
