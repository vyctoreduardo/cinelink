// Transcrição de entrevistas no próprio Mac (nada vai para a internet). O programa e o modelo são baixados uma vez, quando a pessoa clica.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ff = require('./ff');

const REL = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models';
const NAME = 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8';
const PKG = 'sherpa-onnx-node@2.0.4';
const dirOf = (DATA) => process.env.DESCARGA_TRANSCRITOR || path.join(DATA, 'transcritor');
const modelOf = (DATA) => path.join(dirOf(DATA), NAME);
const ready = (DATA) => ['encoder.int8.onnx', 'decoder.int8.onnx', 'joiner.int8.onnx', 'tokens.txt', 'silero_vad.onnx'].every((f) => fs.existsSync(path.join(modelOf(DATA), f))) && fs.existsSync(path.join(dirOf(DATA), 'node_modules', 'sherpa-onnx-node'));

const cmd = (c, args, cwd, signal) => new Promise((res, rej) => {
  const p = spawn(c, args, { cwd, stdio: ['ignore', 'ignore', 'pipe'] }); signal?.children?.add(p); let e = '';
  p.stderr.on('data', (d) => e = (e + d).slice(-2000)); p.on('error', rej);
  p.on('close', (k) => { signal?.children?.delete(p); k ? rej(new Error(signal?.cancelled ? 'cancelado' : e.trim().split('\n').slice(-2).join(' ') || `${c} saiu com ${k}`)) : res(); });
});
async function download(url, file, { signal, onBytes } = {}) {
  const r = await fetch(url); if (!r.ok) throw new Error(`não consegui baixar (${r.status})`);
  const total = +r.headers.get('content-length') || 0, fh = await fs.promises.open(file + '.parte', 'w');
  try { for await (const b of r.body) { if (signal?.cancelled) throw new Error('cancelado'); await fh.write(b); onBytes?.(b.length, total); } } finally { await fh.close(); }
  fs.renameSync(file + '.parte', file);
}
async function install(DATA, t) {
  const dir = dirOf(DATA), p = t.progress; fs.mkdirSync(dir, { recursive: true });
  Object.assign(p, { label: 'Baixando', file: 'programa de transcrição (uma vez só)', done: 0, total: 0 });
  if (!fs.existsSync(path.join(dir, 'package.json'))) fs.writeFileSync(path.join(dir, 'package.json'), '{"private":true}');
  await cmd('npm', ['install', '--no-audit', '--no-fund', PKG], dir, t.signal);
  const tick = t.newTick(); p.total = 489e6; p.file = 'modelo de voz (489 MB, uma vez só)';
  const tar = path.join(dir, NAME + '.tar.bz2');
  if (!fs.existsSync(tar)) await download(`${REL}/${NAME}.tar.bz2`, tar, { signal: t.signal, onBytes: (n, tot) => { if (tot) p.total = tot; tick(n); } });
  p.file = 'abrindo o modelo de voz';
  await cmd('tar', ['xjf', tar, '-C', dir], dir, t.signal);
  await download(`${REL}/silero_vad.onnx`, path.join(modelOf(DATA), 'silero_vad.onnx'), { signal: t.signal });
  fs.rmSync(tar, { force: true });
}

// Transcreve um arquivo. Devolve [{ start, end, text, words }] em segundos a partir do início do clip.
function transcribe(DATA, file, { signal, onSec } = {}) {
  const dir = dirOf(DATA), lib = path.join(dir, 'node_modules', `sherpa-onnx-${process.platform}-${process.arch}`);
  return new Promise((resolve, reject) => {
    const w = spawn(process.execPath, [path.join(__dirname, 'transcreve-worker.js'), dir, modelOf(DATA)], { env: { ...process.env, LD_LIBRARY_PATH: lib, DYLD_LIBRARY_PATH: lib }, stdio: ['pipe', 'pipe', 'pipe'] });
    signal?.children?.add(w); if (signal?.paused) w.kill('SIGSTOP');
    const segs = []; let buf = '', err = '', done = false, bad = null;
    w.stdin.on('error', () => {});
    w.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { const o = JSON.parse(l); if (o.at != null) onSec?.(o.at); else if (o.fim) done = true; else segs.push(o); } catch {} } });
    w.stderr.on('data', (d) => err = (err + d).slice(-3000));
    w.on('error', (e) => bad = e);
    w.on('close', () => { signal?.children?.delete(w); if (signal?.cancelled) return reject(new Error('cancelado')); done && !bad ? resolve(segs) : reject(bad || new Error('a transcrição parou: ' + (err.trim().split('\n').pop() || 'sem resposta'))); });
    ff.run(['-v', 'error', '-i', file, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { signal, pipeTo: w.stdin }).catch((e) => { bad = e; w.kill('SIGCONT'); w.kill(); });
  });
}
module.exports = { ready, install, transcribe };
