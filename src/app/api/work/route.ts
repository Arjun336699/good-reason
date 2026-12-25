import { deskId } from "@/server/desk";
import { workInBackground } from "@/server/work";

export const maxDuration = 300;

/** Goes on with the desk's waiting runs. See workInBackground. */
export async function POST(request: Request) {
  workInBackground(await deskId(), request);
  return new Response(null, { status: 202 });
}
