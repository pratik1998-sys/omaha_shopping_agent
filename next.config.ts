import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Transformers.js ships native/onnx deps that must not be bundled by webpack/turbopack.
  serverExternalPackages: ["@huggingface/transformers"],
  images: {
    // POC uses placehold.co placeholders, which serve SVG. Next's image
    // optimizer blocks remote SVG unless dangerouslyAllowSVG is set; since these
    // are throwaway placeholders, skip the optimizer entirely (serve as-is).
    // When real raster product images are added, set this back to false.
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "placehold.co" },
    ],
  },
};

export default nextConfig;
