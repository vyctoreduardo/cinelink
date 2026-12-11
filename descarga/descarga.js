// CineLink Descarga — copia os cartões das câmeras para 1, 2, 3 ou mais HDs, confere cada arquivo
// com xxHash64, grava ASC MHL e cruza os clips com o registro de REC do CineLink (logger do dia).
// Uso: node descarga.js   → abre em http://localhost:9922
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');
const { listFiles, hashFile, copyToMany } = require('./lib/copy');
const { probe, parseBmdName, fmtDur, VIDEO_EXT } = require('./lib/media');
const { writeMhl } = require('./lib/mhl');
const reg = require('./lib/registro');
const report = require('./lib/report');

const VERSION = '1.0';
const PORT = +process.env.PORT || 9922;
const PUB = path.join(__dirname, 'public');
const DATA = process.env.DESCARGA_DADOS || path.join(__dirname, 'dados');
const REPORTS = path.join(DATA, 'relatorios');
const PONTE_REG = path.join(__dirname, '..', 'ponte', 'registros');
fs.mkdirSync(REPORTS, { recursive: true });

// ---------- Dados persistentes ----------
const jread = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch { return d; } };
const jwrite = (f, v) => { const p = path.join(DATA, f); fs.writeFileSync(p + '.tmp', JSON.stringify(v, null, 1)); fs.renameSync(p + '.tmp', p); };
let config = { project: '', sheetUrl: '', sheetKey: '', dests: [], ...jread('config.json', {}) };
let offloads = jread('descargas.json', []);
let imported = jread('registro-importado.json', []);
const sheetCache = jread('registro-planilha.json', {});
let genProgress = null;
const saveOffloads = () => jwrite('descargas.json', offloads);

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const safe = (s) => String(s || '').replace(/[\/\\:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();

// ---------- Volumes (cartões e HDs) ----------
function volumeRoots() {
  if (process.env.DESCARGA_VOLUMES) return process.env.DESCARGA_VOLUMES.split(path.delimiter);
  if (process.platform === 'darwin') return ['/Volumes'];
  return [`/media/${os.userInfo().username}`, '/mnt'];
}
async function scanMedia(root, depth = 3) {
  let clips = 0, bytes = 0, first = null, n = 0;
  async function walk(dir, d) {
    let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (++n > 4000 || e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory() && d > 0 && !/^(ascmhl|System Volume Information|\$RECYCLE\.BIN)$/.test(e.name)) await walk(full, d - 1);
      else if (e.isFile() && VIDEO_EXT.has(path.extname(e.name).toLowerCase())) {
        clips++; try { bytes += (await fsp.stat(full)).size; } catch {}
        if (!first || e.name < first) first = e.name;
      }
    }
  }
  await walk(root, depth);
  return { clips, bytes, first };
}
async function listVolumes() {
  const out = [];
  for (const r of volumeRoots()) {
    let ents; try { ents = await fsp.readdir(r, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const p = path.join(r, e.name);
      if (e.isSymbolicLink() || !e.isDirectory() || e.name.startsWith('.')) continue;
      let st = null; try { st = await fsp.statfs(p); } catch {}
      const m = await scanMedia(p);
      const bmd = m.first ? parseBmdName(m.first) : {};
      out.push({ path: p, name: e.name, total: st ? st.blocks * st.bsize : 0, free: st ? st.bavail * st.bsize : 0, clips: m.clips, mediaBytes: m.bytes, reel: bmd.reel || '', camLetter: bmd.camLetter || '', isCard: m.clips > 0 });
    }
  }
  return out;
}

// ---------- Fila de descargas ----------
const queue = [];
let current = null;
const progress = { phase: 'parado', card: '', file: '', done: 0, total: 0, filesDone: 0, filesTotal: 0, speed: 0, eta: 0, errors: [], msg: '' };
const signal = { cancelled: false };

function cardFolder(destRoot, o) {
  return path.join(destRoot, safe(o.project) || 'Sem projeto', o.date, `CAM_${o.camLetter || 'X'}`, safe(o.card));
}

async function freeSpace(p) { try { const s = await fsp.statfs(p); return s.bavail * s.bsize; } catch { return Infinity; } }

// job: { kind: 'card', source, dests[], project, date, camLetter, card } | { kind: 'backup', offloadId, dests[] }
async function runJob(job) {
  signal.cancelled = false;
  const isBackup = job.kind === 'backup';
  let o;
  if (isBackup) {
    o = offloads.find((x) => x.id === job.offloadId);
    if (!o) throw new Error('Descarga não encontrada');
    const okDest = o.dests.find((d) => d.ok && fs.existsSync(d.folder));
    if (!okDest) throw new Error('Nenhuma cópia verificada desta descarga está conectada. Conecte o HD da primeira cópia.');
    job.source = okDest.folder;
  } else {
    const files = await listFiles(job.source);
    const firstClip = files.map((f) => path.basename(f.rel)).filter((n) => VIDEO_EXT.has(path.extname(n).toLowerCase())).sort()[0];
    const bmd = firstClip ? parseBmdName(firstClip) : {};
    const camLetter = (job.camLetter || bmd.camLetter || 'X').toUpperCase();
    const card = job.card || bmd.reel || path.basename(job.source);
    o = { id: `${Date.now()}`, kind: 'card', project: job.project || '', date: job.date || today(), camLetter, card, volume: path.basename(job.source), source: job.source,
      started: new Date().toISOString(), finished: null, status: 'copiando', dests: [], files: files.map((f) => ({ ...f, xxh64: null, copies: {} })) };
    offloads.push(o);
  }
  job.o = o;
  const targets = job.dests.map((root) => ({ root, folder: cardFolder(root, o), ok: false, verified: 0, errors: 0 }));
  for (const t of targets) {
    if (path.resolve(t.folder).startsWith(path.resolve(job.source) + path.sep) || path.resolve(t.root) === path.resolve(job.source)) throw new Error(`O destino ${t.root} está dentro do cartão.`);
  }
  const total = o.files.reduce((s, f) => s + f.size, 0);
  for (const t of targets) {
    const free = await freeSpace(t.root);
    if (free < total * 1.01) throw new Error(`Sem espaço em ${t.root}: precisa de ${report.gb(total)}, tem ${report.gb(free)} livres.`);
  }
  Object.assign(progress, { phase: isBackup ? 'backup' : 'copiando', card: o.card, done: 0, total: total * (1 + targets.length), filesDone: 0, filesTotal: o.files.length, errors: [], msg: '' });
  const t0 = Date.now();
  const tick = (n) => { progress.done += n; const s = (Date.now() - t0) / 1000; progress.speed = s > 0 ? progress.done / s : 0; progress.eta = progress.speed ? (progress.total - progress.done) / progress.speed : 0; };

  for (const f of o.files) {
    if (signal.cancelled) throw new Error('cancelado');
    progress.file = f.rel;
    const src = path.join(job.source, f.rel);
    const tg = targets.map((t) => ({ t, file: path.join(t.folder, f.rel) }));
    try {
      const toWrite = [], existing = [];
      for (const x of tg) {
        if (fs.existsSync(x.file)) {
          if (fs.statSync(x.file).size === f.size) existing.push(x);
          else { x.t.errors++; f.copies[x.t.folder] = 'conflito'; progress.errors.push(`${f.rel}: já existe um arquivo diferente em ${x.t.root} (não sobrescrevi)`); }
        } else toWrite.push(x);
      }
      const srcHash = toWrite.length ? await copyToMany(src, toWrite.map((x) => x.file), tick, signal) : await hashFile(src, tick, signal);
      if (f.xxh64 && f.xxh64 !== srcHash) throw new Error(`a origem mudou: hash ${srcHash}, esperado ${f.xxh64}`);
      f.xxh64 ||= srcHash; f.hashdate ||= new Date().toISOString();
      progress.phase = 'conferindo';
      await Promise.all([...toWrite, ...existing].map(async (x) => {
        const h = await hashFile(x.file, tick, signal);
        if (h === f.xxh64) { f.copies[x.t.folder] = 'ok'; x.t.verified++; } else { f.copies[x.t.folder] = 'erro'; x.t.errors++; progress.errors.push(`${f.rel}: hash diferente em ${x.t.root} (${h} ≠ ${f.xxh64})`); }
      }));
      progress.phase = isBackup ? 'backup' : 'copiando';
    } catch (e) {
      if (signal.cancelled) throw e;
      for (const x of tg) if (!f.copies[x.t.folder]) { f.copies[x.t.folder] = 'erro'; x.t.errors++; }
      progress.errors.push(`${f.rel}: ${e.message}`);
    }
    if (!isBackup && !f.media && VIDEO_EXT.has(path.extname(f.rel).toLowerCase())) f.media = probe(src);
    progress.filesDone++;
  }
  progress.phase = 'mhl'; progress.file = '';
  for (const t of targets) {
    t.ok = t.errors === 0 && t.verified === o.files.length;
    try { t.mhl = writeMhl(t.folder, o.files.filter((f) => f.copies[t.folder] === 'ok'), { version: VERSION }); } catch (e) { progress.errors.push(`MHL em ${t.root}: ${e.message}`); }
    o.dests = o.dests.filter((d) => d.folder !== t.folder).concat({ root: t.root, folder: t.folder, ok: t.ok, verified: t.verified, errors: t.errors, mhl: t.mhl, at: new Date().toISOString() });
  }
  o.finished = new Date().toISOString();
  o.status = o.dests.every((d) => d.ok) ? 'ok' : 'com erros';
  saveOffloads();
  return o;
}

async function pump() {
  if (current || !queue.length) return;
  current = queue.shift();
  try {
    const o = await runJob(current);
    progress.msg = o.status === 'ok' ? `${o.card}: ${o.files.length} arquivos copiados e conferidos em ${o.dests.length} destino(s).` : `${o.card}: terminou com ${progress.errors.length} erro(s).`;
    progress.lastStatus = o.status;
  } catch (e) {
    progress.msg = `${current.card || current.source || ''}: ${e.message === 'cancelado' ? 'cancelado' : 'erro: ' + e.message}`;
    progress.lastStatus = 'erro';
    const o = current.o;
    if (o && o.status === 'copiando') { o.status = e.message === 'cancelado' ? 'cancelado' : 'erro'; o.finished = new Date().toISOString(); saveOffloads(); }
  }
  progress.phase = 'parado'; progress.file = ''; current = null;
  pump();
}

// ---------- Logger do dia ----------
async function loadRegistry(project, warnings) {
  const all = new Map();
  for (const e of reg.fromPonteDir(PONTE_REG)) all.set(e.id, e);
  for (const e of imported) all.set(e.id, e);
  if (config.sheetUrl) {
    try {
      const tabs = project ? [project] : await reg.listSheets(config.sheetUrl, config.sheetKey);
      for (const t of tabs) {
        try { const rows = await reg.fromSheet(config.sheetUrl, t, config.sheetKey); sheetCache[t] = { at: new Date().toISOString(), rows }; jwrite('registro-planilha.json', sheetCache); rows.forEach((e) => all.set(e.id, e)); }
        catch (e) { if (!/aba não encontrada/.test(e.message)) throw e; warnings.push(`Google Planilhas: não existe a aba "${t}" (o nome do projeto precisa ser igual ao do CineLink).`); }
      }
    } catch (e) {
      // Sem internet no set: usa a última cópia baixada da planilha.
      const tabs = project ? [project] : Object.keys(sheetCache);
      const cached = tabs.filter((t) => sheetCache[t]);
      cached.forEach((t) => sheetCache[t].rows.forEach((x) => all.has(x.id) || all.set(x.id, x)));
      const why = /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT/.test(e.message + (e.cause?.code || '')) ? 'sem conexão com o Google' : e.message;
      warnings.push(`Google Planilhas: ${why}.` + (cached.length ? ` Usei a última cópia baixada (${new Date(sheetCache[cached[0]].at).toLocaleString('pt-BR')}).` : ''));
    }
  }
  return [...all.values()];
}

async function buildDay(date, project) {
  const warnings = [];
  const day = offloads.filter((o) => o.date === date && (!project || o.project === project) && o.status !== 'copiando');
  // Mesmo cartão descarregado mais de uma vez (backup, repetição): junta os destinos; vale o resultado mais recente de cada pasta.
  const byCard = new Map();
  for (const o of day) {
    const k = `${o.project}|${o.camLetter}|${o.card}`, prev = byCard.get(k);
    if (!prev) { byCard.set(k, { ...o, dests: [...o.dests], files: o.files.map((f) => ({ ...f, copies: { ...f.copies } })) }); continue; }
    const dests = new Map(prev.dests.map((d) => [d.folder, d])); o.dests.forEach((d) => dests.set(d.folder, d));
    const old = new Map(prev.files.map((f) => [f.rel, f]));
    byCard.set(k, { ...o, dests: [...dests.values()], files: o.files.map((f) => ({ ...old.get(f.rel), ...f, media: f.media || old.get(f.rel)?.media, copies: { ...old.get(f.rel)?.copies, ...f.copies } })) });
  }
  const cards = [...byCard.values()];
  for (const c of cards) c.status = c.dests.length && c.dests.every((d) => d.ok) ? 'ok' : 'com erros';
  const rows = [];
  for (const o of cards) {
    for (const f of o.files) {
      const ext = path.extname(f.rel).slice(1).toUpperCase(), name = path.basename(f.rel), isClip = VIDEO_EXT.has('.' + ext.toLowerCase());
      const bmd = parseBmdName(name), m = f.media || {};
      const copies = o.dests.filter((d) => f.copies?.[d.folder] === 'ok').length;
      rows.push({ id: `${o.id}:${f.rel}`, card: o.card, project: o.project, mtime: f.mtime, reel: bmd.reel || '', camLetter: bmd.camLetter || o.camLetter, name: name.replace(/\.[^.]+$/, ''), ext, rel: f.rel, isClip,
        size: f.size, sizeTxt: report.gb(f.size), xxh64: f.xxh64 || '', copies, verified: copies === o.dests.length && copies > 0 ? 'Sim' : 'Não',
        tcIn: m.tcIn || '', tcOut: m.tcOut || '', duration: fmtDur(m.durationSec), durationSec: m.durationSec || 0, fps: m.fps || '', codec: m.codec || '',
        res: m.width ? `${m.width}x${m.height}` : '', nameTime: bmd.hour != null ? { hour: bmd.hour, minute: bmd.minute } : null, startGuess: bmd.hour != null ? new Date(+o.date.slice(0, 4), bmd.month - 1, bmd.day, bmd.hour, bmd.minute).getTime() : null, date: o.date });
    }
  }
  const recs = (await loadRegistry(project, warnings)).filter((x) => (!x.dateIso || x.dateIso === date) && (!project || !x.project || x.project === project));
  const clips = rows.filter((r) => r.isClip);
  const { byClip, orphanRecs } = reg.match(clips, recs);
  for (const r of clips) {
    const m = byClip.get(r.id); if (!m) continue;
    const x = m.rec;
    Object.assign(r, { matchHow: x.conn === 'Arquivo' ? 'gerado do arquivo' : m.how, scene: x.scene, take: x.take, shot: x.shot, good: x.goodTake, recStart: x.start, iso: x.iso, shutter: x.shutter, wb: x.wb, iris: x.iris, onAir: x.onAir, operator: x.operator, note: x.note, recCodec: x.codec });
  }
  const dur = clips.reduce((s, r) => s + r.durationSec, 0);
  const totals = { clips: clips.length, files: rows.length, bytes: rows.reduce((s, r) => s + r.size, 0), duration: dur, durationTxt: fmtDur(dur), verified: rows.filter((r) => r.verified === 'Sim').length, matched: clips.filter((r) => r.matchHow).length, generated: clips.filter((r) => r.matchHow === 'gerado do arquivo').length, recs: recs.length };
  const cardsOut = cards.map((o) => ({ id: o.id, card: o.card, camLetter: o.camLetter, files: o.files.length, bytes: o.files.reduce((s, f) => s + f.size, 0), status: o.status, dests: o.dests.map((d) => ({ folder: d.folder, ok: d.ok, root: d.root })) }));
  const [y, mo, d] = date.split('-');
  return { project, date, dateBr: `${d}/${mo}/${y}`, host: os.hostname(), cards: cardsOut, rows, orphanRecs, totals, warnings };
}

async function makeReport(date, project) {
  const log = await buildDay(date, project);
  const base = `Descarga_${safe(project || 'Projeto').replace(/ /g, '_')}_${date}`;
  const pdf = path.join(REPORTS, base + '.pdf'), csv = path.join(REPORTS, base + '.csv');
  fs.writeFileSync(csv, report.toCsv(log));
  await report.toPdf(log, pdf);
  const copiedTo = [];
  const roots = new Set(log.cards.flatMap((c) => c.dests.map((d) => path.join(d.root, safe(project) || 'Sem projeto', date))));
  for (const r of roots) {
    try {
      if (!fs.existsSync(r)) continue;
      const dir = path.join(r, '_RELATORIOS'); fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(pdf, path.join(dir, base + '.pdf')); fs.copyFileSync(csv, path.join(dir, base + '.csv'));
      copiedTo.push(dir);
    } catch (e) { log.warnings.push(`Não salvei o relatório em ${r}: ${e.message}`); }
  }
  return { pdf: '/relatorios/' + encodeURIComponent(base + '.pdf'), csv: '/relatorios/' + encodeURIComponent(base + '.csv'), copiedTo, warnings: log.warnings };
}

// ---------- Mac: escolher pasta, ejetar, não dormir ----------
function chooseFolder() {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'darwin') return reject(new Error('Escolher pasta só funciona no Mac. Digite o caminho.'));
    execFile('osascript', ['-e', 'POSIX path of (choose folder with prompt "Escolha a pasta de destino da descarga")'], (err, out) => err ? reject(new Error('nenhuma pasta escolhida')) : resolve(out.trim().replace(/\/$/, '')));
  });
}
function eject(p) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'darwin') return reject(new Error('Ejetar só no Mac'));
    execFile('diskutil', ['eject', p], (err, out, se) => err ? reject(new Error(se || err.message)) : resolve(out.trim()));
  });
}
if (process.platform === 'darwin') { try { spawn('caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore', detached: true }).unref(); } catch {} }

// ---------- HTTP ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.pdf': 'application/pdf', '.csv': 'text/csv; charset=utf-8' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const body = (req) => new Promise((resolve) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 50e6) req.destroy(); }); req.on('end', () => resolve(b)); });

const routes = {
  'GET /api/info': async () => ({ version: VERSION, platform: process.platform, host: os.hostname(), today: today(), config, ponteReg: fs.existsSync(PONTE_REG), imported: imported.length }),
  'GET /api/volumes': async () => ({ volumes: await listVolumes() }),
  'POST /api/config': async (b) => { config = { ...config, ...b }; jwrite('config.json', config); return { config }; },
  'POST /api/escolher-pasta': async () => ({ path: await chooseFolder() }),
  'POST /api/ejetar': async (b) => ({ out: await eject(b.path) }),
  'POST /api/descarregar': async (b) => {
    if (!b.cards?.length) throw new Error('Escolha pelo menos um cartão.');
    if (!b.dests?.length) throw new Error('Escolha pelo menos um destino.');
    for (const d of b.dests) if (!fs.existsSync(d)) throw new Error(`Destino não encontrado: ${d}`);
    for (const c of b.cards) queue.push({ kind: 'card', source: c.path, camLetter: c.camLetter, card: c.card, dests: b.dests, project: b.project, date: b.date });
    pump(); return { queued: b.cards.length };
  },
  'POST /api/backup': async (b) => {
    if (!b.dests?.length) throw new Error('Escolha o HD do backup.');
    for (const id of b.ids || []) queue.push({ kind: 'backup', offloadId: id, dests: b.dests, card: offloads.find((o) => o.id === id)?.card });
    pump(); return { queued: (b.ids || []).length };
  },
  'POST /api/cancelar': async () => { queue.length = 0; signal.cancelled = true; return {}; },
  'GET /api/estado': async () => ({ progress, current: current && { card: current.card || path.basename(current.source || '') }, queue: queue.map((j) => j.card || path.basename(j.source || '')) }),
  'GET /api/descargas': async () => ({ offloads: offloads.slice().reverse().map((o) => ({ id: o.id, project: o.project, date: o.date, card: o.card, camLetter: o.camLetter, volume: o.volume, status: o.status, started: o.started, finished: o.finished, files: o.files.length, bytes: o.files.reduce((s, f) => s + f.size, 0), dests: o.dests })) }),
  'POST /api/abas': async () => ({ abas: config.sheetUrl ? await reg.listSheets(config.sheetUrl, config.sheetKey) : [] }),
  // Dia gravado sem o CineLink: cria o registro a partir dos próprios arquivos (do primeiro ao último REC)
  // e grava na aba do projeto, para bater depois com o que foi descarregado.
  'POST /api/gerar-registro': async (b) => {
    const date = b.date || today(), project = b.project || '';
    const day = await buildDay(date, project);
    const missing = day.rows.filter((r) => r.isClip && !r.matchHow);
    if (!missing.length) return { created: 0, sent: 0, errors: [] };
    const p2 = (n) => String(n).padStart(2, '0'), hms = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
    const recs = missing.sort((a, b) => a.name.localeCompare(b.name)).map((r) => {
      // O Mac guarda a hora em que a câmera fechou o arquivo (fim do REC); início = fim − duração.
      const end = new Date(r.mtime), start = new Date(end.getTime() - Math.round(r.durationSec || 0) * 1000);
      return { id: `arq-${r.name}`, camLabel: r.camLetter, camera: r.camLetter, clip: r.name, prefix: r.reel, tcIn: r.tcIn, tcOut: r.tcOut, duration: r.duration,
        date: `${p2(start.getDate())}/${p2(start.getMonth() + 1)}/${start.getFullYear()}`, start: hms(start), end: hms(end), reel: r.reel,
        fps: r.fps, codec: r.codec, res: r.res, note: 'Gerado dos arquivos do cartão (gravado sem o CineLink)', dateIso: date, startIso: start.toISOString(),
        project: r.project || project, conn: 'Arquivo' };
    });
    const m = new Map(imported.map((e) => [e.id, e])); recs.forEach((e) => m.set(e.id, e));
    imported = [...m.values()]; jwrite('registro-importado.json', imported);
    let sent = 0, errors = [];
    if (config.sheetUrl && b.enviar !== false) {
      const bySheet = new Map(); recs.forEach((e) => { const k = e.project || 'REC'; bySheet.set(k, [...(bySheet.get(k) || []), e]); });
      for (const [sh, rows] of bySheet) {
        const r = await reg.sendRows(config.sheetUrl, sh, rows, (d, t) => { genProgress = { done: sent + d, total: recs.length }; });
        sent += r.sent; errors = errors.concat(r.errors);
      }
      genProgress = null;
    }
    return { created: recs.length, sent, errors, sheet: !!config.sheetUrl };
  },
  'GET /api/gerar-progresso': async () => ({ progress: genProgress }),
  'POST /api/dia': async (b) => buildDay(b.date || today(), b.project || ''),
  'POST /api/relatorio': async (b) => makeReport(b.date || today(), b.project || ''),
  'POST /api/registro/importar': async (b) => {
    const rows = reg.fromCsv(b.csv || '');
    if (!rows.length) throw new Error('Não achei linhas no CSV.');
    const m = new Map(imported.map((e) => [e.id, e])); rows.forEach((e) => m.set(e.id, e));
    imported = [...m.values()]; jwrite('registro-importado.json', imported); return { added: rows.length, total: imported.length };
  },
  'POST /api/registro/limpar': async () => { imported = []; jwrite('registro-importado.json', imported); return {}; },
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const key = `${req.method} ${url.pathname}`;
  if (routes[key]) {
    if (req.headers.origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.origin)) return send(res, 403, { error: 'origem não permitida' });
    try { const b = req.method === 'POST' ? JSON.parse((await body(req)) || '{}') : {}; send(res, 200, await routes[key](b)); }
    catch (e) { send(res, 400, { error: e.message }); }
    return;
  }
  let p = decodeURIComponent(url.pathname), dir = PUB;
  if (p.startsWith('/relatorios/')) { dir = REPORTS; p = p.slice('/relatorios'.length); }
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(dir, p));
  if (!file.startsWith(dir + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  const h = { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' };
  if (dir === REPORTS) h['Content-Disposition'] = `attachment; filename="${path.basename(file)}"`;
  res.writeHead(200, h);
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`CineLink Descarga v${VERSION} em http://localhost:${PORT}`));
