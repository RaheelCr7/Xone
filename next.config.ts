import type { NextConfig } from "next";

/** Baseline browser protections for every response. HSTS is left to nginx/Vercel, which terminate TLS. */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Development only: lets the dev server be opened as http://127.0.0.1:<port> as well as localhost.
  allowedDevOrigins: ["127.0.0.1"],
  poweredByHeader: false,
  // ExcelJS uses Node streams and optional archive integrations; load its native Node entry.
  serverExternalPackages: ["exceljs"],
  async headers() {
    return [{ source: "/(.*)", headers: SECURITY_HEADERS }];
  },
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
  },
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
