import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  async redirects() {
    return [
      // The year board used to live at /review; keep old links and bookmarks working.
      { source: "/review", destination: "/year-board", permanent: true },
      { source: "/review/:path*", destination: "/year-board/:path*", permanent: true },
    ];
  },
};

export default nextConfig;
