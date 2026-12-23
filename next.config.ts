import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

// Dev only: gives `next dev` the wrangler bindings (local D1) so API routes work locally
initOpenNextCloudflareForDev();

const nextConfig: NextConfig = {
  // Streaming metadata puts <meta name="description"> in <body>; block on it for every user agent.
  htmlLimitedBots: /.*/,
};

export default nextConfig;
