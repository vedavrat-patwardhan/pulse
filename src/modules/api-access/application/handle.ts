import { connection } from "next/server";
import { ZodError } from "zod";
import type { Ctx } from "@/lib/context";
import { InvalidInputError, NotFoundError } from "@/lib/errors";
import { API_ERROR_STATUS, errorBody, type ApiErrorCode } from "../domain/errors";
import { rateLimitHeaders, type WindowDecision } from "../domain/rate-limit";
import { hasScope, type RouteScope } from "../domain/scopes";
import { logAccess, PURGE_PROBABILITY, purgeOldAccessLogs } from "./access-log";
import { authenticate } from "./authenticate";
import { consumeRateLimit } from "./rate-limit";

export type ApiRouteSpec<T> = {
  /** Logged with every call, e.g. "/api/v1/health/daily". */
  route: string;
  scope: RouteScope;
  /** Validates the query string; throws ZodError. */
  parse: (params: URLSearchParams) => T;
  run: (ctx: Ctx, input: T) => Promise<unknown>;
};

const BASE_HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } as const;

function fail(code: ApiErrorCode, message: string, extra: Record<string, string> = {}): Response {
  const status = API_ERROR_STATUS[code];
  const headers: Record<string, string> = { ...BASE_HEADERS, ...extra };
  if (status === 401) headers["WWW-Authenticate"] = 'Bearer realm="pulse"';
  return Response.json(errorBody(code, message), { status, headers });
}

/**
 * The whole life of an authenticated API call: authenticate, rate limit, scope check, validate, run, log.
 * Route files are one line each: `export const GET = (r: Request) => handleApiRequest(r, spec)`.
 */
export async function handleApiRequest<T>(request: Request, spec: ApiRouteSpec<T>): Promise<Response> {
  // Every API response depends on the caller's token: never prerender or cache it. This must
  // run before the try/catch below, which would otherwise swallow Next's prerender bail-out.
  await connection();
  const now = new Date();
  let auth;
  try {
    auth = await authenticate(request, now);
  } catch (err) {
    console.error("[api] authentication failed", err);
    return fail("internal_error", "Something went wrong. Please try again.");
  }
  if (!auth.ok) return fail("invalid_token", "Invalid token.");
  const { token } = auth;

  let limit: WindowDecision | null = null;
  let response: Response;
  try {
    limit = await consumeRateLimit(token.id, now);
    const limitHeaders = rateLimitHeaders(limit);
    if (!limit.allowed) {
      response = fail("rate_limited", "Too many requests. Slow down and retry after the time given in Retry-After.", limitHeaders);
    } else if (!hasScope(token.scopes, spec.scope)) {
      response = fail("insufficient_scope", `This token does not have the ${spec.scope} scope.`, limitHeaders);
    } else {
      try {
        const body = await spec.run(token.ctx, spec.parse(new URL(request.url).searchParams));
        response = Response.json(body, { headers: { ...BASE_HEADERS, ...limitHeaders } });
      } catch (err) {
        if (err instanceof ZodError) {
          const issue = err.issues[0];
          const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
          response = fail("invalid_request", `${where}${issue?.message ?? "Invalid request."}`, limitHeaders);
        } else if (err instanceof InvalidInputError) {
          response = fail("invalid_request", err.message, limitHeaders);
        } else if (err instanceof NotFoundError) {
          response = fail("not_found", err.message, limitHeaders);
        } else throw err;
      }
    }
  } catch (err) {
    console.error("[api] request failed", err instanceof Error ? err.name : "unknown");
    response = fail("internal_error", "Something went wrong. Please try again.", limit ? rateLimitHeaders(limit) : {});
  }
  const status = response.status;

  try {
    await logAccess({ userId: token.ctx.userId, tokenId: token.id, route: spec.route, status, headers: request.headers });
    if (Math.random() < PURGE_PROBABILITY) await purgeOldAccessLogs(now);
  } catch (err) {
    console.error("[api] access log failed", err);
  }
  return response;
}
