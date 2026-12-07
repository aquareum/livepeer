// The embedding model, in a thread of its own (docs/memory.md, section 6a). Running a text through the model is
// CPU work, and here it never holds up the thread that answers requests. Plain JavaScript, started by path and
// never bundled: it is handed token ids and answers with the mean of the model's vectors for them.
import { readFile } from "node:fs/promises";
import { parentPort, workerData } from "node:worker_threads";

import * as ort from "onnxruntime-web";

ort.env.wasm.numThreads = 1;
const session = await ort.InferenceSession.create(await readFile(workerData.model), { executionProviders: ["wasm"] });
const { dimensions } = workerData;

parentPort.on("message", async ({ id, ids }) => {
  try {
    const tensor = (values) => new ort.Tensor("int64", BigInt64Array.from(values, BigInt), [1, ids.length]);
    const answer = await session.run({ input_ids: tensor(ids), attention_mask: tensor(ids.map(() => 1)), token_type_ids: tensor(ids.map(() => 0)) });
    const hidden = answer.last_hidden_state;
    if (!hidden || hidden.dims[2] !== dimensions) throw new Error("The embedding model answered in a shape other than its own.");
    // The sentence's vector is the mean of its tokens'. The API client scales it to unit length.
    const vector = new Float32Array(dimensions);
    for (let token = 0; token < ids.length; token += 1) for (let place = 0; place < dimensions; place += 1) vector[place] += hidden.data[token * dimensions + place];
    parentPort.postMessage({ id, vector }, [vector.buffer]);
  } catch (cause) {
    parentPort.postMessage({ id, error: cause instanceof Error ? cause.message : String(cause) });
  }
});
parentPort.postMessage({ ready: true });
