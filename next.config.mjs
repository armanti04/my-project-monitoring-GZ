/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: [
    "@prisma/client",
    "unpdf",
    "mammoth",
    "tesseract.js",
    "@napi-rs/canvas",
    "node-unrar-js",
    "playwright-core",
    "chokidar",
    "nodemailer",
    "xlsx",
  ],
  experimental: {
    serverActions: { bodySizeLimit: "50mb" },
  },
};

export default nextConfig;
