// Netlify scheduled function: asks the app to run the reminder tick every 5 minutes.
// Needs CRON_SECRET in the site's environment variables; URL is set by Netlify itself.
const handler = async () => {
  const base = process.env.URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.error("send-reminders: URL or CRON_SECRET is not set");
    return;
  }
  const res = await fetch(`${base}/api/internal/reminders`, { method: "POST", headers: { "x-cron-secret": secret } });
  console.log(`send-reminders: ${res.status}`);
};

export default handler;

export const config = { schedule: "*/5 * * * *" };
