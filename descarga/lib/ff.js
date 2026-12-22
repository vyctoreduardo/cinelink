// ffmpeg: acha o programa (vem junto no npm install; senão usa o do Mac) e roda com andamento, pausa e cancelar.
const fs = require('fs');
const { spawn, execFileSync } = require('child_process');

let found;
function bin() {
  if (found !== undefined) return found;
  const cand = [process.env.DESCARGA_FFMPEG];
  try { cand.push(require('ffmpeg-static')); } catch {}
  cand.push('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg');
  found = cand.find((p) => { if (!p || !fs.existsSync(p)) return false; try { execFileSync(p, ['-version'], { stdio: 'ignore', timeout: 20000 }); return true; } catch { return false; } }) || null;
  return found;
}
const need = () => { const b = bin(); if (!b) throw new Error('Falta o ffmpeg. Feche o VMS Log e abra de novo pelo “Abrir VMS Log (Mac)” com internet: ele instala sozinho.'); return b; };

// Roda o ffmpeg. onData recebe a saída binária; onTime recebe o segundo em que está. Devolve o texto do ffmpeg.
function run(args, { signal, onData, onTime, pipeTo } = {}) {
  const b = need();
  return new Promise((resolve, reject) => {
    if (signal?.cancelled) return reject(new Error('cancelado'));
    const c = spawn(b, ['-hide_banner', '-nostdin', ...args], { stdio: ['ignore', onData || pipeTo ? 'pipe' : 'ignore', 'pipe'] });
    signal?.children?.add(c);
    if (signal?.paused) c.kill('SIGSTOP');
    let err = '';
    if (onData) c.stdout.on('data', onData);
    if (pipeTo) c.stdout.pipe(pipeTo);
    c.stderr.on('data', (d) => {
      const t = d.toString(); err = (err + t).slice(-400000);
      const m = [...t.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)].pop();
      if (m && onTime) onTime(+m[1] * 3600 + +m[2] * 60 + +m[3]);
    });
    c.on('error', (e) => { signal?.children?.delete(c); reject(e); });
    c.on('close', (code) => {
      signal?.children?.delete(c);
      if (signal?.cancelled) return reject(new Error('cancelado'));
      if (code) { const last = err.trim().split(/[\r\n]+/).filter((l) => !/^frame=|^size=/.test(l)).slice(-2).join(' '); return reject(new Error(last || `ffmpeg saiu com ${code}`)); }
      resolve(err);
    });
  });
}
// O que o arquivo tem: canais e taxa do som; formato e tamanho da imagem.
async function info(file) {
  const b = need();
  const txt = await new Promise((res) => { const c = spawn(b, ['-hide_banner', '-nostdin', '-i', file], { stdio: ['ignore', 'ignore', 'pipe'] }); let s = ''; c.stderr.on('data', (d) => s += d); c.on('close', () => res(s)); c.on('error', () => res('')); });
  const a = /Stream #0:\d+[^\n]*?: Audio: ([^,\n]+), (\d+) Hz, ([^,\n]+)/.exec(txt), v = /Stream #0:\d+[^\n]*?: Video: ([^\n]+)/.exec(txt), d = /Duration: (\d+):(\d+):([\d.]+)/.exec(txt);
  const lay = a ? a[3].trim() : '';
  const channels = !a ? 0 : /^mono/.test(lay) ? 1 : /^stereo|^2 channels/.test(lay) ? 2 : +(/^(\d+) channels/.exec(lay)?.[1] || ({ '2.1': 3, '3.0': 3, quad: 4, '4.0': 4, '5.0': 5, '5.1': 6, '7.1': 8 }[lay.replace(/\(.*\)/, '')] || 2));
  return { audio: !!a, channels, rate: a ? +a[2] : 0, tracks: (txt.match(/: Audio: /g) || []).length, video: v ? v[1] : '', durationSec: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : 0 };
}
module.exports = { bin, run, info };
