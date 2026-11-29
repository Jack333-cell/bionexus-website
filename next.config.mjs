/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // In local development the FastAPI server runs separately (uvicorn on :8000).
  // In production Vercel routes /api/py/* to api/index.py (see vercel.json).
  async rewrites() {
    return process.env.NODE_ENV === "development"
      ? [{ source: "/api/py/:path*", destination: "http://127.0.0.1:8000/api/py/:path*" }]
      : [];
  },
};

export default nextConfig;
