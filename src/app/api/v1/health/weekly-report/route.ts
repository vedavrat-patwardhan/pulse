import { healthWeeklyReport, handleApiRequest, paramsToObject, weekQuerySchema } from "@/modules/api-access";

export const GET = (request: Request) =>
  handleApiRequest(request, {
    route: "/api/v1/health/weekly-report",
    scope: "read:reports",
    parse: (params) => weekQuerySchema.parse(paramsToObject(params)),
    run: healthWeeklyReport,
  });
