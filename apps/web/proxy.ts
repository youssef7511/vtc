import { NextRequest, NextResponse } from "next/server";
import { nativeOrigin } from "./lib/tn/origins";

export function proxy(request: NextRequest) {
  if (!request.nextUrl.pathname.startsWith("/api/v1/")) {
    return process.env.KOURS_ENABLE_LEGACY_FRANCE === "1"
      ? NextResponse.next() : new NextResponse(null, { status: 404 });
  }
  const origin = nativeOrigin(request.headers.get("origin"));
  if (!origin) return NextResponse.next();

  const response = request.method === "OPTIONS" ? new NextResponse(null, { status: 204 }) : NextResponse.next();
  response.headers.set("Access-Control-Allow-Origin", origin);
  response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  response.headers.append("Vary", "Origin");
  return response;
}

export const config = {
  matcher: ["/api/v1/:path*", "/api/rides/:path*", "/api/stripe/:path*", "/api/pricing/:path*", "/api/uploads/:path*"],
};
