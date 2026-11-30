import { healthDaily, handleApiRequest, paramsToObject, dailyQuerySchema } from "@/modules/api-access";

export const GET = (request: Request) =>
  handleApiRequest(request, {
    route: "/api/v1/health/daily",
    scope: "read:daily",
    parse: (params) => dailyQuerySchema.parse(paramsToObject(params)),
    run: healthDaily,
  });
