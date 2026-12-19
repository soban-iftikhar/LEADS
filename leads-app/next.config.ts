import type { NextConfig } from "next";

const prod = process.env.NODE_ENV === "production";
const panelHost = new URL(process.env.NEXT_PUBLIC_PANEL_URL || "http://app.localhost:3000").hostname;
const noIndex = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];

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
  // pdfkit reads its font files from its own folder at runtime
  serverExternalPackages: ["pdfkit"],
  // sharp loads libvips from @img/* at runtime; file tracing misses the .so, so serverless
  // bundles (Vercel) must include it explicitly.
  outputFileTracingIncludes: { "*": ["node_modules/@img/sharp-linux-x64/**", "node_modules/@img/sharp-libvips-linux-x64/**", "node_modules/pdfkit/js/data/**"] },
  // Accounts and Team became one Users screen
  async redirects() {
    return [
      { source: "/admin/customers/accounts", destination: "/admin/users", permanent: true },
      { source: "/admin/settings/team", destination: "/admin/users?f_type=STAFF", permanent: true },
      // the blog became a module of its own
      { source: "/admin/website/blog/:path*", destination: "/admin/blog/:path*", permanent: true },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // the panel is never indexed, whatever a page's metadata says (DR-46)
      { source: "/:path*", has: [{ type: "host", value: panelHost }], headers: noIndex },
    ];
  },
};

export default nextConfig;
