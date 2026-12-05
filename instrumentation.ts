export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const dns = await import("node:dns");
    dns.setServers(["8.8.8.8", "8.8.4.4"]);

    // Meeting reminders: an always-running server checks every minute by itself.
    // Serverless hosts can't, so they use /api/cron/reminders instead.
    // Off in development, so a local copy doesn't take reminders from the live app.
    const serverless = process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME;
    if (process.env.NODE_ENV === "production" && !serverless) {
      setInterval(async () => {
        try {
          const { sendDueReminders } = await import("./lib/reminders");
          await sendDueReminders();
        } catch (err) {
          console.error("[reminders] failed:", err);
        }
      }, 60_000);
    }
  }
}
