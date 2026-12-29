/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // NEXT_DIST_DIR lets a test build live beside the dev server without overwriting its .next folder
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // the simulation types/constants live in ../shared and are used by both the API and the UI
  experimental: { externalDir: true },
};
export default nextConfig;
