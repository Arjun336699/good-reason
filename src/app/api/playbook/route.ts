import { z } from "zod";
import { DEFAULT_PLAYBOOK } from "@/playbook/default";
import { readBody } from "@/server/answers";
import { deskId } from "@/server/desk";
import { savePlaybook } from "@/store/workspace";

const short = z.string().trim().max(200, "One of the fields is too long.");
const long = z.string().trim().max(1500, "One of the fields is too long.");
const link = z.url({
  protocol: /^https?$/,
  error: "A link has to start with https://",
});

const Playbook = z.object({
  company: short.min(1, "Say which company you write for."),
  whatWeDo: long.min(1, "Say what your company does."),
  problems: z
    .array(
      z.object({
        id: short.min(1),
        name: short.min(1, "Every problem needs a name."),
        signs: long,
      }),
    )
    .min(1, "Add at least one problem you solve.")
    .max(12, "Twelve problems is the most."),
  proofs: z
    .array(
      z.object({
        id: short.min(1),
        problemIds: z.array(short),
        text: long.min(1, "Every proof point needs a claim."),
        quote: long,
        url: z.union([z.literal(""), link]),
      }),
    )
    .max(20, "Twenty proof points is the most."),
  voice: long,
  neverSay: z.array(short.min(1)).max(100, "That is too many phrases."),
  sender: z.object({
    name: short.min(1, "Say who the email is from."),
    title: short,
  }),
});

export async function PUT(request: Request) {
  const desk = await deskId();
  const input = await readBody(request, Playbook);
  if (!input.ok) return input.refusal;
  await savePlaybook(desk, input.body);
  return new Response(null, { status: 204 });
}

/** Back to the playbook the app came with. */
export async function DELETE() {
  await savePlaybook(await deskId(), DEFAULT_PLAYBOOK);
  return Response.json({ playbook: DEFAULT_PLAYBOOK });
}
