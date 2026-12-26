import { NextResponse, type NextRequest } from "next/server";
import { redirectWithCookies, updateSession } from "@/lib/supabase/proxy";

const APP_PREFIXES = ["/gym/index.html", "/onboarding", "/today", "/tempo", "/plan", "/train", "/nutrition", "/insights", "/me"];

function isAppRoute(pathname: string): boolean {
  return APP_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // The token API authenticates itself and answers with JSON errors: never a session lookup or a /login redirect.
  if (pathname === "/api/v1" || pathname.startsWith("/api/v1/")) return NextResponse.next();

  const { response, signedIn } = await updateSession(request);

  // Data export needs a session; a download link must get a JSON 401, not the login page.
  if (!signedIn && (pathname === "/api/export" || pathname.startsWith("/api/export/"))) {
    return NextResponse.json(
      { error: { code: "unauthorized", message: "Sign in to export your data." } },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!signedIn && isAppRoute(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", pathname + search);
    return redirectWithCookies(url, response());
  }

  if (signedIn && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/today";
    url.search = "";
    return redirectWithCookies(url, response());
  }

  return response();
}

export const config = {
  matcher: [
    // Skip Next internals, static assets, PWA files and the public icons/offline page.
    "/((?!_next/|icons/|screenshots/|offline|favicon\\.ico|sw\\.js|manifest\\.webmanifest|apple-touch-icon\\.png|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|json|js|css|map|woff2?)$).*)",
  ],
};

