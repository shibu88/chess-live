// Vendored from IndieFoundry/maia2-onnx (MIT) — see ./NOTICE. Ported to plain JS
// (TypeScript types stripped; logic unchanged).
//
// createMaia({ session, Tensor }) wraps an onnxruntime InferenceSession created on
// a maia2-*.onnx file. `Tensor` must be the `Tensor` class of the SAME onnxruntime
// package as `session` (onnxruntime does `instanceof Tensor` checks).
import { decodeMoves, decodeValue } from './decode.js';
import { BOARD_TENSOR_SIZE, encodePosition, eloCategory } from './encode.js';
import { NUM_MOVES } from './vocab.js';

export function createMaia({ session, Tensor }) {
  async function predictBatch(inputs) {
    const n = inputs.length;
    if (n === 0) return [];
    const boards = new Float32Array(n * BOARD_TENSOR_SIZE);
    const eloSelf = new BigInt64Array(n);
    const eloOppo = new BigInt64Array(n);
    inputs.forEach((inp, i) => {
      boards.set(encodePosition(inp.fen).planes, i * BOARD_TENSOR_SIZE);
      eloSelf[i] = BigInt(eloCategory(inp.eloSelf));
      eloOppo[i] = BigInt(eloCategory(inp.eloOppo));
    });
    const out = await session.run({
      boards: new Tensor('float32', boards, [n, 18, 8, 8]),
      elo_self: new Tensor('int64', eloSelf, [n]),
      elo_oppo: new Tensor('int64', eloOppo, [n]),
    });
    const logits = out['logits_move']?.data;
    const values = out['logits_value']?.data;
    if (!logits || !values || logits.length !== n * NUM_MOVES || values.length !== n) {
      throw new Error('Unexpected model outputs (expected logits_move [n,1880] and logits_value [n])');
    }
    return inputs.map((inp, i) => ({
      moves: decodeMoves(logits.subarray(i * NUM_MOVES, (i + 1) * NUM_MOVES), inp.fen),
      ...decodeValue(values[i], inp.fen),
    }));
  }

  return {
    predictBatch,
    async predict(fen, eloSelf, eloOppo) {
      const [p] = await predictBatch([{ fen, eloSelf, eloOppo }]);
      return p;
    },
  };
}
