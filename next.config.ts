import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The floating dev-tools badge sits bottom-right, exactly where the Gatsby
  // FAB does (src/components/gatsby/gatsby-fab.tsx), so in dev the two stack
  // on top of each other and neither is clickable. It only ever renders in
  // development, so turning it off costs nothing in production.
  devIndicators: false,
};

export default nextConfig;
