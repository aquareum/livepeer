/**
 * The model the instance turns text into vectors with (`docs/memory.md`, section 6a), recorded in this one
 * place: where it comes from, the exact revision, and the checksum of each file. `scripts/fetch-embedding-model.ts`
 * fetches it when the image is built. A running instance never fetches it.
 *
 * all-MiniLM-L6-v2, Apache 2.0, in its 8-bit ONNX form. Chosen on 6 December 2026 over bge-small-en-v1.5: it is
 * smaller, faster, and its scores for unrelated text sit clearly below those for related text.
 */
export const EMBEDDING_MODEL = {
  /** The name a device keeps beside each vector. Changing the model changes this, and devices make their vectors again. */
  name: "all-MiniLM-L6-v2-q8",
  folder: "all-MiniLM-L6-v2",
  source: "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/751bff37182d3f1213fa05d7196b954e230abad9",
  dimensions: 384,
  /** The most tokens of a text the model reads. */
  maxTokens: 256,
  files: {
    "tokenizer.json": "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0",
    "onnx/model_quantized.onnx": "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
  },
} as const;
