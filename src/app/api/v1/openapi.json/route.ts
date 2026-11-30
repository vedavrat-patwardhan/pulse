import { buildOpenApi } from "@/modules/api-access/openapi";

/** The API description. Public on purpose: it describes the routes and contains no data. */
export function GET(request: Request) {
  return Response.json(buildOpenApi(new URL(request.url).origin), {
    headers: { "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}
