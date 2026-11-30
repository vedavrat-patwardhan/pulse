export type ApiErrorCode =
  | "invalid_token"
  | "insufficient_scope"
  | "invalid_request"
  | "not_found"
  | "rate_limited"
  | "internal_error";

export const API_ERROR_STATUS: Record<ApiErrorCode, number> = {
  invalid_token: 401,
  insufficient_scope: 403,
  invalid_request: 400,
  not_found: 404,
  rate_limited: 429,
  internal_error: 500,
};

/** The one error shape of the API. A missing, revoked and expired token all read the same. */
export function errorBody(code: ApiErrorCode, message: string) {
  return { error: { code, message } };
}
