import {finishHandoff} from "@/modules/gym/live";
import { hashToken } from "@/modules/api-access/domain/token";
import { InvalidInputError } from "@/lib/errors";
import { handleApiRequest } from "@/modules/api-access";
import { importRecording } from "@/modules/wear/sessions";

async function readBody(request: Request) {
  const limit = 512 * 1024;
  const invalid = new InvalidInputError("Invalid workout payload.");
  if (!request.body || Number(request.headers.get("content-length")) > limit) throw invalid;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0, body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw invalid;
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch {
    throw invalid;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export const POST = (request: Request) => handleApiRequest(request, {
  route: "/api/v1/wear/sessions",
  scope: "wear:record",
  parse: () => undefined,
  run: async ctx => {
    const body = await readBody(request);
    if (!body || typeof body !== "object" || !("owner" in body) || body.owner !== hashToken("wear:" + ctx.userId)) {
      throw new InvalidInputError("Wrong watch account.");
    }
    if ("transfer" in body) return finishHandoff(ctx,body);
    return importRecording(ctx, body);
  },
});
