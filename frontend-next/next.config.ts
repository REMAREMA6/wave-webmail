import type { NextConfig } from "next";

// BACKOFFICE_URL_1 / BACKOFFICE_URL_2 are set on Vercel. /api/* is passed through
// from the server, so visitors only ever see this site's own address.
// Which backend answers is picked with the small server switch in the top bar
// (stored as the "backend-server" cookie: "2" selects server 2, anything else
// falls back to server 1).
const server1 = (process.env.BACKOFFICE_URL_1 ?? process.env.BACKOFFICE_URL)?.replace(/\/$/, "");
const server2 = process.env.BACKOFFICE_URL_2?.replace(/\/$/, "");

const nextConfig: NextConfig = {
  // Cloudflare Pages sets CF_PAGES: build static files there, and let
  // functions/api forward /api/* instead of a rewrite.
  ...(server1 && !process.env.CF_PAGES
    ? {
        rewrites: async () => ({
          beforeFiles: [
            ...(server2
              ? [{
                  source: "/api/:path*",
                  has: [{ type: "cookie" as const, key: "backend-server", value: "2" }],
                  destination: `${server2}/api/:path*`,
                }]
              : []),
            { source: "/api/:path*", destination: `${server1}/api/:path*` },
          ],
        }),
      }
    : { output: "export" as const, trailingSlash: true }),
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
