/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // the simulation types/constants live in ../shared and are used by both the API and the UI
  experimental: { externalDir: true },
};
export default nextConfig;
