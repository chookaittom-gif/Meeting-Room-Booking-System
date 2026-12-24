// @ts-ignore generated at build time by opennextjs-cloudflare
import openNextHandler from "./.open-next/worker.js";
import { sendTelegramDailyApprovedSummary, sendTelegramMonthlySummary, sendTelegramMonthlyPdf } from "./lib/telegram-service";
import { isMonthlyReportDay, renderReportPdf } from "./lib/report-pdf";

interface WorkerEnv {
  DB: D1Database;
  TELEGRAM_ENCRYPTION_KEY?: string;
  BROWSER?: unknown;
  [key: string]: unknown;
}

const worker = {
  fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext) {
    return openNextHandler.fetch(request, env, ctx);
  },
  scheduled(controller: ScheduledController, env: WorkerEnv, ctx: ExecutionContext) {
    const daily =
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
        });
    ctx.waitUntil(daily);

    const now = new Date(controller.scheduledTime);
    if (!isMonthlyReportDay(controller.scheduledTime)) return;
    ctx.waitUntil(
      (async () => {
        const text = await sendTelegramMonthlySummary(env.DB, now, env.TELEGRAM_ENCRYPTION_KEY);
        console.log("[cron:monthly-summary]", text);
        // The PDF is the heavy step: run it last so a CPU-limit kill cannot take the text messages with it.
        await daily;
        const file = await sendTelegramMonthlyPdf(
          env.DB,
          (month) => renderReportPdf(env.BROWSER, month),
          now,
          env.TELEGRAM_ENCRYPTION_KEY
        );
        console.log("[cron:monthly-pdf]", file);
      })()
    );
  },
};

export default worker;
