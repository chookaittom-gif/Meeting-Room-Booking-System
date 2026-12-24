import { SITE_URL } from "./line-service";

/** The cron fires 22:00 UTC (05:00 Bangkok); monthly files go out on the Bangkok 30th (last day of February). */
export function isMonthlyReportDay(epochMs: number): boolean {
  const bkk = new Date(epochMs + 7 * 3600 * 1000);
  const lastDay = new Date(Date.UTC(bkk.getUTCFullYear(), bkk.getUTCMonth() + 1, 0)).getUTCDate();
  return bkk.getUTCDate() === Math.min(30, lastDay);
}

/** Prints the public /report page with Cloudflare Browser Run, so the file matches what "save as PDF" gives. */
export async function renderReportPdf(browserBinding: unknown, monthKey: string): Promise<Uint8Array> {
  if (!browserBinding) throw new Error("BROWSER binding missing");
  const { default: puppeteer } = await import("@cloudflare/puppeteer");
  const browser = await puppeteer.launch(browserBinding as never);
  try {
    const page = await browser.newPage();
    const res = await page.goto(`${SITE_URL}/report?month=${monthKey}`, { waitUntil: "networkidle0", timeout: 30000 });
    if (!res?.ok()) throw new Error(`report page status ${res?.status() ?? "none"}`);
    await page.waitForSelector(".report-sheet", { timeout: 10000 }); // the page answers 200 even without a database
    await page.evaluate("document.fonts.ready"); // the Thai web font must be in before printing
    return await page.pdf({ printBackground: true, preferCSSPageSize: true });
  } finally {
    await browser.close();
  }
}
