import { healthMeasurements, handleApiRequest, paramsToObject, measurementsQuerySchema } from "@/modules/api-access";

export const GET = (request: Request) =>
  handleApiRequest(request, {
    route: "/api/v1/health/measurements",
    scope: "read:measurements",
    parse: (params) => measurementsQuerySchema.parse(paramsToObject(params)),
    run: healthMeasurements,
  });
