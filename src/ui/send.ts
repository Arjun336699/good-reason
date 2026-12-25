export type Sent<T> = { ok: true; answer: T } | { ok: false; problem: string };

/** Sends something to our own server. What went wrong comes back as words for the screen. */
export async function send<T = null>(
  method: "POST" | "PUT" | "DELETE",
  url: string,
  body?: unknown,
): Promise<Sent<T>> {
  try {
    const response = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const answer = text ? JSON.parse(text) : null;
    return response.ok
      ? { ok: true, answer }
      : { ok: false, problem: answer?.problem ?? BROKEN };
  } catch (error) {
    return {
      ok: false,
      problem: error instanceof SyntaxError ? BROKEN : OFFLINE,
    };
  }
}

const BROKEN = "That didn't work. Try again.";
const OFFLINE = "There is no connection right now. Try again.";
