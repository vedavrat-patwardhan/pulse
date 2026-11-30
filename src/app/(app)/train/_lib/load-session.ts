import { notFound, redirect } from "next/navigation";
import { getAppCtx } from "@/lib/get-ctx";
import { NotFoundError } from "@/lib/errors";
import { sessionHref } from "@/components/pulse/training/routes";
import { getSession, type SessionView } from "@/modules/training";

/**
 * Loads a session for an active-session page: 404 when it isn't yours, the right screen when the
 * kind is different, and the read-only summary once it has ended.
 */
export async function loadActiveSession(id: string, expect: "gym" | "run" | "guided"): Promise<SessionView> {
  const ctx = await getAppCtx();
  let session: SessionView;
  try {
    session = await getSession(ctx, id);
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }
  if (session.status !== "in_progress") redirect(`/train/history/${id}`);
  const kind = session.kind === "run" ? "run" : session.kind === "gym" ? "gym" : "guided";
  if (kind !== expect) redirect(sessionHref(session.kind, id));
  return session;
}
