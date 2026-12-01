import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Transformers.js ships native/onnx deps that must not be bundled by webpack/turbopack.
  // NOTE: onnxruntime-node's native libs (~hundreds of MB) exceed Vercel's 250MB
  // serverless function limit, so we do NOT bundle them. That is why production
  // search runs on Upstash Vector (hosted, built-in embeddings): vector.ts selects
  // it whenever UPSTASH_VECTOR_REST_URL is set. Without it, the local model can't
  // load on Vercel and search degrades to keyword-only (see embeddings.ts/vector.ts).
  serverExternalPackages: ["@huggingface/transformers"],
  // embeddings.json is 7.7MB of precomputed MiniLM vectors used ONLY by the local
  // in-memory store. In any deployment with UPSTASH_VECTOR_REST_URL set, vector.ts
  // selects the hosted store and never reads this file — so keep it out of the
  // serverless bundle. It stays on disk for local dev (`npm run seed`).
  // NOTE: if you ever deploy WITHOUT Upstash configured, drop this exclusion or
  // search will degrade to keyword-only (the local model can't load there anyway).
  outputFileTracingExcludes: {
    "/*": ["src/data/embeddings.json"],
  },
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
