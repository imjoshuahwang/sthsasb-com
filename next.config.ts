import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Stamp every framework request with the Vercel commit that produced it.
  // Next uses this to detect a browser tab from an older deployment and force
  // a document refresh instead of submitting a now-invalid Server Action ID.
  // Vercel's VERCEL_GIT_COMMIT_SHA is the full 40-char SHA; Next's
  // deploymentId caps at 32 chars (see
  // https://vercel.com/docs/skew-protection#custom-skew-protection-deployment-id)
  // and throws at build time past that, which took production down on
  // 2026-09-02 — the 20-char fixture in this file's test never caught it.
  deploymentId: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 32),
  // The floating dev-tools badge sits bottom-right, exactly where the Gatsby
  // FAB does (src/components/gatsby/gatsby-fab.tsx), so in dev the two stack
  // on top of each other and neither is clickable. It only ever renders in
  // development, so turning it off costs nothing in production.
  devIndicators: false,
};

export default nextConfig;
