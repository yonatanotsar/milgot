import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "playwright", "playwright-core", "unpdf", "nodemailer", "bcryptjs"],
  poweredByHeader: false,
  // Identifies the deployed version, so a page left open on a phone notices a newer version and reloads itself.
  env: { NEXT_PUBLIC_APP_VERSION: process.env.RENDER_GIT_COMMIT || process.env.GITHUB_SHA || "" },
  experimental: { serverActions: { bodySizeLimit: "20mb" } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
