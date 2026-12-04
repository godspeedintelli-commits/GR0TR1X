import type { NextConfig } from "next";
import dotenv from "dotenv";

dotenv.config();

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: [
    "127.0.0.1",
    "localhost",
    "**.run.app",
    "**.googleusercontent.com",
    "**.google.com",
    "**.web.app",
    "**.firebaseapp.com",
  ],
  serverExternalPackages: ["pg"],
};

export default nextConfig;