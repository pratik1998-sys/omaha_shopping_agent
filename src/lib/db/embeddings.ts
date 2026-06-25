// EmbeddingProvider interface + local Transformers.js implementation.
//
// SCALABILITY: every embedding call goes through this interface. To move to a
// hosted embedding model in production (Voyage / OpenAI / Cohere), add a new
// class implementing EmbeddingProvider and swap the exported `embeddingProvider`
// — nothing else in the codebase changes. See DEVELOPMENT_TRACKER decisions log.
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";

// Vercel's serverless filesystem is read-only except for /tmp. Point the model
// cache there so a runtime model download (cold start) can be written/reused.
// (Locally, the default in-package cache is used.)
if (process.env.VERCEL) {
  env.cacheDir = join(tmpdir(), "transformers-cache");
}

export interface EmbeddingProvider {
  /** Stable id stamped into embeddings.json so we can detect provider drift. */
  readonly id: string;
  readonly model: string;
  readonly dimensions: number;
  /** Returns one unit-normalized vector per input text (cosine == dot product). */
  embed(texts: string[]): Promise<number[][]>;
}

class LocalMiniLMProvider implements EmbeddingProvider {
  readonly id = "minilm-l6-v2";
  readonly model = "Xenova/all-MiniLM-L6-v2";
  readonly dimensions = 384;

  // Loaded once per process and reused (warm singleton) to avoid re-downloading
  // / re-initializing the model on every request.
  private pipe: Promise<FeatureExtractionPipeline> | null = null;

  private load(): Promise<FeatureExtractionPipeline> {
    if (!this.pipe) {
      this.pipe = pipeline("feature-extraction", this.model) as Promise<FeatureExtractionPipeline>;
    }
    return this.pipe;
  }

  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const extractor = await this.load();
    const output = await extractor(texts, { pooling: "mean", normalize: true });
    return output.tolist() as number[][];
  }
}

/** Process-wide singleton. Swap this line to change providers. */
export const embeddingProvider: EmbeddingProvider = new LocalMiniLMProvider();
