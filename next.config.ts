import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Transformers.js ships native/onnx deps that must not be bundled by webpack/turbopack.
  serverExternalPackages: ["@huggingface/transformers"],
  images: {
    // Placeholder product imagery during the POC.
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "placehold.co" },
    ],
  },
};

export default nextConfig;
