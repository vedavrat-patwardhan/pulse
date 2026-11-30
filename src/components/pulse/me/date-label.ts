// Pure date labels shared by the Me, Sleep and Steps screens. Dates are "YYYY-MM-DD".

const SHORT = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const DAY_MONTH = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });

const at = (date: string) => new Date(`${date}T00:00:00Z`);

/** "Mon 24 Nov" */
export const shortDate = (date: string) => SHORT.format(at(date)).replace(",", "");
/** "24 Nov" */
export const dayMonth = (date: string) => DAY_MONTH.format(at(date));
/** "Mon" */
export const weekdayShort = (date: string) => WEEKDAY.format(at(date));

/** 8000 -> "8,000". */
export const formatCount = (n: number) => n.toLocaleString("en-US");
