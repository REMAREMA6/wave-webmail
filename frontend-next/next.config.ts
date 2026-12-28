import type { NextConfig } from "next";

// BACKOFFICE_URL is set on Vercel. /api/* is passed through from the server, so
// visitors only ever see this site's own address.
const backoffice = process.env.BACKOFFICE_URL?.replace(/\/$/, "");

const nextConfig: NextConfig = {
  ...(backoffice
    ? { rewrites: async () => [{ source: "/api/:path*", destination: `${backoffice}/api/:path*` }] }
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
