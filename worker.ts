// @ts-ignore generated at build time by opennextjs-cloudflare
import openNextHandler from "./.open-next/worker.js";
import { sendTelegramDailyApprovedSummary, sendTelegramMonthlySummary } from "./lib/telegram-service";

interface WorkerEnv {
  DB: D1Database;
  TELEGRAM_ENCRYPTION_KEY?: string;
  [key: string]: unknown;
}

const worker = {
  fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext) {
    return openNextHandler.fetch(request, env, ctx);
  },
  scheduled(_controller: ScheduledController, env: WorkerEnv, ctx: ExecutionContext) {
    // The cron runs 22:00 UTC = 05:00 Bangkok; the monthly summary goes out on the Bangkok 25th.
    if (new Date(Date.now() + 7 * 3600 * 1000).getUTCDate() === 25) {
      ctx.waitUntil(
        sendTelegramMonthlySummary(env.DB, new Date(), env.TELEGRAM_ENCRYPTION_KEY).then((res) => {
          if (!res.success) console.error("[cron:monthly-summary] failed", { error: res.error });
        })
      );
    }
    ctx.waitUntil(
      sendTelegramDailyApprovedSummary(env.DB, new Date(), env.TELEGRAM_ENCRYPTION_KEY)
        .then((res) => {
          if (res.success) {
            console.log("[cron:daily-summary] ok", {
              sent: res.sent,
              skipped: Boolean(res.skipped),
              count: res.count,
            });
          } else {
            console.error("[cron:daily-summary] failed", {
              sent: res.sent,
              skipped: Boolean(res.skipped),
              count: res.count,
              error: res.error,
            });
          }
        })
        .catch((err) => {
          console.error(
            "[cron:daily-summary] exception",
            err instanceof Error ? err.name : "unknown"
          );
        })
    );
  },
};

export default worker;
