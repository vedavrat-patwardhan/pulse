import { healthSummary, handleApiRequest, paramsToObject, rangeQuerySchema } from "@/modules/api-access";

export const GET = (request: Request) =>
  handleApiRequest(request, {
    route: "/api/v1/health/summary",
    scope: "read:summary",
    parse: (params) => rangeQuerySchema.parse(paramsToObject(params)),
    run: healthSummary,
  });
