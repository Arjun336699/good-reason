import { z } from "zod";
import { readBody } from "@/server/answers";
import { deskId } from "@/server/desk";
import { addContact, listContacts } from "@/store/workspace";

const short = z.string().trim().max(200, "One of the fields is too long.");

const NewContact = z
  .object({
    name: short.min(1, "Add a name, or * for everyone at the company."),
    company: short.min(1, "Add the company."),
    standing: z.enum(["open", "do_not_write", "customer"]),
    owner: short.transform((v) => v || null),
    note: short.transform((v) => v || null),
  })
  .refine((contact) => contact.standing !== "open" || contact.owner, {
    error: "Say which colleague is in touch.",
  });

export async function POST(request: Request) {
  const desk = await deskId();
  const input = await readBody(request, NewContact);
  if (!input.ok) return input.refusal;
  await addContact(desk, {
    ...input.body,
    email: null,
    lastTouch: new Date().toISOString().slice(0, 10),
  });
  return Response.json({ contacts: await listContacts(desk) }, { status: 201 });
}
