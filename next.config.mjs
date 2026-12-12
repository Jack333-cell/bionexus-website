/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Local development only: allow long analyses (e.g. DESeq2) through the dev proxy.
  experimental: { proxyTimeout: 300_000 },
  // In local development the FastAPI server runs separately (uvicorn on :8000).
  // In production Vercel routes /api/py/* to api/index.py (see vercel.json).
  // Docking runs AutoDock Vina (WebAssembly, multi-threaded) in the browser. Threads need SharedArrayBuffer,
  // which browsers only allow on cross-origin-isolated pages — so isolate just the docking page and its files.
  async headers() {
    const isolate = [
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
    ];
    // Site-wide hardening. These are additive: Next.js applies every matching
    // entry, so the docking isolation below still applies on top of these.
    const secure = [
      // Stop the browser second-guessing Content-Type (MIME sniffing).
      { key: "X-Content-Type-Options", value: "nosniff" },
      // Send the full URL to ourselves, origin only to other sites, nothing over
      // plain HTTP. Keeps tool paths out of third-party referrer logs.
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      // Refuse to be framed anywhere: blocks clickjacking. Nothing embeds the
      // site, and the site uses no iframes of its own, so DENY is safe.
      { key: "X-Frame-Options", value: "DENY" },
      // Modern equivalent of the above, for browsers that prefer CSP. This CSP
      // sets frame-ancestors only, so it restricts nothing else.
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      // Drop device APIs the platform never uses.
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
    ];
    return [
      { source: "/:path*", headers: secure },
      { source: "/tools/docking", headers: isolate },
      { source: "/webina/:path*", headers: [...isolate, { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
        { key: "Cache-Control", value: "public, max-age=604800, immutable" }] },
    ];
  },
  async rewrites() {
    return process.env.NODE_ENV === "development"
      ? [{ source: "/api/py/:path*", destination: "http://127.0.0.1:8000/api/py/:path*" }]
      : [];
  },
};

export default nextConfig;
