import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** POST only. Rejects cross-origin posts, signs out, then sends the user to /login. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  // 303 so the browser follows with GET.
  const res = NextResponse.redirect(new URL("/login", request.url), 303);
  // Shared devices: drop cached pages and local storage (IndexedDB) for this origin.
  res.headers.set("Clear-Site-Data", '"cache", "storage"');
  return res;
}
