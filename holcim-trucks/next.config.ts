import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["172.16.16.125", "*.ngrok-free.dev", "*.ngrok-free.app"],
};

export default nextConfig;
