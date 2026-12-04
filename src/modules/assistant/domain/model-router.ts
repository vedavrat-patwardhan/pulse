// Which model answers a turn. Pure. Haiku for one short logging line, Sonnet (with Opus as advisor) for the rest.

import { MODEL_HAIKU, MODEL_SONNET } from "./constants";

export type Route = {
  tier: "haiku" | "sonnet";
  model: typeof MODEL_HAIKU | typeof MODEL_SONNET;
  effort: "low";
  /** Sonnet may consult the Opus advisor; Haiku has no advisor use here. */
  advisor: boolean;
  /** Server-side refusal fallbacks exist for Sonnet but not for Haiku 5.5 (sending them there is wrong). */
  fallbacks: boolean;
};

export const HAIKU_ROUTE: Route = { tier: "haiku", model: MODEL_HAIKU, effort: "low", advisor: false, fallbacks: false };
export const SONNET_ROUTE: Route = { tier: "sonnet", model: MODEL_SONNET, effort: "low", advisor: true, fallbacks: true };

export const HAIKU_MAX_CHARS = 160;

const WATER = /\b(water|drank|drink|drinking|ml|bottle|litres?|liters?)\b/i;
const EAT_VERB = /\b(ate|had|eaten|eating)\b/i;
const FOOD = /\b(breakfast|lunch|dinner|snack|roti|rotis|chapati|rice|dal|dahl|sabzi|curry|paneer|egg|eggs|idli|dosa|paratha|poha|upma|sandwich|salad|curd|yogurt|milk|banana|apple|oats|chicken|fish|toast|coffee|tea)\b/i;
// Anything about changing, planning, asking or explaining needs the stronger model.
const COMPLEX = /\b(routine|routines|schedule|plan|plans|planning|vacation|holiday|trip|travel|change|move|remove|delete|update|rename|reschedule|add|summary|summari[sz]e|why|how|what|when|which|should|compare|week|weekly|month|trend|undo|every|always|weekday|weekend|timeline|woke|skip(?:ped|ping)?|gym|pranayam[a]?|yoga)\b|\?/i;
const ROUTINE_TOOLS = new Set(["update_routine_item", "remove_routine_items", "add_routine_item", "start_vacation", "end_vacation"]);

export type RouteInput = { message: string; hasImages: boolean; recentToolNames: readonly string[] };

export function routeTurn({ message, hasImages }: RouteInput): Route {
  const text = message.trim();
  if (hasImages || text.length === 0 || text.length > HAIKU_MAX_CHARS) return SONNET_ROUTE;
  if (COMPLEX.test(text)) return SONNET_ROUTE;
  if (wantsRoutineTools(text, [])) return SONNET_ROUTE;
  // Only a clear single logging line reaches Haiku; every other message, a follow-up ("yes", "do it") included, stays on Sonnet.
  const water = WATER.test(text);
  const meal = FOOD.test(text) || (EAT_VERB.test(text) && !water);
  return water !== meal ? HAIKU_ROUTE : SONNET_ROUTE; // exactly one simple logging intent
}

/** Everything Haiku may call: logging and one read. No routine, vacation or summary tools. */
export const HAIKU_TOOLS: readonly string[] = ["log_water", "search_foods", "log_meal", "get_today"];

/** Tools that change routines or vacations: exposed only when the current message asks for that kind of change. */
export const GATED_TOOLS: ReadonlySet<string> = new Set(["remove_routine_items", "update_routine_item", "add_routine_item", "start_vacation", "end_vacation", "list_vacations"]);

const CHANGE_INTENT = /\b(remove|delete|move|change|shift|reschedule|update|add|rename|routine|routines|schedule|plan|timeline|vacation|holiday|trip|away|leave|travel|skip|stop|cancel|instead|earlier|later)\b|\b(no more|don'?t want|do not want)\b/i;
const MEAL_AT_TIME = /\b(snacks?|lunch|dinner|breakfast)\b[^.?!]*\bat\s*\d/i;

/** True when the current message (or a follow-up in a routine change) is about changing routines, plans or vacations. */
export function wantsRoutineTools(message: string, recentToolNames: readonly string[]): boolean {
  return CHANGE_INTENT.test(message) || MEAL_AT_TIME.test(message) || recentToolNames.some((n) => ROUTINE_TOOLS.has(n));
}

/**
 * The tool names a turn may use, or null for "all". Enforced server-side twice: only these are sent in `tools`,
 * and a call to any other tool is refused when it arrives.
 */
export function allowedToolNames(route: Route, p: { message: string; recentToolNames: readonly string[] }, allNames: readonly string[]): ReadonlySet<string> {
  if (route.tier === "haiku") return new Set(HAIKU_TOOLS);
  const open = wantsRoutineTools(p.message, p.recentToolNames);
  return new Set(allNames.filter((n) => open || !GATED_TOOLS.has(n)));
}
