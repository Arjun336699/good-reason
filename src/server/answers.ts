import "server-only";
import type { z } from "zod";

/** Every refusal has the same shape, and a text that a person can read. */
export function refuse(status: number, problem: string): Response {
  return Response.json({ problem }, { status });
}

/** Reads the body of a request, or says what is wrong with it. */
export async function readBody<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<
  { ok: true; body: z.infer<Schema> } | { ok: false; refusal: Response }
> {
  const raw = await request.json().catch(() => undefined);
  const result = schema.safeParse(raw);
  if (result.success) return { ok: true, body: result.data };
  const [issue] = result.error.issues;
  return { ok: false, refusal: refuse(400, issue.message) };
}
