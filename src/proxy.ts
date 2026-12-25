import { type NextRequest, NextResponse } from "next/server";
import { DESK_COOKIE, isDeskId } from "./server/desk-cookie";

const A_YEAR = 60 * 60 * 24 * 365;

/** Gives every visitor a desk of their own on the first visit, with no sign-in. */
export function proxy(request: NextRequest): NextResponse {
  if (isDeskId(request.cookies.get(DESK_COOKIE)?.value)) {
    return NextResponse.next();
  }
  const id = crypto.randomUUID();
  // The page that is being opened right now has to know the desk too.
  request.cookies.set(DESK_COOKIE, id);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set(DESK_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:",
    path: "/",
    maxAge: A_YEAR,
  });
  return response;
}

export const config = {
  // Everything except files.
  matcher: ["/((?!_next/|.*\\..*).*)"],
};
