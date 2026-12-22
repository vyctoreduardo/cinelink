// Transcrição local (roda em processo separado para não travar o app). Recebe o som em 16 kHz mono float pela entrada padrão.
// Uso: node transcreve-worker.js <pasta com node_modules> <pasta do modelo>
// Saída: uma linha JSON por trecho de fala: { start, end, text, words: [[início, fim, palavra], …] }
const path = require('path');
const [, , mods, model] = process.argv;
const sherpa = require(path.join(mods, 'node_modules', 'sherpa-onnx-node'));
const SR = 16000, WIN = 512;
const threads = Math.max(2, Math.min(6, require('os').cpus().length - 2));
const rec = new sherpa.OfflineRecognizer({
  featConfig: { sampleRate: SR, featureDim: 80 },
  modelConfig: { transducer: { encoder: path.join(model, 'encoder.int8.onnx'), decoder: path.join(model, 'decoder.int8.onnx'), joiner: path.join(model, 'joiner.int8.onnx') }, tokens: path.join(model, 'tokens.txt'), modelType: 'nemo_transducer', numThreads: threads, provider: 'cpu', debug: 0 },
});
const vad = new sherpa.Vad({ sileroVad: { model: path.join(model, 'silero_vad.onnx'), threshold: 0.4, minSpeechDuration: 0.25, minSilenceDuration: 0.5, maxSpeechDuration: 25, windowSize: WIN }, sampleRate: SR, numThreads: 1, debug: 0 }, 60);
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');

function flush() {
  while (!vad.isEmpty()) {
    const seg = vad.front(false); vad.pop();
    const st = rec.createStream(); st.acceptWaveform({ sampleRate: SR, samples: seg.samples }); rec.decode(st);
    const r = rec.getResult(st), t0 = seg.start / SR, t1 = t0 + seg.samples.length / SR; if (!r.text.trim()) continue;
    const words = []; // junta os pedaços de palavra com o tempo de cada um
    (r.tokens || []).forEach((k, i) => { const a = t0 + r.timestamps[i], b = Math.min(t1, t0 + (r.timestamps[i + 1] ?? r.timestamps[i] + 0.3)); if (/^[ ▁]/.test(k) || !words.length) words.push([a, b, k.replace(/^[ ▁]+/, '')]); else { const w = words[words.length - 1]; w[2] += k; w[1] = b; } });
    // Quebra em frases: ponto final, ou pausa maior que 0,7 s, ou mais de 12 s.
    let cur = [];
    const push = () => { if (cur.length) out({ start: +cur[0][0].toFixed(2), end: +cur[cur.length - 1][1].toFixed(2), text: cur.map((w) => w[2]).join(' ').trim(), words: cur.map(([a, b, w]) => [+a.toFixed(2), +b.toFixed(2), w]) }); cur = []; };
    if (!words.length) { out({ start: +t0.toFixed(2), end: +t1.toFixed(2), text: r.text.trim(), words: [] }); continue; }
    words.forEach((w, i) => { cur.push(w); const nx = words[i + 1]; if (/[.!?…]$/.test(w[2]) || (nx && nx[0] - w[1] > 0.7) || w[1] - cur[0][0] > 12) push(); });
    push();
  }
}
let rest = Buffer.alloc(0), n = 0;
process.stdin.on('data', (b) => {
  rest = Buffer.concat([rest, b]); const W = WIN * 4; let o = 0;
  for (; o + W <= rest.length; o += W) { vad.acceptWaveform(new Float32Array(Uint8Array.prototype.slice.call(rest, o, o + W).buffer)); n += WIN; }
  rest = Buffer.from(rest.subarray(o)); flush(); out({ at: n / SR });
});
process.stdin.on('end', () => { vad.flush(); flush(); out({ fim: true }); });
