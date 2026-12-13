import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { mutationOriginDecision } from "@/lib/http/mutation-origin";

export function proxy(request: NextRequest) {
  const decision = mutationOriginDecision({
    method: request.method,
    origin: request.headers.get("origin"),
    secFetchSite: request.headers.get("sec-fetch-site"),
    requestOrigin: request.nextUrl.origin,
  });
  if (!decision.allow) {
    return NextResponse.json({ ok: false, error: decision.reason }, { status: 403 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
