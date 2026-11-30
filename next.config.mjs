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
    return [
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
