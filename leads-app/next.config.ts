import type { NextConfig } from "next";

const prod = process.env.NODE_ENV === "production";

// SPEC_02 5.8: security headers on every response.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ...(prod ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // listing photos: Cloudinary in production, /uploads on disk in development
  images: { remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }] },
  // the Python service lives in this folder but is never part of the web bundle
  outputFileTracingExcludes: { "*": ["python-service/**", "e2e/**", "test/**", "scripts/**", ".data/**"] },
  // sharp loads libvips from @img/* at runtime; file tracing misses the .so, so serverless
  // bundles (Vercel) must include it explicitly.
  outputFileTracingIncludes: { "*": ["node_modules/@img/sharp-linux-x64/**", "node_modules/@img/sharp-libvips-linux-x64/**"] },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // the admin console is never indexed, whatever a page's metadata says
      { source: "/admin", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
};

export default nextConfig;
