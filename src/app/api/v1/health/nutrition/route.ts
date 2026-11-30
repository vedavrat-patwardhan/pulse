import { healthNutrition, handleApiRequest, paramsToObject, rangeQuerySchema } from "@/modules/api-access";

export const GET = (request: Request) =>
  handleApiRequest(request, {
    route: "/api/v1/health/nutrition",
    scope: "read:nutrition",
    parse: (params) => rangeQuerySchema.parse(paramsToObject(params)),
    run: healthNutrition,
  });
