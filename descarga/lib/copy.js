// Motor de cópia: lê cada arquivo do cartão uma vez, calcula o xxHash64 enquanto lê,
// grava em todos os destinos ao mesmo tempo e depois relê cada destino para conferir o hash.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const xxhash = require('xxhash-wasm');

const CHUNK = 8 * 1024 * 1024;
const IGNORE = [/^\.DS_Store$/, /^\._/, /^\.Spotlight-V100$/, /^\.fseventsd$/, /^\.Trashes$/, /^\.TemporaryItems$/, /^System Volume Information$/, /^\$RECYCLE\.BIN$/, /^ascmhl$/, /^\.DocumentRevisions-V100$/];
const ignored = (name) => IGNORE.some((r) => r.test(name));

let hasherP = null;
const corrupted = new Set();
const SLOW = +process.env.DESCARGA_TESTE_LENTO || 0;
const hasher = () => (hasherP ||= xxhash());
const hex64 = (v) => v.toString(16).padStart(16, '0');

async function listFiles(root) {
  const out = [];
  async function walk(dir) {
    let ents;
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    ents.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of ents) {
      if (ignored(e.name)) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.isFile()) {
        const st = await fsp.stat(full);
        out.push({ rel: path.relative(root, full), size: st.size, mtime: st.mtime.toISOString() });
      }
    }
  }
  await walk(root);
  return out;
}

// Pausa: segura a leitura sem fechar os arquivos; o tempo parado não entra na velocidade nem no tempo que falta.
async function waitPause(signal) {
  if (!signal?.paused) return;
  const t = Date.now(), base = signal.pausedMs || 0;
  while (signal.paused && !signal.cancelled) { await new Promise((r) => setTimeout(r, 150)); signal.pausedMs = Math.max(signal.pausedMs || 0, base + Date.now() - t); }
}

async function readChunks(file, onChunk, signal) {
  const fh = await fsp.open(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(CHUNK);
    for (;;) {
      await waitPause(signal);
      if (signal?.cancelled) throw new Error('cancelado');
      const { bytesRead } = await fh.read(buf, 0, CHUNK, null);
      if (!bytesRead) break;
      await onChunk(buf.subarray(0, bytesRead));
      if (SLOW && /\.bin$/.test(file)) await new Promise((r) => setTimeout(r, SLOW)); // só no teste automático
    }
  } finally { await fh.close(); }
}

async function hashFile(file, onBytes, signal) {
  const h = (await hasher()).create64();
  await readChunks(file, (b) => { h.update(b); onBytes?.(b.length); }, signal);
  return hex64(h.digest());
}

// Copia um arquivo para N destinos. Devolve o hash da origem.
async function copyToMany(src, targets, onBytes, signal) {
  const h = (await hasher()).create64();
  const outs = [];
  try {
    for (const t of targets) {
      await fsp.mkdir(path.dirname(t), { recursive: true });
      outs.push({ t, part: t + '.cinelink-part', fh: await fsp.open(t + '.cinelink-part', 'w') });
    }
    await readChunks(src, async (b) => {
      h.update(b);
      await Promise.all(outs.map((o) => o.fh.write(b, 0, b.length)));
      onBytes?.(b.length);
    }, signal);
    for (const o of outs) { await o.fh.sync().catch(() => {}); await o.fh.close(); o.fh = null; }
    const st = await fsp.stat(src);
    for (const o of outs) { await fsp.rename(o.part, o.t); await fsp.utimes(o.t, st.atime, st.mtime).catch(() => {}); }
    // Só para o teste automático: estraga uma vez a cópia de um arquivo para provar que o app percebe e refaz.
    const bad = process.env.DESCARGA_TESTE_CORROMPER;
    if (bad && path.basename(src) === bad && !corrupted.has(bad)) { corrupted.add(bad); const fd = fs.openSync(outs[0].t, 'r+'), b1 = Buffer.alloc(1); fs.readSync(fd, b1, 0, 1, 100); b1[0] ^= 0xff; fs.writeSync(fd, b1, 0, 1, 100); fs.closeSync(fd); }
    return hex64(h.digest());
  } catch (e) {
    for (const o of outs) { if (o.fh) await o.fh.close().catch(() => {}); await fsp.unlink(o.part).catch(() => {}); }
    throw e;
  }
}

module.exports = { listFiles, hashFile, copyToMany, ignored, hasher, hex64, readChunks, waitPause };
