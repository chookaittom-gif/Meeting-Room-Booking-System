// @ts-ignore generated at build time by opennextjs-cloudflare
import openNextHandler from "./.open-next/worker.js";
import { sendTelegramDailyApprovedSummary } from "./lib/telegram-service";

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
    ctx.waitUntil(
      sendTelegramDailyApprovedSummary(env.DB, new Date(), env.TELEGRAM_ENCRYPTION_KEY)
    );
  },
};

export default worker;
