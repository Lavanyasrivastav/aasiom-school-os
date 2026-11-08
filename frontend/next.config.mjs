/** @type {import('next').NextConfig} */
const API_PROXY_TARGET = (process.env.API_PROXY_TARGET || "").replace(/\/$/, "");

const nextConfig = {
  reactStrictMode: true,
  // In hosted setups (e.g. Render) the browser calls /api/v1 on the web app's own domain and Next.js
  // forwards it to the API. This keeps the SameSite=Strict session cookie first-party.
  async rewrites() {
    return API_PROXY_TARGET ? [{ source: "/api/v1/:path*", destination: `${API_PROXY_TARGET}/api/v1/:path*` }] : [];
  },
};
export default nextConfig;
