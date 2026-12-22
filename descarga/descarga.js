// VMS Log — copia os cartões das câmeras para 1, 2, 3 ou mais HDs, confere cada arquivo
// com xxHash64, grava ASC MHL e cruza os clips com o registro de REC do VMSLink (logger do dia).
// Uso: node descarga.js   → abre em http://localhost:9922
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');
const { listFiles, hashFile, copyToMany, waitPause } = require('./lib/copy');
const { probe, clipStartMs, parseBmdName, fmtDur, mediaKindOf, damagedWhy, isMedia, KIND_LABEL, VIDEO_EXT } = require('./lib/media');
const { writeMhl } = require('./lib/mhl');
const reg = require('./lib/registro');
const report = require('./lib/report');
const dups = require('./lib/dups');
const agenda = require('./lib/agenda');

const VERSION = '3.0';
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
// App fechado (ou Mac desligou) no meio de uma cópia: a descarga fica "incompleta" e o Refazer termina o que falta.
for (const o of offloads.filter((x) => x.status === 'copiando')) {
  o.status = 'incompleto'; o.finished = o.finished || new Date().toISOString(); o.recovered = true;
  for (const d of o.dests || []) { for (const f of o.files) if (f.copies[d.folder] !== 'ok') f.copies[d.folder] = 'pendente'; d.verified = o.files.filter((f) => f.copies[d.folder] === 'ok').length; d.pending = o.files.length - d.verified; d.ok = !d.pending; }
}
let imported = jread('registro-importado.json', []);
const sheetCache = jread('registro-planilha.json', {});
let genProgress = null;
// Agenda por projeto: importada pelo app (dados/agenda.json) ou arquivo na pasta agendas/<projeto>.csv|json
let agendas = jread('agenda.json', {});
const AG_DIR = path.join(__dirname, 'agendas');
// Agendas online: quando um roteiro novo chega pelo chat, a agenda é publicada no GitHub (descarga/agendas/)
// e o app baixa sozinho (ao abrir, a cada 5 min e no botão Atualizar). Sem internet, usa a última cópia.
const AG_ONLINE = path.join(DATA, 'agendas-online');
fs.mkdirSync(AG_ONLINE, { recursive: true });
const agSync = { at: null, files: [], error: '', running: null };
async function syncAgendas(force) {
  if (agSync.running) return agSync.running;
  if (!force && agSync.at && Date.now() - Date.parse(agSync.at) < 5 * 60000) return agSync;
  const repo = config.agendaRepo || 'vyctoreduardo/cinelink', branch = config.agendaBranch || 'main';
  agSync.running = (async () => {
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/contents/descarga/agendas?ref=${encodeURIComponent(branch)}`, { headers: { 'User-Agent': 'cinelink-descarga', Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error(r.status === 404 ? 'pasta de agendas ainda não está no GitHub' : `GitHub respondeu ${r.status}`);
      const list = (await r.json()).filter((f) => f.type === 'file' && /\.(csv|json)$/i.test(f.name) && f.name !== 'index.json');
      const got = [];
      for (const f of list) {
        const local = path.join(AG_ONLINE, f.name);
        const shaFile = local + '.sha';
        if (fs.existsSync(local) && fs.existsSync(shaFile) && fs.readFileSync(shaFile, 'utf8') === f.sha) { got.push(f.name); continue; }
        const t = await (await fetch(f.download_url, { headers: { 'User-Agent': 'cinelink-descarga' } })).text();
        agenda.parse(t); // confere se lê antes de guardar
        fs.writeFileSync(local, t); fs.writeFileSync(shaFile, f.sha); got.push(f.name);
      }
      for (const old of fs.readdirSync(AG_ONLINE)) if (/\.(csv|json)$/i.test(old) && !got.includes(old)) { fs.rmSync(path.join(AG_ONLINE, old), { force: true }); fs.rmSync(path.join(AG_ONLINE, old + '.sha'), { force: true }); }
      Object.assign(agSync, { at: new Date().toISOString(), files: got, error: '' });
    } catch (e) { Object.assign(agSync, { at: new Date().toISOString(), error: /fetch failed|ENOTFOUND|ECONN/.test(e.message + (e.cause?.code || '')) ? 'sem internet, usando a última cópia' : e.message }); }
    agSync.running = null;
    return agSync;
  })();
  return agSync.running;
}
if (!process.env.DESCARGA_SEM_SYNC) { syncAgendas(true); setInterval(() => syncAgendas(), 5 * 60000).unref(); }
function agendaOf(project) {
  const out = [...(agendas[project] || [])];
  for (const dir of [AG_DIR, AG_ONLINE]) for (const ext of ['.csv', '.json']) {
    const f = path.join(dir, safe(project) + ext);
    if (fs.existsSync(f)) { try { out.push(...agenda.parse(fs.readFileSync(f, 'utf8'))); } catch {} }
  }
  // mesma linha vinda de dois lugares (pasta do app e GitHub) conta uma vez
  const seen = new Set();
  return out.filter((e) => { const k = JSON.stringify(e); if (seen.has(k)) return false; seen.add(k); return true; })
  .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}
const saveOffloads = () => jwrite('descargas.json', offloads);

// Nome de quem descarrega: o que for escrito no app, senão o nome do usuário do Mac.
const defaultOperator = (() => { try { return process.platform === 'darwin' ? require('child_process').execFileSync('id', ['-F'], { encoding: 'utf8' }).trim() : os.userInfo().username; } catch { return os.userInfo().username; } })();
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const safe = (s) => String(s || '').replace(/[\/\\:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();

// ---------- Volumes (cartões e HDs) ----------
function volumeRoots() {
  if (process.env.DESCARGA_VOLUMES) return process.env.DESCARGA_VOLUMES.split(path.delimiter);
  if (process.platform === 'darwin') return ['/Volumes'];
  return [`/media/${os.userInfo().username}`, '/mnt'];
}
async function scanMedia(root, depth = 3) {
  let clips = 0, bytes = 0, first = null, n = 0, audio = 0;
  const names = [];
  async function walk(dir, d) {
    let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (++n > 4000 || e.name.startsWith('.')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory() && d > 0 && !/^(ascmhl|Proxy|_DESTAQUES|_DAVINCI|_RELATORIOS|System Volume Information|\$RECYCLE\.BIN)$/.test(e.name)) await walk(full, d - 1);
      else if (e.isFile() && names.length < 300 && /\.(srt|lrf)$/i.test(e.name)) names.push(e.name);
      else if (e.isFile() && isMedia(e.name)) {
        clips++; if (!VIDEO_EXT.has(path.extname(e.name).toLowerCase())) audio++; if (names.length < 300) names.push(e.name); try { bytes += (await fsp.stat(full)).size; } catch {}
        if (!first || e.name < first) first = e.name;
      }
    }
  }
  await walk(root, depth);
  return { clips, audio, bytes, first, names };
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
      const mediaKind = m.clips ? mediaKindOf(m.names, e.name) : '';
      const bmd = m.first && mediaKind === 'camera' ? parseBmdName(m.first) : {};
      out.push({ mediaKind, path: p, name: e.name, total: st ? st.blocks * st.bsize : 0, free: st ? st.bavail * st.bsize : 0, clips: m.clips, mediaBytes: m.bytes, reel: bmd.reel || '', camLetter: bmd.camLetter || '', isCard: m.clips > 0 });
    }
  }
  return out;
}

// ---------- Fila de descargas ----------
const queue = [];
let current = null;
const progress = { phase: 'parado', seq: 0, card: '', file: '', done: 0, total: 0, filesDone: 0, filesTotal: 0, speed: 0, eta: 0, errors: [], notes: [], msg: '' };
const signal = { cancelled: false, paused: false, pausedMs: 0, children: new Set() };
// Conta o andamento (bytes, velocidade, tempo que falta) descontando o tempo em pausa.
function newTick() {
  const t0 = Date.now(), p0 = signal.pausedMs;
  return (n) => { progress.done += n; const sec = (Date.now() - t0 - (signal.pausedMs - p0)) / 1000; progress.speed = sec > 0 ? progress.done / sec : 0; progress.eta = progress.speed ? Math.max(0, progress.total - progress.done) / progress.speed : 0; };
}

// Pasta: HD/Projeto/Participante/Dia/CAM_A/A001 (participante vem da agenda; sem participante, o nível some).
// Drone e som: .../Dia/DRONE/<cartão> e .../Dia/AUDIO/<cartão>.
const slotOf = (o) => o.mediaKind === 'drone' ? 'DRONE' : o.mediaKind === 'audio' ? 'AUDIO' : `CAM_${o.camLetter || 'X'}`;
const camLabelOf = (o) => o.mediaKind === 'drone' || o.mediaKind === 'audio' ? KIND_LABEL[o.mediaKind] : o.camLetter;
// Modos de organização: o usuário escolhe como as pastas ficam. Partes vazias (ex.: sem participante) somem.
const LAYOUTS = {
  'pessoa-dia': { nome: 'Projeto › Pessoa › Dia › Câmera › Cartão', tpl: '{projeto}/{pessoa}/{data}/{midia}/{cartao}' },
  'dia-pessoa': { nome: 'Projeto › Dia › Pessoa › Câmera › Cartão', tpl: '{projeto}/{data}/{pessoa}/{midia}/{cartao}' },
  'dia': { nome: 'Projeto › Dia › Câmera › Cartão (sem pessoa)', tpl: '{projeto}/{data}/{midia}/{cartao}' },
  'camera': { nome: 'Projeto › Câmera › Dia › Cartão', tpl: '{projeto}/{midia}/{data}/{cartao}' },
  'pessoa-camera': { nome: 'Projeto › Pessoa › Câmera › Dia › Cartão', tpl: '{projeto}/{pessoa}/{midia}/{data}/{cartao}' },
};
const layoutTpl = (o) => o.layoutTpl || LAYOUTS[config.layout]?.tpl || (config.layout === 'custom' && config.layoutCustom) || LAYOUTS['pessoa-dia'].tpl;
function checkTpl(tpl) {
  const t = String(tpl || '');
  if (!/\{cartao\}/.test(t)) throw new Error('O modelo precisa ter {cartao} (senão dois cartões cairiam na mesma pasta).');
  const bad = [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((k) => !['projeto', 'pessoa', 'data', 'midia', 'cartao', 'ano', 'mes'].includes(k));
  if (bad.length) throw new Error(`Palavra desconhecida no modelo: {${bad[0]}}. Use {projeto} {pessoa} {data} {ano} {mes} {midia} {cartao}.`);
  return t;
}
function cardFolder(destRoot, o, tpl = layoutTpl(o)) {
  const v = { projeto: safe(o.project) || 'Sem projeto', pessoa: safe(o.participant), data: o.date, ano: (o.date || '').slice(0, 4), mes: (o.date || '').slice(0, 7), midia: slotOf(o), cartao: safe(o.card) };
  const parts = tpl.split('/').map((seg) => safe(seg.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? ''))).filter(Boolean);
  return path.join(destRoot, ...parts);
}

async function freeSpace(p) { try { const s = await fsp.statfs(p); return s.bavail * s.bsize; } catch { return Infinity; } }

// Dois cartões diferentes com o mesmo nome (ex.: duas câmeras com ID "A", ou rolo reiniciado) não podem cair na mesma pasta.
// Se a pasta A001 já tem um arquivo com o mesmo nome e outro tamanho, ou com o mesmo tamanho e outro xxHash, usa A001_2, A001_3…
async function pickCardFolder(o, dests, source) {
  const base = o.card;
  const prevHash = (card, rel) => {
    for (const x of offloads) if (x !== o && x.project === o.project && x.date === o.date && slotOf(x) === slotOf(o) && x.card === card) { const g = x.files.find((f) => f.rel === rel); if (g?.xxh64) return g; }
    return null;
  };
  async function collides(card) {
    let checked = 0;
    for (const f of o.files) {
      const sizes = dests.map((root) => { try { return fs.statSync(path.join(cardFolder(root, { ...o, card }), f.rel)).size; } catch { return null; } }).filter((x) => x != null);
      const prev = prevHash(card, f.rel);
      if (sizes.some((sz) => sz !== f.size) || (prev && prev.size !== f.size)) return `“${f.rel}” já existe lá com outro tamanho`;
      // mesmo nome e mesmo tamanho: confere os bits de alguns arquivos pelo xxHash antes de decidir
      if ((sizes.length || prev) && prev && checked < 3) {
        checked++;
        progress.file = `conferindo se ${f.rel} é o mesmo arquivo…`;
        const h = await hashFile(path.join(source, f.rel), null, signal);
        if (h !== prev.xxh64) return `“${f.rel}” tem o mesmo nome e tamanho, mas o conteúdo é outro (xxHash ${h} ≠ ${prev.xxh64})`;
      }
    }
    return null;
  }
  let why0 = '';
  for (let n = 1; n < 100; n++) {
    const card = n === 1 ? base : `${base}_${n}`;
    const why = await collides(card);
    if (!why) { if (n > 1) { o.card = card; progress.notes.push(`${base}: já existe outro cartão com esse nome (${why0}). Este foi para a pasta ${card}.`); } return; }
    if (n === 1) why0 = why;
  }
}

// Um HD/SSD/cartão some no meio da cópia (desplugado): o caminho raiz deixa de existir.
// Também confere o "dev" (o disco): no Mac, se o HD sai, /Volumes/HD vira uma pasta comum no disco interno
// caso alguém crie algo ali; nunca gravar nesse lugar.
const devs = new Map();
const markDev = (p) => { try { devs.set(p, fs.statSync(p).dev); } catch {} };
const gone = (p) => { try { const d = fs.statSync(p).dev; return devs.has(p) && devs.get(p) !== d; } catch { return true; } };
const isDiskErr = (e) => /EIO|ENXIO|ENOENT|ENODEV|EROFS|ENOTCONN|ESTALE|EBADF|ECANCELED/.test(e?.code || e?.message || '');
const RETRIES = 3;
// Este app já gravou esse arquivo nessa pasta antes (outra descarga do mesmo cartão)? Então é cópia nossa e pode ser refeita.
const wroteBefore = (o, folder, rel) => offloads.some((x) => x !== o && x.files.some((g) => g.rel === rel && g.copies?.[folder] !== undefined));

// Só o que ainda não tenho: antes de copiar, revisa todos os arquivos do cartão.
// Um arquivo com o mesmo nome e tamanho de outro já descarregado neste projeto (em qualquer dia), com cópia conferida
// em TODOS os destinos escolhidos, é lido de novo no cartão e nos HDs ao mesmo tempo: se o xxHash64 dos dois bate com o
// registrado, já tenho e não copio. Arquivo sem par (nome+tamanho) é novo com certeza e não precisa ser lido duas vezes.
async function alreadyHave(o, job) {
  const known = new Map();
  for (const x of offloads) {
    if (x === o || x.project !== o.project) continue;
    for (const g of x.files) {
      if (!g.xxh64) continue;
      const k = `${path.basename(g.rel)}|${g.size}`;
      for (const d of x.dests) if (g.copies?.[d.folder] === 'ok') known.set(k, [...(known.get(k) || []), { root: d.root, file: path.join(d.folder, g.rel), xxh64: g.xxh64, date: x.date, card: x.card, id: x.id }]);
    }
  }
  const cand = [];
  for (const f of o.files) {
    const list = (known.get(`${path.basename(f.rel)}|${f.size}`) || []).filter((c) => { try { return fs.statSync(c.file).size === f.size; } catch { return false; } });
    // uma cópia em cada destino escolhido, todas com o mesmo hash registrado
    const per = job.dests.map((root) => list.find((c) => path.resolve(c.root) === path.resolve(root)));
    if (per.every(Boolean) && per.every((c) => c.xxh64 === per[0].xxh64)) cand.push({ f, per });
  }
  o.skipped = [];
  if (!cand.length) return;
  Object.assign(progress, { phase: 'revisando', card: o.card, done: 0, total: cand.reduce((s, c) => s + c.f.size * (1 + c.per.length), 0), filesDone: 0, filesTotal: cand.length, msg: '' });
  const tick = newTick();
  const drop = new Set();
  for (const { f, per } of cand) {
    if (signal.cancelled) throw new Error('cancelado');
    progress.file = `revisando ${f.rel}`;
    let hs;
    try { hs = await Promise.all([hashFile(path.join(job.source, f.rel), tick, signal), ...per.map((c) => hashFile(c.file, tick, signal).catch(() => 'ilegível'))]); }
    catch (e) { if (signal.cancelled) throw e; if (gone(job.source)) throw new Error(`o cartão ${o.volume} foi removido`); progress.filesDone++; continue; }
    const [card, ...copies] = hs;
    if (card === per[0].xxh64 && copies.every((h) => h === card)) {
      drop.add(f); o.skipped.push({ rel: f.rel, size: f.size, xxh64: card, where: per.map((c) => `${c.date} ${c.card}`)[0], de: per[0].id });
    } else if (card === per[0].xxh64) {
      progress.notes.push(`${f.rel}: a cópia antiga em ${per.filter((c, i) => copies[i] !== card).map((c) => c.root).join(', ')} está estragada (xxHash diferente). Vou copiar de novo.`);
      f.xxh64 = card;
    } else f.xxh64 = card; // mesmo nome e tamanho, conteúdo diferente: é outro arquivo
    progress.filesDone++;
  }
  o.files = o.files.filter((f) => !drop.has(f));
  if (o.skipped.length) progress.notes.push(`${o.skipped.length} arquivo(s) você já tinha (mesmo xxHash64 no cartão e no HD, descarregados em ${[...new Set(o.skipped.map((x) => x.where))].join(', ')}). Não copiei de novo.`);
}

// job: { kind: 'card', source, dests[], project, date, camLetter, card }
//    | { kind: 'backup', offloadId, dests[] }        cópia extra a partir de uma cópia conferida
//    | { kind: 'refazer', offloadId }                 refaz só o que não passou (HD desplugado, arquivo corrompido)
async function runJob(job) {
  progress.notes = []; progress.errors = []; progress.filesDone = 0; progress.filesTotal = 0; progress.done = 0; progress.card = job.card || path.basename(job.source || '');
  const missing = (job.dests || []).filter((d) => !fs.existsSync(d));
  if (missing.length) throw new Error(`Destino desconectado: ${missing.join(', ')}`);
  let o, dests;
  if (job.kind === 'card') {
    const files = await listFiles(job.source);
    if (!files.length) throw new Error('O cartão está vazio.');
    const mediaKind = ['camera', 'drone', 'audio'].includes(job.mediaKind) ? job.mediaKind : mediaKindOf(files.map((f) => f.rel), path.basename(job.source));
    const firstClip = files.map((f) => path.basename(f.rel)).filter((n) => VIDEO_EXT.has(path.extname(n).toLowerCase())).sort()[0];
    const bmd = firstClip && mediaKind === 'camera' ? parseBmdName(firstClip) : {};
    const camLetter = mediaKind === 'camera' ? (job.camLetter || bmd.camLetter || 'X').toUpperCase() : '';
    const card = safe(job.card) || bmd.reel || safe(path.basename(job.source)) || 'CARTAO';
    o = { id: `${Date.now()}`, kind: 'card', mediaKind, project: job.project || '', date: job.date || today(), operator: job.operator || config.operator || defaultOperator, camLetter, card, volume: path.basename(job.source), source: job.source,
      layoutTpl: layoutTpl({}), started: new Date().toISOString(), finished: null, status: 'copiando', dests: [], files: files.map((f) => ({ ...f, xxh64: null, copies: {} })) };
    // Participante pela agenda: o que mais aparece na hora de cada clip do cartão
    const clipTimes = o.files.filter((f) => isMedia(f.rel)).map((f) => new Date(clipStartMs(path.basename(f.rel), f.mtime, probe(path.join(job.source, f.rel)))));
    if (mediaKind !== 'camera') progress.notes.push(`Cartão de ${mediaKind === 'drone' ? 'drone' : 'som'}: vai para a pasta ${slotOf(o)}`);
    if (typeof job.participant === 'string') { o.participant = job.participant.trim(); o.participantManual = true; }
    else o.participant = agenda.participantOf(agendaOf(o.project), o.date, clipTimes);
    if (o.participant) progress.notes.push(`Participante ${o.participantManual ? 'escolhido' : 'pela agenda'}: ${o.participant}`);
    job.res = o;
    await alreadyHave(o, job);
    if (!o.files.length) return o;
    offloads.push(o);
    job.o = o;
    await pickCardFolder(o, job.dests, job.source);
    dests = job.dests;
  } else {
    o = offloads.find((x) => x.id === job.offloadId);
    if (!o) throw new Error('Descarga não encontrada');
    job.o = o;
    dests = job.kind === 'backup' ? job.dests : o.dests.filter((d) => o.files.some((f) => f.copies[d.folder] !== 'ok')).map((d) => d.root);
    if (!dests.length) return o;
    const off = dests.filter(gone);
    if (off.length) throw new Error(`Conecte ${off.join(', ')} e tente de novo.`);
  }
  dests.forEach(markDev); if (o.source) markDev(o.source);
  const targets = dests.map((root) => {
    const prev = o.dests.find((d) => d.root === root);
    return { root, folder: prev?.folder || cardFolder(root, o), gone: false };
  });
  // Sobras de uma cópia interrompida (app fechado, Mac desligou): arquivos .cinelink-part são nossos e podem ir embora.
  for (const t of targets) await removeParts(t.folder);
  if (job.kind === 'card') { o.dests = targets.map((t) => ({ root: t.root, folder: t.folder, ok: false, verified: 0, pending: o.files.length })); saveOffloads(); }
  for (const t of targets) {
    if (o.source && (path.resolve(t.folder).startsWith(path.resolve(o.source) + path.sep) || path.resolve(t.root) === path.resolve(o.source))) throw new Error(`O destino ${t.root} está dentro do cartão.`);
  }
  // Só o que falta: cada arquivo vai para os destinos onde ainda não está conferido.
  const plan = o.files.map((f) => ({ f, tg: targets.filter((t) => f.copies[t.folder] !== 'ok') })).filter((x) => x.tg.length);
  for (const t of targets) {
    const need = plan.filter((x) => x.tg.includes(t)).reduce((s, x) => s + x.f.size, 0);
    const free = await freeSpace(t.root);
    if (free < need * 1.01) throw new Error(`Sem espaço em ${t.root}: precisa de ${report.gb(need)}, tem ${report.gb(free)} livres.`);
  }
  const phase0 = { card: 'copiando', backup: 'backup', refazer: 'refazendo' }[job.kind];
  Object.assign(progress, { phase: phase0, card: o.card, done: 0, total: plan.reduce((s, x) => s + x.f.size * (1 + x.tg.length), 0), filesDone: 0, filesTotal: plan.length, msg: '' });
  const tick = newTick();

  // De onde ler cada arquivo: o cartão (se ainda estiver ligado e for o mesmo arquivo) ou uma cópia já conferida.
  const sourceOf = (f) => {
    if (o.source && job.kind !== 'backup') { const p = path.join(o.source, f.rel); try { if (fs.statSync(p).size === f.size) return { file: p, card: true }; } catch {} }
    for (const d of o.dests) if (f.copies[d.folder] === 'ok') { const p = path.join(d.folder, f.rel); try { if (fs.statSync(p).size === f.size) return { file: p, card: false }; } catch {} }
    return null;
  };

  for (const { f, tg } of plan) {
    if (signal.cancelled) throw new Error('cancelado');
    progress.file = f.rel;
    const src = sourceOf(f);
    if (!src) {
      if (o.source && gone(o.source)) throw new Error(`o cartão ${o.volume} foi removido`);
      for (const t of tg) f.copies[t.folder] = 'pendente';
      progress.errors.push(`${f.rel}: não achei a origem (coloque o cartão ${o.volume} de novo)`); progress.filesDone++; continue;
    }
    for (const t of tg) if (!t.gone && gone(t.root)) { t.gone = true; progress.errors.push(`${t.root} foi desconectado. Reconecte e toque em “Refazer o que falta”.`); }
    let pending = tg.filter((t) => !t.gone);
    for (const t of tg) if (t.gone) f.copies[t.folder] = 'pendente';
    for (let attempt = 1; attempt <= RETRIES && pending.length; attempt++) {
      if (attempt > 1) progress.notes.push(`${f.rel}: tentativa ${attempt} de ${RETRIES}`);
      const toWrite = [], existing = [];
      for (const t of pending) {
        const file = path.join(t.folder, f.rel);
        let st = null; try { st = fs.statSync(file); } catch {}
        // Arquivo já lá: se foi este app que gravou e deu erro, apaga e refaz; se é de outra origem, não mexe.
        if (st && (f.copies[t.folder] === 'erro' || f.copies[t.folder] === 'pendente' || st.size !== f.size) && f.copies[t.folder] !== undefined) { try { fs.unlinkSync(file); st = null; } catch {} }
        if (st && st.size !== f.size) { f.copies[t.folder] = 'conflito'; progress.errors.push(`${f.rel}: já existe em ${t.root} um arquivo com o mesmo nome e outro tamanho (não sobrescrevi)`); continue; }
        (st ? existing : toWrite).push({ t, file });
      }
      if (!toWrite.length && !existing.length) break;
      let srcHash;
      try {
        srcHash = toWrite.length ? await copyToMany(src.file, toWrite.map((x) => x.file), tick, signal) : await hashFile(src.file, tick, signal);
      } catch (e) {
        if (signal.cancelled) throw e;
        if (src.card && gone(o.source)) throw new Error(`o cartão ${o.volume} foi removido no meio da cópia`);
        for (const x of toWrite) if (!x.t.gone && gone(x.t.root)) { x.t.gone = true; f.copies[x.t.folder] = 'pendente'; progress.errors.push(`${x.t.root} foi desconectado. Reconecte e toque em “Refazer o que falta”.`); }
        pending = pending.filter((t) => !t.gone);
        if (attempt === RETRIES) { for (const t of pending) f.copies[t.folder] = 'erro'; progress.errors.push(`${f.rel}: ${isDiskErr(e) && src.card ? 'erro de leitura no cartão, o arquivo pode estar danificado no cartão' : e.message}`); }
        continue;
      }
      if (f.xxh64 && f.xxh64 !== srcHash) {
        // A origem leu diferente do que leu antes: leitor/cartão instável ou cópia de origem corrompida.
        progress.errors.push(`${f.rel}: a leitura da origem deu outro xxHash (${srcHash} ≠ ${f.xxh64}); ${src.card ? 'o cartão ou o leitor estão instáveis' : 'a cópia usada como origem está corrompida'}`);
        for (const x of toWrite) { try { fs.unlinkSync(x.file); } catch {} }
        if (attempt === RETRIES) for (const t of pending) f.copies[t.folder] = 'erro';
        continue;
      }
      f.xxh64 ||= srcHash; f.hashdate ||= new Date().toISOString();
      progress.phase = 'conferindo';
      const failed = [];
      await Promise.all([...toWrite, ...existing].map(async (x) => {
        let h;
        try { h = await hashFile(x.file, tick, signal); }
        catch (e) { if (gone(x.t.root)) { const was = x.t.gone; x.t.gone = true; f.copies[x.t.folder] = 'pendente'; if (!was) progress.errors.push(`${x.t.root} foi desconectado. Reconecte e toque em “Refazer o que falta”.`); return; } h = 'ilegível'; }
        if (h === f.xxh64) { f.copies[x.t.folder] = 'ok'; return; }
        if (existing.includes(x) && f.copies[x.t.folder] === undefined && !wroteBefore(o, x.t.folder, f.rel)) { f.copies[x.t.folder] = 'conflito'; progress.errors.push(`${f.rel}: já existia em ${x.t.root} um arquivo com o mesmo nome e tamanho, mas com outro conteúdo (xxHash ${h} ≠ ${f.xxh64}). Não sobrescrevi.`); return; }
        // Cópia corrompida: apaga e refaz na próxima tentativa.
        f.copies[x.t.folder] = 'erro'; failed.push(x.t); f.retries = (f.retries || 0) + 1;
        progress.notes.push(`${f.rel}: a cópia em ${x.t.root} saiu corrompida (xxHash ${h} ≠ ${f.xxh64}); refazendo`);
        try { fs.unlinkSync(x.file); } catch {}
      }));
      progress.phase = phase0;
      pending = failed.filter((t) => !t.gone);
      if (pending.length && attempt === RETRIES) progress.errors.push(`${f.rel}: continua corrompido em ${pending.map((t) => t.root).join(', ')} depois de ${RETRIES} tentativas. Verifique esse HD.`);
    }
    // Integridade do clip: um .mov/.braw/.mp4/.wav sem cabeçalho é gravação interrompida (bateria, cartão cheio) ou arquivo danificado.
    if (isMedia(f.rel) && (!f.media || job.kind === 'card')) {
      const m = probe(src.file);
      f.media = m;
      f.damaged = damagedWhy(m, f.rel) || null;
      if (f.damaged && job.kind === 'card') progress.errors.push(`${f.rel}: ${f.damaged}. A cópia é idêntica ao cartão, mas o clip pode não abrir.`);
    }
    progress.filesDone++;
    progress.recent = [{ rel: f.rel, ok: tg.every((t) => f.copies[t.folder] === 'ok'), size: f.size }, ...(progress.recent || [])].slice(0, 6);
    saveOffloads();
  }
  progress.phase = 'mhl'; progress.file = '';
  for (const t of targets) {
    if (gone(t.root)) t.gone = true;
    const verified = o.files.filter((f) => f.copies[t.folder] === 'ok').length;
    const d = { root: t.root, folder: t.folder, ok: verified === o.files.length, verified, pending: o.files.length - verified, gone: t.gone, at: new Date().toISOString() };
    if (!t.gone) { try { d.mhl = writeMhl(t.folder, o.files.filter((f) => f.copies[t.folder] === 'ok'), { version: VERSION }); } catch (e) { progress.errors.push(`MHL em ${t.root}: ${e.message}`); } }
    o.dests = o.dests.filter((x) => x.folder !== t.folder).concat(d);
  }
  o.finished = new Date().toISOString();
  o.status = o.dests.every((d) => d.ok) ? 'ok' : o.dests.some((d) => d.gone || o.files.some((f) => f.copies[d.folder] === 'pendente')) ? 'incompleto' : 'com erros';
  saveOffloads();
  for (const d of o.dests.filter((x) => x.gone)) progress.notes.push(`${d.root} foi desconectado: ${d.pending} arquivo(s) não passaram para ele. Reconecte e toque em “Refazer o que falta”.`);
  // Duplicados deste cartão contra todos os cartões do projeto
  const mine = new Set(o.files.map((f) => `${o.project}|${slotOf(o)}|${o.card}|${f.rel}`));
  for (const g of dups.findDuplicates(dups.itemsFromOffloads(offloads.filter((x) => x.project === o.project)))) {
    if (!g.items.some((it) => mine.has(it.key))) continue;
    progress.notes.push(g.kind === 'idêntico'
      ? `Duplicado idêntico (mesmo xxHash): ${g.items.map((it) => `${it.card}/${it.rel}`).join(' = ')}`
      : `Mesmo nome, conteúdo diferente: ${g.items.map((it) => `${it.card}/${it.rel} (${report.gb(it.size)}, ${it.xxh64 || '?'})`).join(' ≠ ')}`);
  }
  return o;
}

async function removeParts(dir) {
  let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && e.name !== 'ascmhl') await removeParts(p);
    else if (e.isFile() && e.name.endsWith('.cinelink-part')) { try { await fsp.unlink(p); progress.notes.push(`Apaguei uma sobra de cópia interrompida: ${e.name}`); } catch {} }
  }
}
// Guarda no histórico o que aconteceu em cada etapa (para o relatório): tempo, velocidade, erros e avisos.
function logRun(o, job, t0, status) {
  if (!o) return;
  const sec = Math.max(0.001, (Date.now() - t0) / 1000);
  o.runs = [...(o.runs || []), { kind: job.kind, at: new Date().toISOString(), status, seconds: +sec.toFixed(1), bytes: progress.done, speed: Math.round(progress.done / sec), files: progress.filesDone, errors: progress.errors.slice(0, 50), notes: progress.notes.slice(0, 50) }].slice(-20);
  saveOffloads();
}
async function autoReport(o) {
  if (!o || config.autoReport === false) return;
  progress.phase = 'relatorio'; progress.file = 'gerando o relatório do dia (PDF + CSV) e salvando nos HDs…';
  try { progress.lastReport = await makeReport(o.date, o.project); } catch (e) { progress.notes.push(`Relatório automático: ${e.message}`); }
}

async function pump() {
  if (current || !queue.length) return;
  current = queue.shift();
  const t0 = Date.now();
  signal.cancelled = false; signal.paused = false; signal.pausedMs = 0;
  progress.lastReport = null; progress.recent = []; progress.label = ''; progress.result = null; progress.steps = null; progress.lastTask = '';
  if (current.kind === 'tarefa') return runTask(current, t0);
  try {
    const o = await runJob(current);
    if (current.kind === 'card' && !o.files.length) {
      progress.msg = `${o.card}: nada novo. Os ${o.skipped?.length || 0} arquivos deste cartão você já tinha (conferido pelo xxHash64).`;
      progress.lastStatus = 'ok'; progress.lastId = null; progress.phase = 'parado'; progress.seq++; progress.file = '';
      batch.push({ card: o.card, ok: true, msg: progress.msg, files: 0 }); await afterCard(current, o); current = null; if (!queue.length) notifyBatch(); return pump();
    }
    const pend = o.dests.reduce((s, d) => s + (d.pending || 0), 0);
    const skip = o.skipped?.length ? ` ${o.skipped.length} já estavam no HD e foram pulados.` : '';
    progress.msg = o.status === 'ok' ? `${o.card}: ${o.files.length} arquivo(s) novo(s) copiados e conferidos em ${o.dests.length} destino(s).${skip}`
      : o.status === 'incompleto' ? `${o.card}: faltam ${pend} cópia(s). Reconecte o que foi desligado e toque em “Refazer o que falta”.`
      : `${o.card}: terminou com ${progress.errors.length} erro(s).`;
    progress.lastStatus = o.status; progress.lastId = o.id;
    logRun(o, current, t0, o.status);
    await autoReport(o);
    await afterCard(current, o);
  } catch (e) {
    const o = current.o;
    progress.msg = `${current.card || o?.card || current.source || ''}: ${e.message === 'cancelado' ? 'cancelado' : 'parou: ' + e.message}` + (o ? '. O que já foi conferido está salvo; toque em “Refazer o que falta” para continuar.' : '');
    progress.lastStatus = 'erro'; progress.lastId = o?.id;
    if (o) {
      for (const f of o.files) for (const d of dests0(o, current)) if (f.copies[d] === undefined) f.copies[d] = 'pendente';
      if (current.kind === 'card' && !o.dests.length) o.dests = (current.dests || []).map((root) => ({ root, folder: cardFolder(root, o), ok: false, pending: o.files.length }));
      for (const d of o.dests) { d.verified = o.files.filter((f) => f.copies[d.folder] === 'ok').length; d.pending = o.files.length - d.verified; d.ok = d.pending === 0; }
      o.status = e.message === 'cancelado' ? 'cancelado' : 'incompleto'; o.finished = new Date().toISOString(); saveOffloads();
      logRun(o, current, t0, o.status);
      await autoReport(o);
    }
  }
  progress.phase = 'parado'; progress.seq++; progress.file = '';
  batch.push({ card: current.o?.card || current.card || path.basename(current.source || ''), ok: progress.lastStatus === 'ok', msg: progress.msg, files: current.o?.files?.length || 0, errors: progress.errors.length });
  if (progress.lastStatus !== 'ok' && queue.length) notify({ title: 'VMS Log: problema na descarga', body: progress.msg, ok: false });
  current = null;
  if (!queue.length) notifyBatch();
  pump();
}

// Tarefas que não são cópia (fiscal, proxies, reconferir, transcrever, fluxo do dia): usam a mesma fila, um por vez, com o mesmo andamento e cancelar.
// fn(t) devolve { msg, ok, result }. Nada disso entra na fila sem o clique da pessoa.
async function runTask(job, t0) {
  Object.assign(progress, { phase: 'tarefa', label: job.label || 'Trabalhando', card: job.title, file: '', done: 0, total: 0, filesDone: 0, filesTotal: 0, speed: 0, eta: 0, errors: [], notes: [], msg: '' });
  try {
    const r = (await job.fn({ progress, signal, newTick, wait: () => waitPause(signal), check: () => { if (signal.cancelled) throw new Error('cancelado'); } })) || {};
    Object.assign(progress, { msg: r.msg || `${job.title}: pronto.`, lastStatus: r.ok === false ? 'com erros' : 'ok', result: r.result || null });
  } catch (e) { Object.assign(progress, { msg: `${job.title}: ${e.message === 'cancelado' || signal.cancelled ? 'cancelado' : 'parou: ' + e.message}`, lastStatus: 'erro' }); }
  progress.lastId = null; progress.phase = 'parado'; progress.seq++; progress.file = ''; progress.lastTask = job.name || 'tarefa';
  if (job.aviso !== false && !signal.cancelled && (job.aviso || Date.now() - t0 > 60000)) notify({ title: `VMS Log: ${job.title}`, body: progress.msg, ok: progress.lastStatus === 'ok', voice: progress.lastStatus === 'ok' ? `${job.voz || job.title}. Terminado.` : `Atenção. ${job.voz || job.title} terminou com problema.` });
  current = null; if (!queue.length) notifyBatch(); pump();
}
function enqueueTask(job) { queue.push({ kind: 'tarefa', ...job, card: job.title }); pump(); return { queued: 1, title: job.title }; }
// Cartão de um fluxo (“Dia pronto” ou opções marcadas ao clicar): guarda o resultado e ejeta, se a pessoa marcou.
async function afterCard(job, o) {
  if (!job.flow || job.kind !== 'card') return;
  const ok = !o.files.length || o.status === 'ok';
  job.flow.cards.push({ id: o.files.length ? o.id : null, ok, card: o.card, skippedFrom: [...new Set((o.skipped || []).map((x) => x.de).filter(Boolean))] });
  if (!job.flow.steps.ejetar) return;
  if (!ok) { job.flow.log.push({ passo: `Ejetar ${o.volume}`, ok: false, msg: 'não ejetei: a cópia não terminou bem' }); return; }
  try { await eject(job.source); job.flow.log.push({ passo: `Ejetar ${o.volume}`, ok: true, msg: 'ejetado depois de conferido' }); }
  catch (e) { job.flow.log.push({ passo: `Ejetar ${o.volume}`, ok: false, msg: e.message }); }
}

// ---------- Avisos quando termina ----------
// Notificação do Mac (com som), voz, celular/relógio pela ponte do VMSLink e celular pelo app ntfy (opcional).
const batch = [];
function notifyBatch() {
  if (!batch.length) return;
  const list = batch.splice(0), bad = list.filter((x) => !x.ok);
  const files = list.reduce((n, x) => n + (x.files || 0), 0);
  const title = bad.length ? `VMS Log: ${bad.length} cartão(ões) com problema` : 'VMS Log: descarga terminada';
  const body = bad.length ? bad.map((x) => x.msg).join('\n') : `${list.length} cartão(ões) (${list.map((x) => x.card).join(', ')}): ${files} arquivo(s) copiados e conferidos pelo xxHash. Pode ejetar.`;
  const voice = bad.length ? `Atenção. A descarga terminou com problema em ${bad.length === 1 ? 'um cartão' : bad.length + ' cartões'}.` : `Descarga terminada. ${list.length === 1 ? 'Um cartão' : list.length + ' cartões'} conferidos. Pode ejetar.`;
  notify({ title, body, ok: !bad.length, voice });
}
const lastNotify = { at: null, title: '', channels: [] };
async function notify({ title, body, ok, voice }) {
  const n = { mac: true, voz: true, ponte: true, ntfy: '', ...(config.avisos || {}) }, ch = [];
  if (process.env.DESCARGA_TESTE_AVISO) { Object.assign(lastNotify, { at: new Date().toISOString(), title, body, ok, channels: ['teste'] }); return lastNotify; }
  if (process.platform === 'darwin' && n.mac) {
    const q = (t) => String(t).replace(/\\/g, '\\\\').replace(/"/g, '\\"').slice(0, 220);
    execFile('osascript', ['-e', `display notification "${q(body)}" with title "${q(title)}" sound name "${ok ? 'Glass' : 'Basso'}"`], () => {});
    ch.push('Mac');
  }
  if (process.platform === 'darwin' && n.voz && voice) { execFile('say', ['-v', 'Luciana', voice], (e) => { if (e) execFile('say', [voice], () => {}); }); ch.push('voz'); }
  if (n.ponte) {
    const sent = await new Promise((resolve) => {
      let ws; const t = setTimeout(() => { try { ws?.close(); } catch {} resolve(false); }, 2000);
      try { ws = new WebSocket(process.env.DESCARGA_PONTE || 'ws://localhost:9911/atem'); } catch { clearTimeout(t); return resolve(false); }
      ws.onopen = () => { ws.send(JSON.stringify({ type: 'aviso', origem: 'VMS Log', titulo: title, texto: body, ok, voz: voice || '' })); setTimeout(() => { clearTimeout(t); try { ws.close(); } catch {} resolve(true); }, 300); };
      ws.onerror = () => { clearTimeout(t); resolve(false); };
    });
    if (sent) ch.push('ponte');
  }
  if (n.ntfy) {
    try {
      // JSON: aceita acentos no título. O tópico é um nome difícil que só você conhece (app ntfy no celular → assinar o tópico).
      const r = await fetch('https://ntfy.sh/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic: n.ntfy, title, message: body, tags: [ok ? 'white_check_mark' : 'warning'], priority: ok ? 3 : 5 }), signal: AbortSignal.timeout(8000) });
      if (r.ok) ch.push('celular (ntfy)');
    } catch {}
  }
  Object.assign(lastNotify, { at: new Date().toISOString(), title, body, ok, channels: ch });
  return lastNotify;
}
const dests0 = (o, job) => (job.dests || o.dests.map((d) => d.root)).map((root) => (o.dests.find((d) => d.root === root)?.folder) || cardFolder(root, o));

// ---------- Logger do dia ----------
// Nomes ligados ao projeto: o próprio projeto e cada participante (da agenda ou escolhido à mão).
// No VMSLink cada pessoa tem a sua aba ("Projeto / pessoa"), então o REC dela fica na aba com o nome dela.
function namesOf(project) {
  if (!project) return [];
  const n = new Set([project, ...agendaOf(project).map((e) => e.participant).filter(Boolean), ...offloads.filter((o) => o.project === project && o.participant).map((o) => o.participant)]);
  return [...n];
}
async function loadRegistry(project, warnings) {
  const all = new Map();
  for (const e of reg.fromPonteDir(PONTE_REG)) all.set(e.id, e);
  for (const e of imported) all.set(e.id, e);
  if (config.sheetUrl) {
    const wanted = namesOf(project);
    const pick = (tabs) => tabs.filter((t) => !/^Log de cartões/i.test(t) && (!project || wanted.includes(t)));
    try {
      const tabs = pick(await reg.listSheets(config.sheetUrl, config.sheetKey));
      if (project && !tabs.length) warnings.push(`Google Planilhas: nenhuma aba com o nome do projeto ou dos participantes (${wanted.join(', ')}).`);
      for (const t of tabs) {
        const rows = await reg.fromSheet(config.sheetUrl, t, config.sheetKey);
        sheetCache[t] = { at: new Date().toISOString(), rows }; rows.forEach((e) => all.set(e.id, e));
      }
      jwrite('registro-planilha.json', sheetCache);
    } catch (e) {
      // Sem internet no set: usa a última cópia baixada da planilha.
      const cached = pick(Object.keys(sheetCache));
      cached.forEach((t) => sheetCache[t].rows.forEach((x) => all.has(x.id) || all.set(x.id, x)));
      const why = /fetch failed|ENOTFOUND|ECONN|ETIMEDOUT/.test(e.message + (e.cause?.code || '')) ? 'sem conexão com o Google' : e.message;
      warnings.push(`Google Planilhas: ${why}.` + (cached.length ? ` Usei a última cópia baixada (${new Date(sheetCache[cached[0]].at).toLocaleString('pt-BR')}).` : ''));
    }
  }
  return [...all.values()];
}

// Notas e etiquetas de cada clip (presas ao conteúdo do arquivo, então valem em qualquer HD) e resultado do fiscal de problemas.
const TAGS = { melhor: 'Melhor', 'nao-usar': 'Não usar' };
const notas = jread('notas.json', {}), fiscal = jread('fiscal.json', {});
const notaKey = (f) => `${f.xxh64 || path.basename(f.rel)}:${f.size}`;

async function buildDay(date, project) {
  const warnings = [];
  const day = offloads.filter((o) => o.date === date && (!project || o.project === project) && o.status !== 'copiando');
  // Mesmo cartão descarregado mais de uma vez (backup, repetição): junta os destinos; vale o resultado mais recente de cada pasta.
  const byCard = new Map();
  for (const o of day) {
    const k = `${o.project}|${slotOf(o)}|${o.card}`, prev = byCard.get(k);
    if (!prev) { byCard.set(k, { ...o, dests: [...o.dests], files: o.files.map((f) => ({ ...f, copies: { ...f.copies } })) }); continue; }
    const dests = new Map(prev.dests.map((d) => [d.folder, d])); o.dests.forEach((d) => dests.set(d.folder, d));
    const old = new Map(prev.files.map((f) => [f.rel, f]));
    // Une os arquivos: um cartão descarregado de novo só traz os novos (os outros já estavam no HD).
    const merged = new Map(old);
    for (const f of o.files) merged.set(f.rel, { ...old.get(f.rel), ...f, media: f.media || old.get(f.rel)?.media, copies: { ...old.get(f.rel)?.copies, ...f.copies } });
    byCard.set(k, { ...o, dests: [...dests.values()], files: [...merged.values()], runs: [...(prev.runs || []), ...(o.runs || [])], skipped: [...(prev.skipped || []), ...(o.skipped || [])], recovered: prev.recovered || o.recovered, started: prev.started < o.started ? prev.started : o.started });
  }
  const cards = [...byCard.values()];
  for (const c of cards) c.status = c.dests.length && c.dests.every((d) => d.ok) ? 'ok' : 'com erros';
  const rows = [];
  for (const o of cards) {
    const missingFiles = o.files.filter((f) => !o.dests.length || o.dests.some((d) => f.copies?.[d.folder] !== 'ok')).length;
    const cardComplete = missingFiles ? `Não (${missingFiles} de ${o.files.length} com problema)` : 'Sim';
    for (const f of o.files) {
      const ext = path.extname(f.rel).slice(1).toUpperCase(), name = path.basename(f.rel), isClip = isMedia(name);
      const mediaKind = o.mediaKind || 'camera', isCam = mediaKind === 'camera';
      const bmd = isCam ? parseBmdName(name) : {}, m = f.media || {};
      const copies = o.dests.filter((d) => f.copies?.[d.folder] === 'ok').length;
      const st = o.dests.map((d) => f.copies?.[d.folder] || 'pendente');
      const status = st.length && st.every((x) => x === 'ok') ? 'OK' : st.includes('erro') ? 'CORROMPIDO' : st.includes('conflito') ? 'CONFLITO' : 'FALTOU';
      const destsTxt = o.dests.map((d, i) => `${path.basename(d.root)}: ${{ ok: 'ok', erro: 'corrompido', conflito: 'conflito', pendente: 'faltou' }[st[i]] || st[i]}`).join(' | ');
      const t0 = clipStartMs(name, f.mtime, m), nota = notas[notaKey(f)] || {};
      rows.push({ key: notaKey(f), startAt: t0 ? new Date(t0).toISOString() : '', files: o.dests.map((d) => ({ root: d.root, file: path.join(d.folder, f.rel), ok: f.copies?.[d.folder] === 'ok' })), slot: slotOf(o), stars: nota.stars || 0, starsTxt: nota.stars ? '★'.repeat(nota.stars) : '', tag: nota.tag || '', tagTxt: TAGS[nota.tag] || '', notaTxt: nota.text || '',
        fiscal: fiscal[notaKey(f)]?.problems?.length ? fiscal[notaKey(f)].problems.map((x) => x.text).join(' | ') : fiscal[notaKey(f)] ? 'sem problemas' : '', drop: !!m.drop, audioCh: m.channels || '', audioSec: m.audioSec || 0, frames: m.frames || 0, id: `${o.id}:${f.rel}`, card: o.card, project: o.project, mtime: f.mtime, reel: bmd.reel || '', mediaKind, kindTxt: KIND_LABEL[mediaKind], camLetter: isCam ? bmd.camLetter || o.camLetter : camLabelOf(o), name: name.replace(/\.[^.]+$/, ''), ext, rel: f.rel, isClip,
        size: f.size, sizeTxt: report.gb(f.size), xxh64: f.xxh64 || '', copies, copiesTxt: `${copies}/${o.dests.length}`, status, destsTxt, retries: f.retries || 0, offloadAt: o.finished || o.started, offloadBy: o.operator || '', cardComplete, verified: copies === o.dests.length && copies > 0 ? 'Sim' : 'Não',
        tcIn: m.tcIn || '', tcOut: m.tcOut || '', duration: fmtDur(m.durationSec), durationSec: m.durationSec || 0, fps: m.fps || '', codec: m.codec || '',
        res: m.width ? `${m.width}x${m.height}` : '', damaged: f.damaged || '', ...(isCam ? {} : { matchHow: isClip ? `não se aplica (${mediaKind === 'drone' ? 'drone' : 'som'})` : '', scene: m.scene || '', take: m.take || '', note: m.note || '' }), nameTime: bmd.hour != null ? { hour: bmd.hour, minute: bmd.minute } : null, startGuess: bmd.hour != null ? new Date(+o.date.slice(0, 4), bmd.month - 1, bmd.day, bmd.hour, bmd.minute).getTime() : null, date: o.date });
    }
  }
  const names = namesOf(project);
  const recs = (await loadRegistry(project, warnings)).filter((x) => (!x.dateIso || x.dateIso === date) && (!project || !x.project || names.includes(x.project) || names.includes(x._tab)));
  const clips = rows.filter((r) => r.isClip);
  const camClips = clips.filter((r) => r.mediaKind === 'camera');
  const { byClip, orphanRecs } = reg.match(camClips, recs);
  for (const r of camClips) {
    const m = byClip.get(r.id); if (!m) continue;
    const x = m.rec;
    Object.defineProperty(r, 'rec', { value: x, enumerable: false });
    Object.assign(r, { matchHow: x.conn === 'Arquivo' ? 'gerado do arquivo' : m.how, scene: x.scene, take: x.take, shot: x.shot, good: x.goodTake, recStart: x.start, iso: x.iso, shutter: x.shutter, wb: x.wb, iris: x.iris, onAir: x.onAir, operator: x.operator, note: x.note, recCodec: x.codec });
  }
  // Agenda: local e pessoas de cada clip (pela hora de início do clip)
  for (const r of rows) {
    const o = cards.find((c) => c.card === r.card);
    const entries = agendaOf(o?.project ?? project);
    let ag = agenda.forClip(entries, date, r.startAt ? new Date(r.startAt) : null);
    // Gravação adiantada/atrasada: escolhido à mão um participante que não está na agenda deste dia → usa os dados dele na agenda
    if (o?.participantManual && o.participant && !(ag?.participant || '').includes(o.participant)) {
      const his = entries.filter((e) => e.participant === o.participant);
      ag = his.length ? { participant: o.participant, place: [...new Set(his.map((e) => e.place))].join(' / '), people: [...new Set(his.map((e) => e.people))].join(' / '), note: 'fora da data da agenda' } : { participant: o.participant };
    }
    if (ag) Object.assign(r, { place: ag.place || '', people: ag.people || '', agNote: ag.note || '' });
    r.participant = o?.participant || ag?.participant || '';
  }
  const dayAgenda = [...new Set(cards.map((c) => c.project).concat(project ? [project] : []))].flatMap((p) => agendaOf(p).filter((e) => e.date === date));
  const dur = camClips.reduce((s, r) => s + r.durationSec, 0);
  const kindTot = (k) => { const c = clips.filter((r) => r.mediaKind === k), d = c.reduce((s, r) => s + r.durationSec, 0); return { clips: c.length, bytes: rows.filter((r) => r.mediaKind === k).reduce((s, r) => s + r.size, 0), duration: d, durationTxt: fmtDur(d) }; };
  const totals = { camClips: camClips.length, drone: kindTot('drone'), audio: kindTot('audio'), clips: clips.length, files: rows.length, bytes: rows.reduce((s, r) => s + r.size, 0), duration: dur, durationTxt: fmtDur(dur), verified: rows.filter((r) => r.verified === 'Sim').length, matched: camClips.filter((r) => r.matchHow).length, generated: clips.filter((r) => r.matchHow === 'gerado do arquivo').length, damaged: clips.filter((r) => r.damaged).length, notOk: rows.filter((r) => r.status !== 'OK').length, retried: rows.filter((r) => r.retries).length, recs: recs.length };
  const cardsOut = cards.map((o) => ({ id: o.id, card: o.card, participant: o.participant || '', operator: o.operator || '', camLetter: camLabelOf(o), mediaKind: o.mediaKind || 'camera', files: o.files.length, bytes: o.files.reduce((s, f) => s + f.size, 0), status: o.status, dests: o.dests.map((d) => ({ folder: d.folder, ok: d.ok, root: d.root, rel: path.relative(d.root, d.folder) })),
    volume: o.volume, started: o.started, finished: o.finished, recovered: !!o.recovered, skipped: (o.skipped || []).length, damaged: o.files.filter((f) => f.damaged).length,
    retries: o.files.reduce((n, f) => n + (f.retries || 0), 0), runs: (o.runs || []).map((r) => ({ kind: r.kind, at: r.at, status: r.status, seconds: r.seconds, bytes: r.bytes, speed: r.speed, files: r.files, errors: r.errors, notes: r.notes })) }));
  // Como ficou organizado em cada HD: pasta de cada cartão, quantos arquivos e quanto ocupa.
  const tree = [];
  for (const c of cardsOut) for (const d of c.dests) {
    let t = tree.find((x) => x.root === d.root); if (!t) tree.push(t = { root: d.root, folders: [] });
    t.folders.push({ rel: d.rel, card: c.card, files: c.files, bytes: c.bytes, ok: d.ok });
  }
  tree.forEach((t) => t.folders.sort((a, b) => a.rel.localeCompare(b.rel)));
  const dupGroups = dups.findDuplicates(dups.itemsFromOffloads(offloads.filter((o) => !project || o.project === project)))
    .map((g) => ({ ...g, items: g.items.map((it) => ({ card: it.card, rel: it.rel, size: it.size, xxh64: it.xxh64 })) }));
  totals.duplicates = dupGroups.length;
  const [y, mo, d] = date.split('-');
  return { project, date, dupGroups, dayAgenda, dateBr: `${d}/${mo}/${y}`, host: os.hostname(), cards: cardsOut, tree, rows, orphanRecs, totals, warnings };
}

async function makeReport(date, project, opt = {}) {
  const log = await buildDay(date, project);
  log.logo = ['logo.png', 'logo.jpg'].map((f) => path.join(DATA, f)).find((f) => fs.existsSync(f)) || '';
  if (opt.miniaturas) await extras.smallThumbs(log, opt.onThumb);
  const base = `Descarga_${safe(project || 'Projeto').replace(/ /g, '_')}_${date}`;
  const pdf = path.join(REPORTS, base + '.pdf'), csv = path.join(REPORTS, base + '.csv');
  fs.writeFileSync(csv, report.toCsv(log));
  await report.toPdf(log, pdf);
  const html = path.join(REPORTS, base + '.html');
  if (opt.web) fs.writeFileSync(html, report.toHtml(log));
  const copiedTo = [];
  const roots = new Set(log.cards.flatMap((c) => c.dests.map((d) => path.join(d.root, safe(project) || 'Sem projeto'))));
  for (const r of roots) {
    try {
      if (!fs.existsSync(r)) continue;
      const dir = path.join(r, '_RELATORIOS'); fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(pdf, path.join(dir, base + '.pdf')); fs.copyFileSync(csv, path.join(dir, base + '.csv')); if (opt.web) fs.copyFileSync(html, path.join(dir, base + '.html'));
      copiedTo.push(dir);
    } catch (e) { log.warnings.push(`Não salvei o relatório em ${r}: ${e.message}`); }
  }
  return { pdf: '/relatorios/' + encodeURIComponent(base + '.pdf'), csv: '/relatorios/' + encodeURIComponent(base + '.csv'), web: opt.web ? '/relatorios/' + encodeURIComponent(base + '.html') : '', paths: [pdf, csv, ...(opt.web ? [html] : [])], copiedTo, warnings: log.warnings };
}

// Linhas de REC criadas a partir dos arquivos (dia gravado sem o VMSLink).
function genRecs(missing, date, project) {
  const p2 = (n) => String(n).padStart(2, '0'), hms = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
  return missing.slice().sort((a, b) => a.name.localeCompare(b.name)).map((r) => {
    const start = new Date(r.startAt || r.mtime), end = new Date(start.getTime() + Math.round(r.durationSec || 0) * 1000);
    return { id: `arq-${r.name}`, camLabel: r.camLetter, camera: r.camLetter, clip: r.name, prefix: r.reel, tcIn: r.tcIn, tcOut: r.tcOut, duration: r.duration,
      date: `${p2(start.getDate())}/${p2(start.getMonth() + 1)}/${start.getFullYear()}`, start: hms(start), end: hms(end), reel: r.reel,
      fps: r.fps, codec: r.codec, res: r.res, note: 'Gerado dos arquivos do cartão (gravado sem o VMSLink)', dateIso: date, startIso: start.toISOString(),
      participant: r.participant || '', project: r.participant || r.project || project, conn: 'Arquivo' };
  });
}
// Colunas de descarga acrescentadas na linha de cada REC (no fim da aba do projeto).
const REC_DESC_COLS = [['descStatus', 'Descarga'], ['descCopies', 'Cópias conferidas'], ['descDests', 'Destinos'], ['descXxh', 'xxHash64'], ['descSize', 'Tamanho do arquivo'], ['descDamaged', 'Arquivo danificado'], ['descAt', 'Descarregado em']];
// Aba "Log de cartões <projeto>": uma linha por arquivo descarregado, de todos os dias do projeto.
const LOG_COLS = [['date', 'Dia de filmagem'], ['participant', 'Participante'], ['camLabel', 'Câmera'], ['kindTxt', 'Mídia'], ['card', 'Cartão'], ['cardComplete', 'Cartão completo'], ['file', 'Arquivo'], ['ext', 'Tipo'], ['status', 'Status'],
  ['copies', 'Cópias conferidas'], ['dests', 'Destinos'], ['retries', 'Cópias refeitas'], ['damaged', 'Danificado'], ['operator', 'Descarregado por'], ['at', 'Descarregado em'],
  ['place', 'Local'], ['people', 'Pessoas'], ['scene', 'Cena'], ['take', 'Take'], ['tcIn', 'TC entrada'], ['tcOut', 'TC saída'], ['duration', 'Duração'], ['codec', 'Codec'], ['res', 'Resolução'], ['fps', 'FPS'],
  ['sizeTxt', 'Tamanho'], ['size', 'Bytes'], ['xxh64', 'xxHash64'], ['matchHow', 'Cruzado com REC por'],
  ['id', 'ID'], ['dateIso', 'Data ISO'], ['project', 'Projeto'], ['rel', 'Caminho no cartão'],
  ['stars', 'Estrelas'], ['tagTxt', 'Etiqueta'], ['notaTxt', 'Nota do clip'], ['fiscal', 'Fiscal de problemas']];
const brTime = (iso) => iso ? new Date(iso).toLocaleString('pt-BR') : '';
const descFields = (r) => ({ descStatus: r.status === 'OK' ? 'OK' : r.status, descCopies: r.copiesTxt, descDests: r.destsTxt, descXxh: r.xxh64, descSize: r.sizeTxt, descDamaged: r.damaged || '', descAt: brTime(r.offloadAt) });

// ---------- Checagem antes de copiar ----------
// Tipo do sistema de arquivos do disco (FAT32 não aceita arquivo de 4 GB ou mais; NTFS no Mac é só leitura).
async function mountTable() {
  if (process.platform === 'darwin') {
    const out = await new Promise((r) => execFile('mount', (e, o) => r(e ? '' : o)));
    return out.split('\n').map((l) => /^(.+?) on (.+?) \(([^,)]+)(.*)\)$/.exec(l)).filter(Boolean).map((m) => ({ mnt: m[2], type: m[3], ro: /read-only/.test(m[4]) }));
  }
  try { return fs.readFileSync('/proc/mounts', 'utf8').split('\n').map((l) => l.split(' ')).filter((x) => x.length > 3).map((x) => ({ mnt: x[1].replace(/\\040/g, ' '), type: x[2], ro: /(^|,)ro(,|$)/.test(x[3]) })); } catch { return []; }
}
async function fsInfo(p) {
  const fake = (process.env.DESCARGA_TESTE_FS || '').split(',').map((x) => x.split('=')).find(([k]) => k && path.basename(p) === k);
  if (fake) return { type: fake[1] === 'ro' ? 'ntfs' : fake[1], ro: fake[1] === 'ro' };
  const r = path.resolve(p);
  const m = (await mountTable()).filter((x) => r === x.mnt || r.startsWith(x.mnt.replace(/\/$/, '') + '/')).sort((a, b) => b.mnt.length - a.mnt.length)[0];
  return m || { type: '', ro: false };
}
const isFat = (t) => /^(msdos|vfat|fat|fat32|fat16)$/i.test(t || '');
async function canWrite(dir) {
  const t = path.join(dir, `.vmslog-teste-${process.pid}-${Date.now()}`);
  try { fs.writeFileSync(t, 'ok'); fs.unlinkSync(t); return true; } catch { return false; }
}
async function battery() {
  if (process.env.DESCARGA_TESTE_BATERIA) { const [pct, src] = process.env.DESCARGA_TESTE_BATERIA.split(','); return { pct: +pct, onBattery: src === 'battery' }; }
  if (process.platform !== 'darwin') return null;
  const out = await new Promise((r) => execFile('pmset', ['-g', 'batt'], (e, o) => r(e ? '' : o)));
  const m = /(\d+)%/.exec(out); if (!m) return null;
  return { pct: +m[1], onBattery: /Battery Power/.test(out) };
}
const dBr = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const localDay = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

// Monta como cada cartão vai ficar (pasta) e confere tudo o que pode dar errado antes de começar.
async function preflight(b) {
  const items = [], add = (level, text) => items.push({ level, text });
  const project = (b.project || '').trim(), date = b.date || today();
  const tpl = b.layout ? (b.layout === 'custom' ? checkTpl(b.layoutCustom) : LAYOUTS[b.layout]?.tpl) || layoutTpl({}) : layoutTpl({});
  if (!project) add('aviso', 'Sem nome de projeto: as pastas vão para “Sem projeto”.');
  const cards = [];
  for (const c of b.cards || []) {
    if (!fs.existsSync(c.path)) { add('erro', `O cartão ${path.basename(c.path)} não está mais conectado.`); continue; }
    const files = await listFiles(c.path);
    const mediaKind = ['camera', 'drone', 'audio'].includes(c.mediaKind) ? c.mediaKind : mediaKindOf(files.map((f) => f.rel), path.basename(c.path));
    const first = files.map((f) => path.basename(f.rel)).filter((n) => VIDEO_EXT.has(path.extname(n).toLowerCase())).sort()[0];
    const bmd = first && mediaKind === 'camera' ? parseBmdName(first) : {};
    const o = { project, date, mediaKind, camLetter: mediaKind === 'camera' ? (c.camLetter || bmd.camLetter || 'X').toUpperCase() : '', card: safe(c.card) || bmd.reel || safe(path.basename(c.path)) || 'CARTAO' };
    const times = files.filter((f) => isMedia(f.rel)).map((f) => new Date(f.mtime));
    o.participant = typeof c.participant === 'string' ? c.participant.trim() : agenda.participantOf(agendaOf(project), date, times);
    cards.push({ c, files, o, times, bytes: files.reduce((n, f) => n + f.size, 0), name: path.basename(c.path) });
    if (!files.length) add('erro', `${path.basename(c.path)} está vazio.`);
    const zero = files.filter((f) => f.size === 0 && isMedia(f.rel));
    if (zero.length) add('alerta', `${path.basename(c.path)}: ${zero.length} clip(s) com 0 byte (${zero.slice(0, 3).map((f) => f.rel).join(', ')}). Gravação que não começou ou cartão com problema.`);
    const days = new Map(); for (const t of times) { const k = localDay(t); days.set(k, (days.get(k) || 0) + 1); }
    const old = times.filter((t) => t.getFullYear() < 2016).length;
    if (old) add('alerta', `${path.basename(c.path)}: ${old} clip(s) com data de ${times.find((t) => t.getFullYear() < 2016).getFullYear()}. O relógio da câmera está errado; a hora dos clips não serve para cruzar com o REC nem com a agenda.`);
    else if (days.size && !days.has(date)) add('alerta', `${path.basename(c.path)}: os clips são de ${[...days.keys()].sort().map(dBr).join(', ')}, mas o dia escolhido é ${dBr(date)}. Confira o “Dia de filmagem”.`);
    else if (days.size > 1) add('aviso', `${path.basename(c.path)}: o cartão tem clips de ${days.size} dias (${[...days.entries()].sort().map(([k, n]) => `${dBr(k)}: ${n}`).join(', ')}). Todos vão para a pasta de ${dBr(date)}; os que você já tem são pulados.`);
    const inc = offloads.find((x) => x.project === project && x.volume === path.basename(c.path) && (x.status === 'incompleto' || x.status === 'com erros'));
    if (inc) add('aviso', `${path.basename(c.path)}: tem uma descarga ${inc.status} de ${dBr(inc.date)}. Se for o mesmo cartão, use “Refazer o que falta” no Histórico (copia só o que faltou).`);
    if (queue.some((j) => j.source && path.resolve(j.source) === path.resolve(c.path)) || current?.source && path.resolve(current.source) === path.resolve(c.path)) add('erro', `${path.basename(c.path)} já está na fila ou sendo descarregado agora.`);
    // Arquivos que parecem já descarregados (mesmo nome e tamanho): serão conferidos pelo xxHash e pulados
    const known = new Set(); for (const x of offloads) if (x.project === project) for (const g of x.files) if (g.xxh64 && Object.values(g.copies || {}).includes('ok')) known.add(`${path.basename(g.rel)}|${g.size}`);
    const have = files.filter((f) => known.has(`${path.basename(f.rel)}|${f.size}`));
    if (have.length) add('ok', `${path.basename(c.path)}: ${have.length} de ${files.length} arquivo(s) parecem já descarregados. Vou conferir pelo xxHash e pular os iguais.`);
    cards[cards.length - 1].haveBytes = have.reduce((n, f) => n + f.size, 0);
  }
  // Mesma câmera em dois cartões
  const bySlot = new Map(); for (const x of cards) { const k = `${slotOf(x.o)}/${x.o.card}`; bySlot.set(k, [...(bySlot.get(k) || []), x.name]); }
  for (const [k, list] of bySlot) if (list.length > 1) add('alerta', `${list.join(' e ')} vão para a mesma pasta (${k}). Troque a letra da câmera de um deles; se não trocar, o segundo vai para ${k}_2.`);
  const big = cards.flatMap((x) => x.files.filter((f) => f.size >= 4294967296).map((f) => ({ ...f, card: x.name })));
  const homeDev = (() => { try { return fs.statSync(os.homedir()).dev; } catch { return null; } })();
  for (const d of b.dests || []) {
    const nm = path.basename(d) || d;
    if (!fs.existsSync(d)) { add('erro', `O destino ${nm} não está conectado.`); continue; }
    for (const x of cards) if (path.resolve(d) === path.resolve(x.c.path) || path.resolve(d).startsWith(path.resolve(x.c.path) + path.sep)) add('erro', `O destino ${nm} é o próprio cartão ${x.name}.`);
    const fi = await fsInfo(d);
    if (fi.ro || !(await canWrite(d))) { add('erro', `${nm} está só para leitura${/ntfs/i.test(fi.type) ? ' (NTFS: o Mac não grava em NTFS; formate em exFAT ou APFS)' : ''}. Não dá para copiar para ele.`); continue; }
    if (isFat(fi.type)) {
      if (big.length) add('erro', `${nm} está em FAT32, que não aceita arquivo de 4 GB ou mais. ${big.length} arquivo(s) passam disso (ex.: ${big[0].card}/${big[0].rel}, ${report.gb(big[0].size)}). Formate o HD em exFAT ou APFS.`);
      else add('aviso', `${nm} está em FAT32: hoje cabe, mas um clip de 4 GB ou mais não vai caber. O ideal é exFAT ou APFS.`);
    }
    try { if (homeDev != null && fs.statSync(d).dev === homeDev) add('aviso', `${nm} fica no disco interno deste computador. Para segurança, use também um HD externo.`); } catch {}
    const need = cards.reduce((n, x) => n + x.bytes - (x.haveBytes || 0), 0), free = await freeSpace(d);
    if (free < need * 1.01) add('erro', `${nm} não tem espaço: precisa de ${report.gb(need)}, tem ${report.gb(free)} livres.`);
    else if (free - need < Math.max(5e9, need * 0.1)) add('aviso', `${nm} vai ficar quase cheio: sobram ${report.gb(free - need)} depois da descarga.`);
    else add('ok', `${nm}: espaço suficiente (${report.gb(need)} de ${report.gb(free)} livres)${fi.type ? `, formato ${fi.type}` : ''}.`);
  }
  const bat = await battery();
  if (bat?.onBattery && bat.pct < 30) add('alerta', `O computador está na bateria com ${bat.pct}%. Ligue o carregador: se desligar no meio, a cópia para (o Refazer termina depois).`);
  else if (bat?.onBattery) add('aviso', `O computador está na bateria (${bat.pct}%). Para descargas longas, ligue o carregador.`);
  // Nomes repetidos (mesmo nome, outro conteúdo)
  // (os iguais pelo nome e tamanho já aparecem no resumo “parecem já descarregados”; aqui só os de conteúdo diferente)
  try {
    const al = (await routes['POST /api/checar']({ cards: b.cards, project })).warnings.filter((w) => w.level === 'alerta');
    al.slice(0, 3).forEach((w) => add('alerta', w.text));
    if (al.length > 3) add('alerta', `…e mais ${al.length - 3} arquivo(s) com o mesmo nome de outro e conteúdo diferente. Nada é sobrescrito: vão para uma pasta separada (_2).`);
  } catch {}
  // Como vai ficar organizado
  const used = new Map();
  const folders = cards.map((x) => {
    // dois cartões na mesma pasta: o segundo vai para _2 (igual ao que a cópia faz)
    let rel = path.relative('/', cardFolder('/', x.o, tpl)); const n = (used.get(rel) || 0) + 1; used.set(rel, n);
    if (n > 1) rel = path.relative('/', cardFolder('/', { ...x.o, card: `${x.o.card}_${n}` }, tpl));
    return { rel, card: x.o.card, name: x.name, files: x.files.length, bytes: x.bytes, have: (x.haveBytes || 0), participant: x.o.participant || '', kind: x.o.mediaKind };
  });
  const order = { erro: 0, alerta: 1, aviso: 2, ok: 3 };
  items.sort((a, b2) => order[a.level] - order[b2.level]);
  return { items, folders, tpl, blocked: items.some((i) => i.level === 'erro') };
}

// ---------- Planilha pela ponte do VMSLink ----------
// A ponte (localhost:9911) guarda o endereço da planilha e a chave do script que o VMSLink mandou ('ctx').
// O VMS Log lê dali: sem copiar chave à mão.
function ponteCtx(url = process.env.DESCARGA_PONTE || 'ws://localhost:9911/atem') {
  return new Promise((resolve) => {
    let ws, done = false;
    const end = (v) => { if (done) return; done = true; try { ws?.close(); } catch {} resolve(v); };
    const t = setTimeout(() => end(null), 1500);
    try { ws = new WebSocket(url); } catch { clearTimeout(t); return end(null); }
    ws.onmessage = (ev) => { try { const m = JSON.parse(ev.data); if (m.type === 'ctx' && (m.gsKey || m.sheetUrl)) { clearTimeout(t); end({ gsKey: m.gsKey || '', sheetUrl: m.sheetUrl || '' }); } } catch {} };
    ws.onerror = () => { clearTimeout(t); end(null); };
  });
}
// Ao abrir: se a planilha ainda não está configurada (ou a chave falta), pega da ponte sozinho.
setTimeout(async () => {
  if (config.sheetUrl && config.sheetKey) return;
  const c = await ponteCtx(); if (!c) return;
  if (c.sheetUrl && !config.sheetUrl) config.sheetUrl = c.sheetUrl;
  if (c.gsKey && !config.sheetKey) config.sheetKey = reg.cleanKey(c.gsKey);
  jwrite('config.json', config); console.log('Planilha configurada pela ponte do VMSLink.');
}, 800);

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

// ---------- Pré-visualização ----------
// Só arquivos dentro dos discos montados (ou de uma pasta escolhida como cartão).
const crypto = require('crypto');
const THUMBS = path.join(DATA, 'miniaturas');
fs.mkdirSync(THUMBS, { recursive: true });
function allowed(p) {
  const r = path.resolve(String(p || ''));
  return [...volumeRoots(), ...(config.extraRoots || [])].some((root) => r.startsWith(path.resolve(root) + path.sep));
}
async function listClips(card) {
  if (!allowed(card) && !allowed(path.join(card, 'x'))) throw new Error('pasta não permitida');
  const files = await listFiles(card);
  return files.filter((f) => isMedia(f.rel)).map((f) => {
    const full = path.join(card, f.rel), m = probe(full) || null, audio = !VIDEO_EXT.has(path.extname(f.rel).toLowerCase());
    return { path: full, rel: f.rel, name: path.basename(f.rel), size: f.size, mtime: f.mtime, ext: path.extname(f.rel).slice(1).toLowerCase(),
      tcIn: m?.tcIn || '', tcOut: m?.tcOut || '', duration: fmtDur(m?.durationSec), fps: m?.fps || '', codec: m?.codec || '', res: m?.width ? `${m.width}x${m.height}` : '',
      fourcc: m?.fourcc || '', audio, scene: m?.scene || '', take: m?.take || '', damaged: damagedWhy(m, f.rel) };
  });
}
// Miniatura: Quick Look do Mac (ProRes/H.264 sempre; BRAW quando o Blackmagic RAW está instalado). Fora do Mac, ffmpeg.
let thumbRunning = 0; const thumbWait = [];
async function thumb(file) {
  const st = fs.statSync(file);
  const id = crypto.createHash('sha1').update(file + st.size + st.mtimeMs).digest('hex').slice(0, 20);
  const out = path.join(THUMBS, id + '.png');
  if (fs.existsSync(out)) return out;
  if (fs.existsSync(out + '.falhou')) return null;
  if (thumbRunning >= 2) await new Promise((r) => thumbWait.push(r));
  thumbRunning++;
  try {
    const dir = path.join(THUMBS, id + '.tmp'); fs.mkdirSync(dir, { recursive: true });
    const run = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { timeout: 20000 }, (err) => resolve(!err)));
    if (process.platform === 'darwin') {
      await run('qlmanage', ['-t', '-s', '640', '-o', dir, file]);
      const png = fs.readdirSync(dir).find((x) => x.endsWith('.png'));
      if (png) fs.renameSync(path.join(dir, png), out);
    }
    if (!fs.existsSync(out) && !/\.braw$/i.test(file)) await run('ffmpeg', ['-loglevel', 'error', '-y', '-ss', '1', '-i', file, '-frames:v', '1', '-vf', 'scale=640:-2', out]);
    fs.rmSync(dir, { recursive: true, force: true });
    if (!fs.existsSync(out)) { fs.writeFileSync(out + '.falhou', ''); return null; }
    return out;
  } finally { thumbRunning--; thumbWait.shift()?.(); }
}
function streamFile(req, res, file, type) {
  const size = fs.statSync(file).size;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (m) {
    const start = m[1] ? +m[1] : size - +m[2], end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': size });
    fs.createReadStream(file).pipe(res);
  }
}

// ---------- HTTP ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.pdf': 'application/pdf', '.csv': 'text/csv; charset=utf-8', '.mp4': 'video/mp4', '.jpg': 'image/jpeg' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const body = (req) => new Promise((resolve) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 50e6) req.destroy(); }); req.on('end', () => resolve(b)); });

async function sendLog(b) {
  if (!config.sheetUrl) throw new Error('Configure a planilha na aba Registro do VMSLink.');
  const project = b.project || '';
  const dates = [...new Set(offloads.filter((o) => (!project || o.project === project) && o.status !== 'copiando').map((o) => o.date))].sort();
  if (!dates.length) throw new Error('Nenhuma descarga neste projeto ainda.');
  const out = { recs: 0, files: 0, errors: [], warnings: [], days: dates.length };
  const progress2 = (d, t) => { genProgress = { done: d, total: t }; };
  const all = [];
  for (const date of dates) {
    const day = await buildDay(date, project);
    out.warnings.push(...day.warnings.filter((w) => !out.warnings.includes(w)));
    for (const r of day.rows) all.push({ r, date });
    if (b.marcarRec) {
      const bySheet = new Map();
      for (const r of day.rows.filter((x) => x.isClip && x.rec && x.rec.conn !== 'Arquivo')) { const sh = r.rec._tab || r.rec.project || r.participant || project || 'REC'; bySheet.set(sh, [...(bySheet.get(sh) || []), { ...r.rec, participant: r.rec.participant || r.participant || '', ...descFields(r) }]); }
      for (const [sh, rows] of bySheet) { const x = await reg.sendRows(config.sheetUrl, sh, rows, progress2, [...reg.SHEET_COLS, ...REC_DESC_COLS]); out.recs += x.sent; out.errors.push(...x.errors); }
    }
  }
  // Aba única de log do projeto: todos os arquivos de todos os dias (o ID inclui o dia, então reenviar só atualiza).
  const logSheet = `Log de cartões ${project || 'geral'}`.slice(0, 90);
  const p2 = (n) => String(n).padStart(2, '0');
  const logRows = all.map(({ r, date }) => ({ date: `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`, participant: r.participant || '', camLabel: r.camLetter, kindTxt: r.kindTxt, card: r.card, cardComplete: r.cardComplete, file: path.basename(r.rel), ext: r.ext,
    status: r.status, copies: r.copiesTxt, dests: r.destsTxt, retries: r.retries || '', damaged: r.damaged, operator: r.offloadBy, at: brTime(r.offloadAt),
    place: r.place || '', people: r.people || '', scene: r.scene || '', take: r.take || '', tcIn: r.tcIn, tcOut: r.tcOut, duration: r.duration, codec: r.codec, res: r.res, fps: r.fps, sizeTxt: r.sizeTxt, size: r.size,
    xxh64: r.xxh64, matchHow: r.matchHow || '', id: `${date}|${r.project}|${r.card}|${r.rel}`, dateIso: date, project: r.project, rel: r.rel, stars: r.stars || '', tagTxt: r.tagTxt, notaTxt: r.notaTxt, fiscal: r.fiscal }));
  // Câmeras A, B… primeiro; depois drone e som.
  const ord = (r) => r.kindTxt === 'Drone' ? 1 : r.kindTxt === 'Som' ? 2 : 0;
  logRows.sort((a, b) => ord(a) - ord(b) || String(a.camLabel).localeCompare(String(b.camLabel), 'pt', { numeric: true }) || a.id.localeCompare(b.id));
  const r2 = await reg.sendRows(config.sheetUrl, logSheet, logRows, progress2, LOG_COLS);
  out.files = r2.sent; out.errors.push(...r2.errors); out.logSheet = logSheet; out.batch = r2.batch;
  genProgress = null;
  return out;
}

const routes = {
  'GET /api/info': async () => ({ version: VERSION, defaultOperator, platform: process.platform, host: os.hostname(), today: today(), config, ponteReg: fs.existsSync(PONTE_REG), imported: imported.length }),
  'GET /api/volumes': async () => ({ volumes: await listVolumes() }),
  'POST /api/config': async (b) => { if ('sheetKey' in b) b.sheetKey = reg.cleanKey(b.sheetKey); if ('sheetUrl' in b) b.sheetUrl = String(b.sheetUrl || '').trim(); config = { ...config, ...b }; jwrite('config.json', config); return { config }; },
  'POST /api/escolher-pasta': async () => ({ path: await chooseFolder() }),
  'POST /api/clips': async (b) => ({ clips: await listClips(b.card) }),
  // Abre o clip no Mac: Quick Look (barra de espaço do Finder) ou o app padrão (QuickTime / Blackmagic RAW Player).
  'POST /api/abrir': async (b) => {
    if (!allowed(b.path)) throw new Error('arquivo não permitido');
    if (process.platform !== 'darwin') throw new Error('Abrir no player só no Mac');
    if (b.como === 'quicklook') spawn('qlmanage', ['-p', b.path], { stdio: 'ignore', detached: true }).unref();
    else await new Promise((resolve, reject) => execFile('open', [b.path], (err, o, e) => err ? reject(new Error(/no application/i.test(e) ? 'nenhum app abre este arquivo (instale o Blackmagic RAW Player para .braw)' : e || err.message)) : resolve()));
    return {};
  },
  'POST /api/checar-tudo': async (b) => preflight(b),
  'GET /api/avisos': async () => ({ avisos: { mac: true, voz: true, ponte: true, ntfy: '', ...(config.avisos || {}) }, last: lastNotify, mac: process.platform === 'darwin' }),
  'POST /api/avisos': async (b) => { config.avisos = { mac: true, voz: true, ponte: true, ntfy: '', ...(config.avisos || {}), ...b }; config.avisos.ntfy = String(config.avisos.ntfy || '').trim().replace(/[^\w-]/g, ''); jwrite('config.json', config); return { avisos: config.avisos }; },
  'POST /api/avisos/testar': async () => notify({ title: 'VMS Log: teste de aviso', body: 'Se você recebeu isto, o aviso de fim da descarga vai chegar aqui.', ok: true, voice: 'Teste de aviso do V M S Log.' }),
  // Endereços do VMSLink onde a chave pode estar guardada: o site e a ponte deste computador (se estiver ligada).
  'GET /api/chave-origens': async () => {
    const out = [];
    for (const o of ['http://localhost:9911/']) { try { const r = await fetch(o + 'chave.html', { signal: AbortSignal.timeout(1500) }); if (r.ok) out.push(o, o.replace('localhost', '127.0.0.1')); } catch {} }
    out.push('https://vyctoreduardo.github.io/cinelink/'); // por último: sem internet a corrente para aqui
    return { origins: out };
  },
  'POST /api/ponte-planilha': async () => {
    const c = await ponteCtx();
    if (!c?.gsKey && !c?.sheetUrl) throw new Error('A ponte do VMSLink não está ligada neste computador, ou ainda não recebeu a planilha.');
    if (c.sheetUrl && !config.sheetUrl) config.sheetUrl = c.sheetUrl;
    const abas = await reg.listSheets(c.sheetUrl || config.sheetUrl, c.gsKey);
    Object.assign(config, { sheetUrl: c.sheetUrl || config.sheetUrl, sheetKey: reg.cleanKey(c.gsKey) }); jwrite('config.json', config);
    return { key: config.sheetKey, url: config.sheetUrl, abas };
  },
  'POST /api/achar-chave': async (b) => {
    const pc = await ponteCtx();
    if (pc?.sheetUrl && !config.sheetUrl) { config.sheetUrl = pc.sheetUrl; jwrite('config.json', config); }
    if (!config.sheetUrl) throw new Error('Cole primeiro o endereço do Apps Script (o mesmo do VMSLink).');
    const keys = [...new Set([pc?.gsKey, ...(b.keys || [])].map(reg.cleanKey).filter(Boolean))];
    for (const k of keys) {
      try { const abas = await reg.listSheets(config.sheetUrl, k); config.sheetKey = k; jwrite('config.json', config); return { key: k, url: config.sheetUrl, abas }; }
      catch (e) { if (!/chave/i.test(e.message)) throw e; }
    }
    throw new Error(keys.length
      ? `Nenhuma das ${keys.length} chave(s) do VMSLink bate com a do script. O código do script foi copiado de outro aparelho (ex.: o celular). Nesse aparelho, abra o VMSLink → Registro REC → Copiar chave e cole aqui.`
      : 'Não achei chave no VMSLink deste computador. Abra o VMSLink no aparelho de onde você copiou o código do script → Registro REC → Copiar chave e cole aqui.');
  },
  'GET /api/organizacao': async () => ({ layouts: LAYOUTS, layout: config.layout || 'pessoa-dia', custom: config.layoutCustom || '' }),
  'POST /api/organizacao': async (b) => {
    if (b.layout === 'custom') checkTpl(b.custom);
    else if (!LAYOUTS[b.layout]) throw new Error('modo de organização desconhecido');
    config.layout = b.layout; if (b.custom !== undefined) config.layoutCustom = b.custom; jwrite('config.json', config);
    return { layout: config.layout, custom: config.layoutCustom || '' };
  },
  'POST /api/ejetar': async (b) => {
    const busy = current && [current.source, ...(current.dests || []), ...(current.o?.dests || []).map((d) => d.root)].filter(Boolean).map((p) => path.resolve(p));
    if (busy && busy.includes(path.resolve(b.path))) throw new Error('Este disco está sendo usado na descarga agora. Espere terminar.');
    if (queue.some((j) => j.source && path.resolve(j.source) === path.resolve(b.path))) throw new Error('Este cartão está na fila para descarregar.');
    return { out: await eject(b.path) };
  },
  // Lista rápida (só nomes) para o app perceber na hora quando um cartão/HD entra ou sai (ejetado no Finder ou puxado).
  'GET /api/volumes-nomes': async () => {
    const out = [];
    for (const r of volumeRoots()) { try { for (const e of await fsp.readdir(r, { withFileTypes: true })) if (!e.isSymbolicLink() && e.isDirectory() && !e.name.startsWith('.')) out.push(path.join(r, e.name)); } catch {} }
    return { paths: out.sort() };
  },
  'POST /api/descarregar': async (b) => {
    if (b.operator) { config.operator = b.operator; jwrite('config.json', config); }
    if (!b.cards?.length) throw new Error('Escolha pelo menos um cartão.');
    if (!b.dests?.length) throw new Error('Escolha pelo menos um destino.');
    for (const d of b.dests) if (!fs.existsSync(d)) throw new Error(`Destino não encontrado: ${d}`);
    for (const c of b.cards) queue.push({ kind: 'card', source: c.path, camLetter: c.camLetter, mediaKind: c.mediaKind, card: c.card, participant: c.participant, dests: b.dests, project: b.project, date: b.date, operator: b.operator });
    pump(); return { queued: b.cards.length };
  },
  // Antes de copiar: nomes repetidos entre os cartões escolhidos e contra o que já foi descarregado no projeto.
  'POST /api/checar': async (b) => {
    const items = [];
    for (const c of b.cards || []) for (const f of await listFiles(c.path)) items.push({ src: path.basename(c.path), rel: f.rel, name: path.basename(f.rel), size: f.size });
    const prev = dups.itemsFromOffloads(offloads.filter((o) => !b.project || o.project === b.project));
    const out = [];
    const byName = new Map(); for (const it of items) { const k = it.name.toUpperCase(); byName.set(k, [...(byName.get(k) || []), it]); }
    for (const g of byName.values()) if (g.length > 1 && g[0].size > 0) out.push({ level: g.some((x) => x.size !== g[0].size) ? 'alerta' : 'aviso', text: `${g[0].name} aparece em ${g.map((x) => x.src).join(' e ')}${g.some((x) => x.size !== g[0].size) ? ' com tamanhos diferentes: são arquivos diferentes' : ' com o mesmo tamanho: confiro pelo xxHash na cópia'}` });
    for (const it of items) {
      const p = prev.filter((x) => x.name.toUpperCase() === it.name.toUpperCase());
      if (!p.length || it.size === 0) continue;
      const diff = p.filter((x) => x.size !== it.size);
      if (diff.length) out.push({ level: 'alerta', text: `${it.name} (${it.src}) tem o mesmo nome de ${diff[0].card}/${diff[0].rel}, mas outro tamanho: são arquivos diferentes. Vai para uma pasta separada.` });
      else out.push({ level: 'aviso', text: `${it.name} (${it.src}) já foi descarregado em ${p[0].card} com o mesmo tamanho. Confiro pelo xxHash se é o mesmo.` });
    }
    return { items: items.length, warnings: out.slice(0, 200), more: Math.max(0, out.length - 200) };
  },
  'POST /api/backup': async (b) => {
    if (!b.dests?.length) throw new Error('Escolha o HD do backup.');
    for (const id of b.ids || []) queue.push({ kind: 'backup', offloadId: id, dests: b.dests, card: offloads.find((o) => o.id === id)?.card });
    pump(); return { queued: (b.ids || []).length };
  },
  'POST /api/refazer': async (b) => {
    for (const id of b.ids || []) { const o = offloads.find((x) => x.id === id); if (o) queue.push({ kind: 'refazer', offloadId: id, card: o.card }); }
    pump(); return { queued: (b.ids || []).length };
  },
  'POST /api/cancelar': async () => { queue.length = 0; signal.cancelled = true; signal.paused = false; for (const c of signal.children) { try { c.kill('SIGCONT'); c.kill('SIGKILL'); } catch {} } return {}; },
  'POST /api/pausar': async (b) => {
    if (!current) throw new Error('Nada está rodando agora.');
    signal.paused = b.pausar !== false;
    for (const c of signal.children) { try { c.kill(signal.paused ? 'SIGSTOP' : 'SIGCONT'); } catch {} }
    return { paused: signal.paused };
  },
  'GET /api/estado': async () => ({ progress, paused: signal.paused, current: current && { card: current.card || path.basename(current.source || '') }, queue: queue.map((j) => j.card || path.basename(j.source || '')) }),
  'GET /api/descargas': async () => ({ offloads: offloads.slice().reverse().map((o) => ({ id: o.id, project: o.project, date: o.date, card: o.card, camLetter: camLabelOf(o), mediaKind: o.mediaKind || 'camera', volume: o.volume, status: o.status, started: o.started, finished: o.finished, files: o.files.length, bytes: o.files.reduce((s, f) => s + f.size, 0), damaged: o.files.filter((f) => f.damaged).length, dests: o.dests })) }),
  'POST /api/abas': async () => ({ abas: config.sheetUrl ? await reg.listSheets(config.sheetUrl, config.sheetKey) : [] }),
  // Dia gravado sem o VMSLink: cria o registro a partir dos próprios arquivos (do primeiro ao último REC)
  // e grava na aba do projeto, para bater depois com o que foi descarregado.
  'POST /api/gerar-registro': async (b) => {
    const date = b.date || today(), project = b.project || '';
    const day = await buildDay(date, project);
    const missing = day.rows.filter((r) => r.isClip && r.mediaKind === 'camera' && !r.matchHow);
    if (!missing.length) return { created: 0, sent: 0, errors: [] };
    const recs = genRecs(missing, date, project);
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
  // Log da descarga na planilha: status de descarga na linha de cada REC + aba "Descarga <projeto>" com todos os arquivos.
  'POST /api/enviar-log': async (b) => sendLog(b),
  'GET /api/gerar-progresso': async () => ({ progress: genProgress }),
  'POST /api/agenda': async (b) => {
    if (b.sync) await syncAgendas(!!b.forcar);
    const online = fs.readdirSync(AG_ONLINE).filter((f) => /\.(csv|json)$/i.test(f)).map((f) => f.replace(/\.(csv|json)$/i, ''));
    return { entries: agendaOf(b.project || ''), imported: (agendas[b.project || ''] || []).length, sync: { at: agSync.at, error: agSync.error, projects: online } };
  },
  'POST /api/agenda/importar': async (b) => {
    const list = agenda.parse(b.text);
    if (!list.length) throw new Error('Não achei dias na agenda. Use as colunas Data;Início;Fim;Local;Pessoas;Observação (baixe o modelo).');
    const p = b.project || '';
    agendas[p] = b.substituir ? list : [...(agendas[p] || []), ...list];
    jwrite('agenda.json', agendas); return { added: list.length, total: agendas[p].length };
  },
  'POST /api/agenda/limpar': async (b) => { delete agendas[b.project || '']; jwrite('agenda.json', agendas); return {}; },
  'POST /api/dia': async (b) => buildDay(b.date || today(), b.project || ''),
  'POST /api/relatorio': async (b) => makeReport(b.date || today(), b.project || '', { miniaturas: !!b.miniaturas, web: !!b.web }),
  'POST /api/registro/importar': async (b) => {
    const rows = reg.fromCsv(b.csv || '');
    if (!rows.length) throw new Error('Não achei linhas no CSV.');
    const m = new Map(imported.map((e) => [e.id, e])); rows.forEach((e) => m.set(e.id, e));
    imported = [...m.values()]; jwrite('registro-importado.json', imported); return { added: rows.length, total: imported.length };
  },
  'POST /api/registro/limpar': async () => { imported = []; jwrite('registro-importado.json', imported); return {}; },
};

const extras = require('./lib/extras')({
  DATA, REPORTS, PONTE_REG, THUMBS, VERSION, progress, signal, queue, notas, fiscal, TAGS, notaKey,
  config: () => config, setConfig: (x) => { config = { ...config, ...x }; jwrite('config.json', config); return config; },
  offloads: () => offloads, saveOffloads, jread, jwrite, safe, today, pump, enqueueTask, buildDay, makeReport, sendLog, preflight,
  listVolumes, volumeRoots, allowed, agendaOf, cardFolder, slotOf, thumb, eject, notify, fsInfo, chooseFolder, busy: () => !!current,
});
Object.assign(routes, extras.routes);

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const key = `${req.method} ${url.pathname}`;
  if (routes[key]) {
    if (req.headers.origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.origin)) return send(res, 403, { error: 'origem não permitida' });
    try { const b = req.method === 'POST' ? JSON.parse((await body(req)) || '{}') : {}; send(res, 200, await routes[key](b)); }
    catch (e) { send(res, 400, { error: e.message }); }
    return;
  }
  if (req.method === 'GET' && (url.pathname === '/api/miniatura' || url.pathname === '/api/video')) {
    const f = url.searchParams.get('f');
    if (!allowed(f) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    if (url.pathname === '/api/video') return streamFile(req, res, f, ({ '.mp4': 'video/mp4', '.wav': 'audio/wav', '.bwf': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aif': 'audio/aiff', '.aiff': 'audio/aiff' })[path.extname(f).toLowerCase()] || 'video/quicktime');
    const t = await thumb(f).catch(() => null);
    if (!t) { res.writeHead(204); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=86400' });
    return fs.createReadStream(t).pipe(res);
  }
  if (url.pathname === '/agenda-modelo.csv') { res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="agenda-modelo.csv"' }); return res.end(agenda.TEMPLATE); }
  let p = decodeURIComponent(url.pathname), dir = PUB;
  if (p.startsWith('/relatorios/')) { dir = REPORTS; p = p.slice('/relatorios'.length); }
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(dir, p));
  if (!file.startsWith(dir + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  const h = { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' };
  if (dir === REPORTS && !/\.html$/.test(file)) h['Content-Disposition'] = `attachment; filename="${path.basename(file)}"`;
  res.writeHead(200, h);
  fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`VMS Log v${VERSION} em http://localhost:${PORT}`));
