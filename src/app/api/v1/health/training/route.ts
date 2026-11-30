import { healthTraining, handleApiRequest, paramsToObject, rangeQuerySchema } from "@/modules/api-access";

export const GET = (request: Request) =>
  handleApiRequest(request, {
    route: "/api/v1/health/training",
    scope: "read:training",
    parse: (params) => rangeQuerySchema.parse(paramsToObject(params)),
    run: healthTraining,
  });
