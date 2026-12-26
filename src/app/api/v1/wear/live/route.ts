import { handleApiRequest, hashToken } from "@/modules/api-access";
import { readHandoff, watchHandoff } from "@/modules/gym/live";
import { InvalidInputError } from "@/lib/errors";

const spec = { route: "/api/v1/wear/live", scope: "wear:record" as const, parse: () => undefined };
export const GET = (request: Request) =>
  handleApiRequest(request, {
    ...spec,
    run: async (ctx) => {
      const live = await readHandoff(ctx);
      const owner = hashToken("wear:" + ctx.userId);
      if (!live || Date.now() - live.start > 20 * 3600000) return { owner, available: false };
      // Only the claiming device retains its claim key while waiting for a response.
      if (live.status === "running" && live.event?.action === "claim")
        return { owner, available: true, retry: true, transfer: live.transfer, workout: live.workout };
      if (live.status !== "waiting") return { owner, available: false };
      return { owner, available: true, transfer: live.transfer, workout: live.workout };
    },
  });
export const POST = (request: Request) =>
  handleApiRequest(request, {
    ...spec,
    run: async (ctx) => {
      const text = await request.text();
      if (text.length > 4096) throw new InvalidInputError("Invalid live message");
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new InvalidInputError("Invalid message");
      }
      if (data?.owner !== hashToken("wear:" + ctx.userId)) throw new InvalidInputError("Check pairing.");
      return watchHandoff(ctx, data);
    },
  });
