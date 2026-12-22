// Fiscal de problemas: ouve e olha cada clip e aponta o que está errado, com a hora exata.
// Som: canal mudo, trecho mudo, som estourado, som muito baixo. Imagem: preta ou congelada (menos BRAW, que o ffmpeg não abre).
const ff = require('./ff');

const WIN = 0.1;               // janela de medida, em segundos
const DB = (v) => v > 0 ? 20 * Math.log10(v) : -120;
const LIM = { mudoDb: -60, mudoSeg: 3, baixoDb: -30, picoSeguidos: 3, pretoSeg: 1, congeladoSeg: 3 };

// Junta janelas marcadas em trechos [início, fim]; buracos pequenos (≤ gap) não separam.
function runs(flags, minSec, gapSec = 0) {
  const out = []; let s = -1, last = -1; const gap = Math.round(gapSec / WIN);
  for (let i = 0; i <= flags.length; i++) {
    if (flags[i]) { if (s < 0) s = i; last = i; }
    else if (s >= 0 && (i === flags.length || i - last > gap)) { if ((last - s + 1) * WIN >= minSec - 1e-6) out.push([s * WIN, (last + 1) * WIN]); s = -1; }
  }
  return out;
}

async function audio(file, ch, rate, { signal, onSec, track = 0 } = {}) {
  const n = Math.round(rate * WIN), peak = Array.from({ length: ch }, () => []), clip = Array.from({ length: ch }, () => []);
  const cur = new Int32Array(ch), hits = new Int32Array(ch), run = new Int32Array(ch); let i = 0, rest = null, total = 0;
  const flush = () => { for (let c = 0; c < ch; c++) { peak[c].push(cur[c] / 32768); clip[c].push(hits[c] > 0 ? 1 : 0); cur[c] = 0; hits[c] = 0; } i = 0; };
  await ff.run(['-v', 'error', '-i', file, '-map', `0:a:${track}`, '-vn', '-f', 's16le', '-acodec', 'pcm_s16le', '-ac', String(ch), '-ar', String(rate), '-'], { signal, onData: (b) => {
    if (rest) { b = Buffer.concat([rest, b]); rest = null; }
    const fb = ch * 2, usable = b.length - (b.length % fb);
    if (usable < b.length) rest = Buffer.from(b.subarray(usable));
    const a = b.byteOffset % 2 ? new Int16Array(Uint8Array.prototype.slice.call(b, 0, usable).buffer) : new Int16Array(b.buffer, b.byteOffset, usable / 2);
    for (let k = 0; k < a.length; k += ch) {
      for (let c = 0; c < ch; c++) { let v = a[k + c]; if (v < 0) v = -v; if (v > cur[c]) cur[c] = v; if (v >= 32760) { if (++run[c] === LIM.picoSeguidos) hits[c]++; } else run[c] = 0; }
      if (++i >= n) flush();
    }
    total += a.length / ch; onSec?.(total / rate);
  } });
  if (i) flush();
  return { peak, clip, seconds: total / rate };
}

// media = o que o app já sabe do clip (fps, duração). Devolve { problems: [{ kind, at, end, text }], image, audio }.
async function analyze(file, media = {}, { signal, onProgress } = {}) {
  const problems = [], inf = await ff.info(file);
  const dur = media.durationSec || inf.durationSec || 0;
  const add = (kind, at, end, text) => problems.push({ kind, at: +at.toFixed(2), end: +end.toFixed(2), text });
  const hm = (s) => { s = Math.floor(s); return `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const isBraw = /\.braw$/i.test(file), hasVideo = !!inf.video && !isBraw;
  let image = isBraw ? 'BRAW: imagem não analisada' : inf.video ? 'analisada' : 'sem imagem', aud = 'sem trilha de som';
  if (inf.audio) {
    const a = await audio(file, inf.channels, inf.rate, { signal, onSec: (s) => onProgress?.(Math.min(1, s / (dur || 1)) * (hasVideo ? .3 : 1)) });
    const max = a.peak.map((p) => p.reduce((m, v) => v > m ? v : m, 0));
    const dead = max.map((m) => DB(m) < LIM.mudoDb);
    aud = `${inf.channels} canal(is), pico ${max.map((m) => DB(m) <= -120 ? 'mudo' : DB(m).toFixed(0) + ' dB').join(' / ')}`;
    if (dead.every(Boolean)) add('mudo', 0, a.seconds, 'sem som no clip inteiro');
    else {
      dead.forEach((d, c) => { if (d) add('canal', 0, a.seconds, `canal ${c + 1} sem som no clip inteiro`); });
      const quiet = a.peak[0].map((_, k) => a.peak.every((p) => DB(p[k]) < LIM.mudoDb));
      for (const [s, e] of runs(quiet, LIM.mudoSeg)) add('mudo', s, e, `sem som de ${hm(s)} a ${hm(e)} (${Math.round(e - s)} s)`);
      const top = Math.max(...max);
      if (DB(top) < LIM.baixoDb) add('baixo', 0, a.seconds, `som muito baixo (pico de ${DB(top).toFixed(0)} dB)`);
      a.clip.forEach((cl, c) => {
        const r = runs(cl, WIN, 2); if (!r.length) return;
        const list = r.slice(0, 5).map(([s]) => hm(s)).join(', ');
        add('estourado', r[0][0], r[r.length - 1][1], `som estourado no canal ${c + 1} em ${r.length} ponto(s): ${list}${r.length > 5 ? '…' : ''}`);
        problems[problems.length - 1].points = r.slice(0, 200).map(([s, e]) => [+s.toFixed(2), +e.toFixed(2)]);
      });
    }
    if (inf.video && dur > 2 && a.seconds > 1 && Math.abs(a.seconds - dur) > Math.max(1, dur * .1)) add('info', 0, 0, `a imagem tem ${hm(dur)} e o som ${hm(a.seconds)}: parece câmera lenta (off-speed), o som não acompanha a imagem`);
  } else if (inf.video) add('mudo', 0, dur, 'o arquivo não tem trilha de som');
  if (hasVideo) {
    const txt = await ff.run(['-i', file, '-map', '0:v:0', '-an', '-vf', `scale=320:-2,blackdetect=d=${LIM.pretoSeg}:pix_th=0.08,freezedetect=n=-60dB:d=${LIM.congeladoSeg}`, '-f', 'null', '-'], { signal, onTime: (s) => onProgress?.(.3 + Math.min(1, s / (dur || 1)) * .7) });
    const black = [...txt.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
    for (const [s, e] of black) add('preto', s, e, `imagem preta de ${hm(s)} a ${hm(e)} (${(e - s).toFixed(1)} s)`);
    const st = [...txt.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1]), en = [...txt.matchAll(/freeze_end: ([\d.]+)/g)].map((m) => +m[1]);
    st.forEach((s, k) => { const e = en[k] ?? dur; if (black.some(([a, b]) => s >= a - .2 && e <= b + .2)) return; add('congelado', s, e, `imagem parada de ${hm(s)} a ${hm(e)} (${Math.round(e - s)} s): congelou ou é plano fixo sem movimento`); });
  }
  return { problems: problems.sort((a, b) => a.at - b.at), image, audio: aud, at: new Date().toISOString() };
}
module.exports = { analyze, runs, LIM };
