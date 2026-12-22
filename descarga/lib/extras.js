// VMS Log 3.0: controle dos cartões, reconferir, busca, notas, fiscal, proxies, transcrição, DaVinci, nuvem, fluxos e fechamento do dia.
// Regra do app: NADA aqui roda sozinho. Cada função só começa com o clique da pessoa.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { hashFile, listFiles, readChunks } = require('./copy');
const { readMhl } = require('./mhl');
const { probe, isMedia, VIDEO_EXT, fmtDur } = require('./media');
const report = require('./report');
const ff = require('./ff');
const qc = require('./qc');
const mont = require('./montagem');
const davinci = require('./davinci');
const tr = require('./transcreve');

module.exports = (x) => {
  const { DATA, jread, jwrite, progress, signal, queue, notas, fiscal, safe } = x;
  const TRANS = path.join(DATA, 'transcricoes'), DV = path.join(DATA, 'davinci'), SM = path.join(DATA, 'miniaturas-p');
  for (const d of [TRANS, DV, SM]) fs.mkdirSync(d, { recursive: true });
  const catalogo = jread('catalogo.json', { discos: {} });
  const isBraw = (f) => /\.braw$/i.test(f), exists = (p) => { try { return fs.statSync(p); } catch { return null; } };
  const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
  const day = (b) => ({ date: isDate(b.date) ? b.date : x.today(), project: String(b.project || '').trim() });
  const dBr = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  // Disco de um caminho: a raiz do volume; fora dos volumes, o disco interno.
  const diskOf = (p) => { const r = path.resolve(p); for (const root of x.volumeRoots().map((v) => path.resolve(v))) if (r.startsWith(root + path.sep)) return path.join(root, r.slice(root.length + 1).split(path.sep)[0]); return 'Disco interno'; };
  const diskOn = (d) => d === 'Disco interno' || !!exists(d);
  const openCopy = (r, prefer) => { const l = r.files.filter((f) => f.ok && exists(f.file)); return (l.find((f) => f.root === prefer) || l[0])?.file || ''; };
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

  // ---------- Pode formatar? ----------
  // Verde: cada arquivo que está no cartão AGORA tem cópia conferida em 2 discos diferentes. O app nunca apaga nada.
  async function cardSafety(root) {
    const files = await listFiles(root), byKey = new Map(), missing = [], one = []; let bytes = 0, checked = new Set(), trust = new Set();
    for (const o of x.offloads()) for (const g of o.files) {
      if (!g.xxh64) continue; const k = `${path.basename(g.rel)}|${g.size}`;
      for (const d of o.dests || []) if (g.copies?.[d.folder] === 'ok') byKey.set(k, [...(byKey.get(k) || []), { mtime: g.mtime, disk: diskOf(d.root), file: path.join(d.folder, g.rel), hash: g.xxh64 }]);
    }
    for (const f of files) {
      bytes += f.size; const disks = new Set();
      for (const c of byKey.get(`${path.basename(f.rel)}|${f.size}`) || []) {
        if (Math.abs(new Date(c.mtime) - new Date(f.mtime)) > 2000) continue; // outro clip com o mesmo nome
        if (diskOn(c.disk)) { if (exists(c.file)?.size !== f.size) continue; checked.add(c.disk); } else trust.add(c.disk);
        disks.add(c.disk);
      }
      if (!disks.size) missing.push(f.rel); else if (disks.size < 2) one.push(f.rel);
    }
    const level = !files.length ? 'vazio' : missing.length ? 'nao' : one.length ? 'quase' : 'pode';
    const nm = (s) => [...s].map((d) => path.basename(d)).join(', ');
    const text = { vazio: 'O cartão está vazio.', nao: `NÃO formate: ${plural(missing.length, 'arquivo ainda não foi copiado', 'arquivos ainda não foram copiados')}.`, quase: `Espere: ${plural(one.length, 'arquivo tem', 'arquivos têm')} uma cópia só. Faça o backup em outro HD.`, pode: `Pode formatar: ${plural(files.length, 'arquivo', 'arquivos')} em 2 discos, conferidos.` }[level];
    return { path: root, name: path.basename(root), files: files.length, bytes, level, text, missing: missing.slice(0, 20), one: one.slice(0, 20), disks: nm(new Set([...checked, ...trust])), note: trust.size ? `${nm(trust)} não está ligado agora: vale o que foi conferido na última cópia.` : '' };
  }

  // ---------- Reconferir um HD ----------
  function findCards(root, depth = 8) {
    const out = [];
    (function walk(d, n) { let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } if (es.some((e) => e.isDirectory() && e.name === 'ascmhl')) out.push(d); if (n > 0) for (const e of es) if (e.isDirectory() && !e.name.startsWith('.') && !/^(ascmhl|Proxy|_RELATORIOS|_DAVINCI)$/.test(e.name)) walk(path.join(d, e.name), n - 1); })(root, depth);
    return out;
  }
  const otherHash = async (file, algo, tick) => { const h = crypto.createHash(algo); await readChunks(file, (b) => { h.update(b); tick(b.length); }, signal); return h.digest('hex'); };
  async function recheck(root, t) {
    const cards = findCards(root); if (!cards.length) throw new Error('não achei nenhuma lista MHL nessa pasta (ela é criada na descarga, na pasta de cada cartão)');
    const work = cards.map((dir) => ({ dir, list: readMhl(dir) })), p = t.progress;
    Object.assign(p, { label: 'Reconferindo', total: work.reduce((n, w) => n + w.list.reduce((m, f) => m + Math.max(0, exists(path.join(w.dir, f.rel))?.size || 0), 0), 0), filesTotal: work.reduce((n, w) => n + w.list.length, 0) });
    const tick = t.newTick(), res = { root, at: new Date().toISOString(), ok: 0, changed: [], missing: [], extra: [], cards: work.length };
    for (const w of work) {
      const known = new Set(w.list.map((f) => f.rel)), bad = new Map();
      for (const f of w.list) {
        t.check(); const file = path.join(w.dir, f.rel), rel = path.relative(root, file) || f.rel; p.file = rel; p.card = path.basename(w.dir);
        const st = exists(file);
        if (!st) { res.missing.push(rel); bad.set(f.rel, 'pendente'); }
        else {
          let h; try { h = f.algo === 'xxh64' ? await hashFile(file, tick, signal) : await otherHash(file, f.algo, tick); } catch (e) { if (signal.cancelled) throw e; h = 'ilegível'; }
          if (h === f.hash) res.ok++; else { res.changed.push(rel); bad.set(f.rel, 'erro'); }
        }
        p.filesDone++; p.recent = [{ rel, ok: !bad.has(f.rel), size: st?.size || 0 }, ...(p.recent || [])].slice(0, 6);
      }
      for (const f of await listFiles(w.dir)) { const r = f.rel.split(path.sep).join('/'); if (!known.has(r) && !/^Proxy\//.test(r)) res.extra.push(path.relative(root, path.join(w.dir, f.rel))); }
      // Atualiza o histórico: o que estragou volta a contar como “falta” e o Refazer conserta a partir de outra cópia boa.
      for (const o of x.offloads()) { const d = o.dests?.find((y) => path.resolve(y.folder) === path.resolve(w.dir)); if (!d) continue; for (const f of o.files) { const b = bad.get(f.rel.split(path.sep).join('/')); if (b) f.copies[d.folder] = b; } d.verified = o.files.filter((f) => f.copies[d.folder] === 'ok').length; d.pending = o.files.length - d.verified; d.ok = !d.pending; d.rechecked = res.at; if (!d.ok && o.status === 'ok') o.status = 'com erros'; }
    }
    x.saveOffloads(); jwrite('reconferencias.json', [res, ...jread('reconferencias.json', [])].slice(0, 30));
    const bad = res.changed.length + res.missing.length;
    return { ok: !bad, result: { tipo: 'reconferir', ...res }, msg: bad ? `${path.basename(root)}: ${plural(res.changed.length, 'arquivo mudou', 'arquivos mudaram')} e ${plural(res.missing.length, 'sumiu', 'sumiram')}. ${res.ok} continuam iguais.` : `${path.basename(root)}: os ${res.ok} arquivos estão iguais ao dia da cópia.${res.extra.length ? ` ${res.extra.length} são novos (não vieram da descarga).` : ''}` };
  }

  // ---------- Busca (também em HD desligado) ----------
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const transFile = (key) => path.join(TRANS, key.replace(/[^\w.-]/g, '_') + '.json');
  const readTrans = (key) => { try { return JSON.parse(fs.readFileSync(transFile(key), 'utf8')); } catch { return null; } };
  function search(q, limit = 300) {
    const words = norm(q).split(/\s+/).filter(Boolean); if (!words.length) return { items: [], total: 0 };
    const map = new Map(), disks = new Map(), on = (d) => { if (!disks.has(d)) disks.set(d, diskOn(d)); return disks.get(d); };
    for (const o of x.offloads()) for (const f of o.files) {
      const key = x.notaKey(f), n = notas[key] || {}, t = isMedia(f.rel) ? readTrans(key) : null, tt = t ? t.segs.map((s) => s.text).join(' ') : '';
      const hay = norm([f.rel, o.card, o.project, o.participant, o.date, dBr(o.date), o.camLetter && 'cam ' + o.camLetter, o.volume, n.text, x.TAGS[n.tag], f.media?.codec, f.media?.scene, tt].join(' '));
      if (!words.every((w) => hay.includes(w))) continue;
      const e = map.get(key) || { key, name: path.basename(f.rel), rel: f.rel, size: f.size, project: o.project, participant: o.participant || '', date: o.date, card: o.card, dur: fmtDur(f.media?.durationSec), nota: n.text || '', stars: n.stars || 0, copies: [] };
      if (tt && !e.fala) { const s = t.segs.find((s) => words.some((w) => norm(s.text).includes(w))); if (s) e.fala = s.text; }
      for (const d of o.dests || []) if (f.copies?.[d.folder] === 'ok' && !e.copies.some((c) => c.file === path.join(d.folder, f.rel))) e.copies.push({ disk: path.basename(diskOf(d.root)), on: on(diskOf(d.root)), file: path.join(d.folder, f.rel) });
      map.set(key, e);
    }
    const seen = new Set([...map.values()].flatMap((e) => e.copies.map((c) => c.file)));
    for (const [root, d] of Object.entries(catalogo.discos)) for (const f of d.files) {
      const file = path.join(root, f.rel); if (seen.has(file) || !words.every((w) => norm(f.rel).includes(w))) continue;
      const k = `${path.basename(f.rel)}|${f.size}`, e = map.get(k) || { key: k, name: path.basename(f.rel), rel: f.rel, size: f.size, date: String(f.mtime).slice(0, 10), project: '', participant: '', card: '', dur: fmtDur(f.dur), nota: '', stars: 0, copies: [], catalogo: true };
      e.copies.push({ disk: path.basename(diskOf(root)), on: on(diskOf(root)), file }); map.set(k, e);
    }
    const items = [...map.values()].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
    for (const e of items.slice(0, limit)) for (const c of e.copies) c.here = c.on && !!exists(c.file);
    return { total: items.length, items: items.slice(0, limit), catalogos: Object.entries(catalogo.discos).map(([r, d]) => ({ root: r, name: path.basename(r), at: d.at, files: d.files.length })) };
  }
  async function catalog(root, t) {
    Object.assign(t.progress, { label: 'Catalogando', file: 'listando os arquivos…' });
    const list = (await listFiles(root)).filter((f) => isMedia(f.rel) || f.size > 50e6); t.progress.filesTotal = list.length; t.progress.total = list.length;
    const files = []; for (const f of list) { await t.wait(); t.check(); t.progress.file = f.rel; const m = VIDEO_EXT.has(path.extname(f.rel).toLowerCase()) ? probe(path.join(root, f.rel)) : null; files.push({ rel: f.rel, size: f.size, mtime: f.mtime, dur: m?.durationSec ? Math.round(m.durationSec) : undefined, tc: m?.tcIn }); t.progress.filesDone++; t.progress.done++; }
    catalogo.discos[root] = { at: new Date().toISOString(), files }; jwrite('catalogo.json', catalogo);
    return { msg: `${path.basename(root)} catalogado: ${files.length} arquivos. Agora dá para buscar mesmo com ele desligado.` };
  }

  // ---------- Miniaturas pequenas para o relatório ----------
  async function smallThumb(file) {
    const st = exists(file); if (!st) return ''; const out = path.join(SM, crypto.createHash('sha1').update(file + st.size + st.mtimeMs).digest('hex').slice(0, 20) + '.jpg'); if (exists(out)) return out;
    const png = await x.thumb(file).catch(() => null); if (!png) return '';
    if (process.platform === 'darwin') await new Promise((r) => execFile('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '70', '-Z', '360', png, '--out', out], () => r()));
    if (!exists(out)) { try { await ff.run(['-v', 'error', '-y', '-i', png, '-vf', 'scale=360:-2', '-q:v', '5', out]); } catch { return ''; } }
    return exists(out) ? out : '';
  }
  async function smallThumbs(log, onOne) {
    const rows = log.rows.filter((r) => r.isClip && r.mediaKind !== 'audio'); let i = 0;
    await Promise.all([0, 1].map(async () => { while (i < rows.length) { const r = rows[i++]; if (signal.cancelled) return; const f = openCopy(r); if (f) r.thumb = await smallThumb(f); onOne?.(i, rows.length, r.name); } }));
  }

  // ---------- Clips do dia ----------
  async function dayRows(b, { media = true } = {}) {
    const d = day(b), log = await x.buildDay(d.date, d.project), keys = b.keys?.length ? new Set(b.keys) : null;
    return { ...d, log, rows: log.rows.filter((r) => (!media || r.isClip) && (!keys || keys.has(r.key))) };
  }
  const noDisk = 'nenhum clip deste dia está num HD ligado agora. Ligue o HD com os arquivos e tente de novo.';

  // ---------- Fiscal ----------
  async function doFiscal(b, t) {
    const { rows, date } = await dayRows(b), list = rows.map((r) => ({ r, f: openCopy(r) })).filter((y) => y.f && (b.refazer || !fiscal[y.r.key])), p = t.progress;
    const offline = rows.filter((r) => !openCopy(r)).length; if (rows.length && offline === rows.length) throw new Error(noDisk);
    const sum = list.reduce((n, y) => n + (y.r.durationSec || 1), 0) || 1; let base = 0; Object.assign(p, { label: 'Fiscal', filesTotal: list.length, total: 1000 });
    for (const { r, f } of list) {
      await t.wait(); t.check(); p.file = r.name; const w = r.durationSec || 1;
      try { fiscal[r.key] = { name: r.name, ...(await qc.analyze(f, { durationSec: r.durationSec, fps: r.fps }, { signal, onProgress: (k) => { p.done = Math.round((base + w * k) / sum * 1000); } })) }; }
      catch (e) { if (signal.cancelled) throw e; p.errors.push(`${r.name}: não consegui analisar (${e.message})`); }
      base += w; p.done = Math.round(base / sum * 1000); p.filesDone++; p.recent = [{ rel: r.name, ok: !fiscal[r.key]?.problems?.some((q) => q.kind !== 'info'), size: r.size }, ...(p.recent || [])].slice(0, 6); jwrite('fiscal.json', fiscal);
    }
    const all = rows.filter((r) => fiscal[r.key]).map((r) => ({ key: r.key, name: r.name, cam: r.camLetter, tcIn: r.tcIn, fps: r.fps, ...fiscal[r.key] })), bad = all.filter((y) => y.problems.some((q) => q.kind !== 'info'));
    return { ok: !p.errors.length, result: { tipo: 'fiscal', date, items: all }, msg: `Fiscal: ${plural(all.length, 'clip olhado', 'clips olhados')}, ${bad.length ? plural(bad.length, 'com problema', 'com problema') : 'nenhum problema'}.${all.some((y) => /^BRAW/.test(y.image)) ? ' Nos BRAW eu confiro só o som.' : ''}${offline ? ` ${offline} em HD desligado ficaram de fora.` : ''}` };
  }

  // ---------- Proxies ----------
  const proxyOf = (file) => { const d = path.join(path.dirname(file), 'Proxy'), b = path.basename(file).replace(/\.[^.]+$/, ''); return ['.mov', '.mp4'].map((e) => path.join(d, b + e)).find((f) => exists(f)?.size > 0) || ''; };
  async function doProxies(b, t) {
    const { rows, date } = await dayRows(b), p = t.progress, vids = rows.filter((r) => r.mediaKind !== 'audio').map((r) => ({ r, f: openCopy(r, b.root) })).filter((y) => y.f);
    if (rows.length && !vids.length) throw new Error(noDisk);
    const braw = vids.filter((y) => isBraw(y.f) && !proxyOf(y.f)), list = vids.filter((y) => !isBraw(y.f) && !proxyOf(y.f)), tot = list.reduce((n, y) => n + (y.r.durationSec || 1), 0) || 1, folders = new Set(vids.map((y) => path.dirname(y.f)));
    Object.assign(p, { label: 'Proxies', filesTotal: list.length, total: 1000 }); let base = 0, made = 0;
    for (const { r, f } of list) {
      await t.wait(); t.check(); p.file = r.name; const dir = path.join(path.dirname(f), 'Proxy'), out = path.join(dir, path.basename(f).replace(/\.[^.]+$/, '') + '.mov'), tmp = out + '.parte.mov'; fs.mkdirSync(dir, { recursive: true });
      const enc = await encoder();
      try {
        await ff.run(['-v', 'error', '-stats', '-y', '-i', f, '-map', '0:v:0', '-map', '0:a?', '-vf', "scale='min(1920,iw)':-2", ...enc, '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', '-b:a', '160k', ...(r.tcIn ? ['-timecode', r.tcIn] : []), tmp], { signal, onTime: (s) => { p.done = Math.round((base + Math.min(s, r.durationSec || s)) / tot * 1000); } });
        fs.renameSync(tmp, out); made++;
      } catch (e) { fs.rmSync(tmp, { force: true }); if (signal.cancelled) throw e; p.errors.push(`${r.name}: ${e.message}`); }
      base += r.durationSec || 1; p.done = Math.round(base / tot * 1000); p.filesDone++;
    }
    return { ok: !p.errors.length, result: { tipo: 'proxies', date, made, braw: braw.length, folders: [...folders] }, msg: `Proxies: ${made} feitos${vids.length - list.length - braw.length ? `, ${vids.length - list.length - braw.length} já existiam` : ''}.${braw.length ? ` ${plural(braw.length, 'BRAW precisa', 'BRAW precisam')} do Blackmagic Proxy Generator (use o botão dele).` : ''}` };
  }
  let encP; const encoder = () => (encP ||= (async () => { // chip de vídeo do Mac quando funciona de verdade; senão x264
    const vt = ['-c:v', 'h264_videotoolbox', '-b:v', '8M'];
    if (process.platform === 'darwin') { try { await ff.run(['-v', 'error', '-f', 'lavfi', '-i', 'color=s=640x360:d=0.2', ...vt, '-pix_fmt', 'yuv420p', '-f', 'null', '-']); return vt; } catch {} }
    return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22'];
  })());

  // ---------- Transcrição ----------
  async function doTranscribe(b, t) {
    const p = t.progress; if (!tr.ready(DATA)) { await tr.install(DATA, t); t.check(); if (!tr.ready(DATA)) throw new Error('o transcritor não ficou completo; tente de novo'); }
    const { rows, date } = await dayRows(b), have = rows.map((r) => ({ r, f: openCopy(r) })).filter((y) => y.f); if (rows.length && !have.length) throw new Error(noDisk);
    const list = have.filter((y) => b.refazer || !readTrans(y.r.key)), tot = list.reduce((n, y) => n + (y.r.durationSec || 1), 0) || 1; let base = 0, done = 0, none = 0;
    Object.assign(p, { label: 'Transcrevendo', filesDone: 0, filesTotal: list.length, done: 0, total: 1000, speed: 0, eta: 0 }); const t0 = Date.now(), p0 = signal.pausedMs;
    for (const { r, f } of list) {
      await t.wait(); t.check(); p.file = r.name;
      try {
        if (!(await ff.info(f)).audio) { none++; continue; }
        const segs = await tr.transcribe(DATA, f, { signal, onSec: (s) => { const k = (base + s) / tot; p.done = Math.min(1000, Math.round(k * 1000)); const el = (Date.now() - t0 - (signal.pausedMs - p0)) / 1000; p.eta = k > .02 ? el / k - el : 0; } });
        fs.writeFileSync(transFile(r.key), JSON.stringify({ key: r.key, name: r.name, at: new Date().toISOString(), segs })); done++;
      } catch (e) { if (signal.cancelled) throw e; p.errors.push(`${r.name}: ${e.message}`); }
      base += r.durationSec || 1; p.filesDone++;
    }
    return { ok: !p.errors.length, result: { tipo: 'transcricao', date }, msg: `Transcrição: ${plural(done, 'clip novo', 'clips novos')}${have.length - list.length ? `, ${have.length - list.length} já estavam prontos` : ''}${none ? `, ${none} sem trilha de som` : ''}.` };
  }

  // ---------- Marcações e cortes (ponte do VMSLink) ----------
  const PONTE = process.env.DESCARGA_PONTE_HTTP || 'http://localhost:9911';
  async function fromPonte(kind, date) {
    const out = new Map(), file = path.join(x.PONTE_REG, `${kind === 'marcas' ? 'MARCAS' : 'CORTES'}-${date}.json`); let extra = {};
    const put = (l) => { for (const m of l || []) out.set(m.id || `${m.at}|${m.pgm}`, m); };
    try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (Array.isArray(j)) put(j); else { put(j.cortes); extra = j; } } catch {}
    try { const j = await (await fetch(`${PONTE}/api/${kind}?dia=${date}`, { signal: AbortSignal.timeout(2500) })).json(); put(j[kind]); extra = { ...extra, ...j }; } catch {}
    return { list: [...out.values()].filter((m) => !m.date || m.date === date).sort((a, b) => a.at - b.at), extra };
  }

  // ---------- DaVinci ----------
  function savePlan(plan, name, clips) {
    const dir = path.join(DV, safe(plan.project)); fs.mkdirSync(dir, { recursive: true }); const f = safe(name);
    const luaFile = path.join(dir, f + '.lua'), xml = path.join(dir, f + '.fcpxml'); fs.writeFileSync(luaFile, davinci.toLua(plan)); fs.writeFileSync(xml, davinci.toFcpxml(plan));
    const copies = []; // junto dos arquivos, para levar no HD até o computador da edição
    for (const root of new Set(clips.map((c) => c.root))) { try { const d = path.join(root, safe(plan.project), '_DAVINCI'); fs.mkdirSync(d, { recursive: true }); fs.copyFileSync(luaFile, path.join(d, f + '.lua')); fs.copyFileSync(xml, path.join(d, f + '.fcpxml')); copies.push(d); } catch {} }
    return { lua: luaFile, fcpxml: xml, copies };
  }
  async function deliver(plan, name, b, t) {
    const n = plan.timelines.reduce((k, y) => k + y.items.length, 0); if (!n) throw new Error('não sobrou nenhum trecho para montar');
    for (const c of plan.clips) c.proxy = c.audio ? '' : proxyOf(c.path); plan.useCurrent = !!b.projetoAberto;
    const files = savePlan(plan, name, plan.clips); let r = { ok: true, msg: 'Arquivos prontos para importar no DaVinci (script e FCPXML).' };
    if (b.abrir !== false) { if (t) Object.assign(t.progress, { label: 'DaVinci', file: 'montando dentro do DaVinci…', done: 0, total: 0 }); r = await davinci.send(plan, files.lua); }
    for (const w of r.warn || []) t?.progress.notes.push(w);
    return { ok: r.ok, msg: r.msg, files, timelines: plan.timelines.filter((y) => y.items.length).map((y) => ({ name: y.name, trechos: y.items.length })), stats: plan.stats };
  }
  async function dayClips(b, { snd = true } = {}) {
    const { rows, date, project } = await dayRows(b), clips = rows.filter((r) => snd || r.mediaKind !== 'audio').map((r) => mont.toClip(r, b.root)).filter(Boolean).filter((c) => c.sec > 0);
    if (!clips.length) throw new Error(rows.length ? noDisk : `nenhum clip descarregado em ${dBr(date)}${project ? ` no projeto ${project}` : ''}.`);
    return { clips, date, project: project || clips[0].project || rows[0].project, fora: rows.length - clips.length };
  }
  const tail = (r, fora) => `${r.msg}${fora ? ` ${plural(fora, 'clip ficou', 'clips ficaram')} de fora: HD desligado ou clip sem duração.` : ''}`;
  async function doDay(b, t) { const { clips, date, project, fora } = await dayClips(b), m = (await fromPonte('marcas', date)).list; const r = await deliver(mont.planDay(project, date, clips, m), `Dia ${date}`, b, t); return { ok: r.ok, msg: tail(r, fora), result: { tipo: 'davinci', ...r, marcas: m.length } }; }
  async function doCuts(b, t) {
    const { clips, date, project, fora } = await dayClips(b, { snd: false }), { list, extra } = await fromPonte('cortes', date);
    if (!list.length) throw new Error(`não há cortes da ATEM guardados em ${dBr(date)}. A ponte do VMSLink (versão nova) precisa estar ligada e conectada na ATEM durante a gravação`);
    const map = b.mapa && Object.keys(b.mapa).length ? b.mapa : x.config().mapaAtem || { 1: 'A', 2: 'B', 3: 'C', 4: 'D' }; x.setConfig({ mapaAtem: map });
    const plan = mont.planCuts(project, date, clips, list, map, { ajuste: Math.round(+b.ajuste || 0), nomes: extra.entradas || {} }), s = plan.stats, r = await deliver(plan, `Corte ATEM ${date}`, b, t);
    return { ok: r.ok, msg: tail(r, fora), result: { tipo: 'davinci', ...r, detalhe: `${s.trechos} trechos: ${s.exatos} no quadro exato pelo timecode e ${s.aproximados} pela hora do relógio (podem variar cerca de 1 segundo).${s.semArquivo ? ` ${plural(s.semArquivo, "ponto ficou vazio, marcado", "pontos ficaram vazios, marcados")} em vermelho.` : ''}` } };
  }
  async function doHighlights(b, t) {
    const { clips, date, project, fora } = await dayClips(b, { snd: false }), m = (await fromPonte('marcas', date)).list; if (!m.length) throw new Error(`não há marcações do VMSLink em ${dBr(date)} (botão Marcar durante o REC)`);
    const plan = mont.planMarks(project, date, clips, m, { antes: Math.min(120, Math.max(0, +b.antes || 0)), depois: Math.min(300, Math.max(1, +b.depois || 10)), cores: b.cores?.length ? b.cores : ['Green'] }), s = plan.stats;
    if (!s.trechos) throw new Error(`${m.length} marcações no dia, mas nenhuma das cores escolhidas caiu dentro de um clip descarregado`);
    const out = []; let r = null; if (b.timeline !== false) r = await deliver(plan, `Destaques ${date}`, b, t);
    let mp4 = null; if (b.mp4) mp4 = await renderCuts(plan, `Destaques ${date}`, t);
    if (r) out.push(tail(r, fora)); if (mp4) out.push(mp4.msg);
    return { ok: (r?.ok ?? true) && (mp4?.ok ?? true), msg: out.join(' '), result: { tipo: 'davinci', ...(r || {}), mp4: mp4?.file || '', detalhe: `${s.trechos} trechos de ${s.usadas} marcações.${s.semClip ? ` ${s.semClip} marcações sem clip.` : ''}` } };
  }
  // Vídeo pronto (MP4) com os trechos: usa o original; em BRAW, usa o proxy.
  async function renderCuts(plan, name, t) {
    const by = new Map(plan.clips.map((c) => [c.id, c])), items = plan.timelines[0].items, p = t.progress, tmp = fs.mkdtempSync(path.join(DATA, 'corte-')), enc = await encoder(), parts = []; let skip = 0;
    Object.assign(p, { label: 'Vídeo', filesDone: 0, filesTotal: items.length, done: 0, total: items.length });
    try {
      for (const [i, it] of items.entries()) {
        await t.wait(); t.check(); const c = by.get(it.clip), src = isBraw(c.path) ? proxyOf(c.path) : c.path; p.file = c.name; p.filesDone++; p.done = i; if (!src) { skip++; continue; }
        const f = path.join(tmp, `${String(i).padStart(4, '0')}.mp4`), snd = (await ff.info(src)).audio, len = String((it.out - it.in) / c.fps);
        await ff.run(['-v', 'error', '-y', '-ss', String(it.in / c.fps), '-i', src, ...(snd ? [] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']), '-t', len, '-map', '0:v:0', '-map', snd ? '0:a:0' : '1:a:0', '-vf', `scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:-1:-1,setsar=1,fps=${davinci.fpsTxt(plan.fps)}`, ...enc, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '192k', f], { signal }); parts.push(f);
      }
      if (!parts.length) return { ok: false, file: '', msg: 'O MP4 não saiu: os clips são BRAW e ainda não têm proxy (faça os proxies primeiro).' };
      const list = path.join(tmp, 'lista.txt'); fs.writeFileSync(list, parts.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join('\n')); const dir = path.join(plan.clips[0].root, safe(plan.project), '_DESTAQUES'); fs.mkdirSync(dir, { recursive: true });
      let out = path.join(dir, name + '.mp4'); for (let n = 2; exists(out); n++) out = path.join(dir, `${name} v${n}.mp4`);
      await ff.run(['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out], { signal });
      return { ok: true, file: out, msg: `Vídeo salvo em ${out}.${skip ? ` ${skip} trechos em BRAW sem proxy ficaram de fora.` : ''}` };
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  async function doText(b, t) {
    if (!b.trechos?.length) throw new Error('escolha pelo menos uma frase');
    const { clips, project } = await dayClips({ ...b, keys: [...new Set(b.trechos.map((y) => y.key))] }); const name = safe(b.nome) || `Entrevista ${day(b).date}`;
    const r = await deliver(mont.planText(project, name, clips, b.trechos), name, b, t); return { ok: r.ok, msg: r.msg, result: { tipo: 'davinci', ...r } };
  }

  // ---------- Fechamento do dia ----------
  async function closing(b) {
    const { date, project } = day(b), log = await x.buildDay(date, project), items = [], add = (level, text) => items.push({ level, text }), t = log.totals;
    const got = norm([...log.cards.map((c) => c.participant), ...log.rows.map((r) => r.participant)].join(' | ')), want = [...new Set(log.dayAgenda.map((e) => e.participant).filter(Boolean))];
    for (const w of want) got.includes(norm(w)) ? add('ok', `${w}: ${plural(log.rows.filter((r) => r.isClip && norm(r.participant).includes(norm(w))).length, 'clip', 'clips')} no HD.`) : add('erro', `${w} está na agenda e não tem nenhum arquivo descarregado.`);
    if (!log.rows.length) add('erro', 'Nenhum cartão descarregado neste dia.');
    if (log.orphanRecs.length) add('erro', `${plural(log.orphanRecs.length, 'REC sem arquivo', 'RECs sem arquivo')}: ${log.orphanRecs.slice(0, 5).map((r) => `CAM ${r.camera || r.camLabel || '?'} ${r.start || r.tcIn || ''}`.trim()).join(', ')}${log.orphanRecs.length > 5 ? '…' : ''}. Falta descarregar um cartão?`);
    const lone = log.cards.filter((c) => new Set(c.dests.filter((d) => d.ok).map((d) => diskOf(d.root))).size < 2);
    if (lone.length) add('alerta', `Só uma cópia: ${lone.map((c) => c.card).join(', ')}. Faça o backup em outro HD.`); else if (log.cards.length) add('ok', 'Todos os cartões estão em 2 discos.');
    if (t.notOk) add('erro', `${plural(t.notOk, 'arquivo não passou', 'arquivos não passaram')} na conferência. Use “Refazer o que falta”.`);
    if (t.damaged) add('alerta', `${plural(t.damaged, 'clip veio danificado', 'clips vieram danificados')} do cartão.`);
    const norec = log.rows.filter((r) => r.isClip && r.mediaKind === 'camera' && !r.matchHow).length; if (norec && t.recs) add('aviso', `${plural(norec, 'clip sem REC', 'clips sem REC')} no registro do VMSLink.`);
    const prob = log.rows.filter((r) => fiscal[r.key]?.problems?.some((q) => q.kind !== 'info')); if (prob.length) add('alerta', `Fiscal achou problema em ${prob.map((r) => r.name).slice(0, 4).join(', ')}${prob.length > 4 ? '…' : ''}.`);
    if (!items.some((i) => i.level !== 'ok')) add('ok', 'Dia fechado sem pendência.');
    const head = `${dBr(date)}: ${plural(t.clips, 'clip', 'clips')}, ${t.durationTxt || '0'} de câmera, ${report.gb(t.bytes)}, ${plural(log.cards.length, 'cartão', 'cartões')}.`, bad = items.filter((i) => i.level === 'erro' || i.level === 'alerta');
    return { date, project, head, items, pending: bad.length, warnings: log.warnings, text: [head, ...(bad.length ? bad.map((i) => '- ' + i.text) : ['Tudo certo, sem pendência.'])].join('\n') };
  }
  const sendClosing = async (c) => { const n = await x.notify({ title: `Fechamento${c.project ? ' ' + c.project : ''}`, body: c.text, ok: !c.pending, voice: c.pending ? `Fechamento do dia com ${plural(c.pending, 'pendência', 'pendências')}.` : 'Dia fechado sem pendência.' }); return n.channels; };

  // ---------- Nuvem (pasta sincronizada do Google Drive, iCloud, Dropbox…) ----------
  function clouds() {
    const h = os.homedir(), out = [], add = (p, name) => { if (exists(p) && !out.some((y) => y.path === p)) out.push({ path: p, name }); };
    try { for (const e of fs.readdirSync(path.join(h, 'Library/CloudStorage'))) if (!e.startsWith('.')) { const p = path.join(h, 'Library/CloudStorage', e), my = ['Meu Drive', 'My Drive'].map((n) => path.join(p, n)).find(exists); add(my || p, e.replace(/^GoogleDrive-?.*/, 'Google Drive').replace(/^OneDrive.*/, 'OneDrive')); } } catch {}
    add(path.join(h, 'Library/Mobile Documents/com~apple~CloudDocs'), 'iCloud Drive'); add(path.join(h, 'Dropbox'), 'Dropbox'); if (process.env.DESCARGA_NUVEM) add(process.env.DESCARGA_NUVEM, 'Nuvem de teste'); return out;
  }
  async function doCloud(b, t) {
    const dest = b.pasta || x.config().nuvem; if (!dest || !exists(dest)) throw new Error('escolha a pasta da nuvem (Google Drive, iCloud ou Dropbox instalado no Mac)'); x.setConfig({ nuvem: dest });
    const { date, project, rows } = await dayRows(b), dir = path.join(dest, 'VMS Log', safe(project) || 'Geral', date), list = [], p = t.progress; Object.assign(p, { label: 'Nuvem' });
    if (b.relatorio !== false) { p.file = 'relatório'; const r = await x.makeReport(date, project, { web: true, miniaturas: b.miniaturas !== false }); for (const f of r.paths) list.push([f, path.join(dir, path.basename(f))]); }
    let noProxy = 0; if (b.proxies) for (const r of rows.filter((y) => y.mediaKind !== 'audio')) { const f = openCopy(r), px = f && proxyOf(f); px ? list.push([px, path.join(dir, 'Proxies', r.slot, path.basename(px))]) : noProxy++; }
    if (b.destaques) for (const root of new Set(rows.flatMap((r) => r.files.map((f) => f.root)))) { const d = path.join(root, safe(project), '_DESTAQUES'); try { for (const f of fs.readdirSync(d)) if (f.includes(date) && f.endsWith('.mp4')) list.push([path.join(d, f), path.join(dir, f)]); } catch {} }
    p.total = list.reduce((n, [f]) => n + (exists(f)?.size || 0), 0); p.filesTotal = list.length; const tick = t.newTick();
    for (const [a, z] of list) { await t.wait(); t.check(); p.file = path.basename(a); fs.mkdirSync(path.dirname(z), { recursive: true }); const s = exists(a), e = exists(z); if (e && e.size === s.size && e.mtimeMs >= s.mtimeMs) tick(s.size); else { const fh = await fsp.open(z + '.parte', 'w'); try { await readChunks(a, async (c) => { await fh.write(c, 0, c.length); tick(c.length); }, signal); } catch (er) { await fh.close(); fs.rmSync(z + '.parte', { force: true }); throw er; } await fh.close(); fs.renameSync(z + '.parte', z); } p.filesDone++; }
    return { result: { tipo: 'nuvem', dir }, msg: `${plural(list.length, 'arquivo colocado', 'arquivos colocados')} em ${dir}. O programa da nuvem termina de enviar.${noProxy ? ` ${noProxy} clips sem proxy ficaram de fora.` : ''}` };
  }

  // ---------- Fluxos e “Dia pronto” ----------
  const STEPS = [['cascata', 'Copiar primeiro para o HD 1 e dele para os outros (libera o cartão mais cedo)'], ['ejetar', 'Ejetar cada cartão depois de conferido'], ['fiscal', 'Fiscal de problemas (som e imagem)'], ['proxies', 'Fazer proxies'], ['transcrever', 'Transcrever as falas'], ['relatorio', 'Relatório com miniaturas e página web'], ['planilha', 'Mandar o log de cartões para a planilha'], ['davinci', 'Montar o projeto no DaVinci'], ['nuvem', 'Mandar o relatório para a nuvem'], ['fechamento', 'Fechamento do dia no celular']];
  const fluxos = () => x.config().fluxos || [{ nome: 'Dia pronto', steps: { cascata: true, ejetar: false, relatorio: true, planilha: true, davinci: true, fechamento: true } }];
  function startFlow(b) {
    if (!b.cards?.length) throw new Error('Escolha pelo menos um cartão.'); if (!b.dests?.length) throw new Error('Escolha pelo menos um destino.');
    for (const d of b.dests) if (!exists(d)) throw new Error(`Destino não encontrado: ${d}`);
    const steps = Object.fromEntries(STEPS.map(([k]) => [k, !!b.steps?.[k]])), casc = steps.cascata && b.dests.length > 1, flow = { steps, cards: [], log: [], project: b.project || '', date: b.date || x.today(), dests: b.dests };
    if (b.operator) x.setConfig({ operator: b.operator });
    for (const c of b.cards) queue.push({ kind: 'card', flow, source: c.path, camLetter: c.camLetter, mediaKind: c.mediaKind, card: c.card, participant: c.participant, dests: casc ? [b.dests[0]] : b.dests, project: b.project, date: b.date, operator: b.operator });
    const after = [['fiscal', 'Fiscal de problemas', doFiscal], ['proxies', 'Proxies', doProxies], ['transcrever', 'Transcrição', doTranscribe], ['relatorio', 'Relatório', async (q) => { const r = await x.makeReport(q.date, q.project, { miniaturas: true, web: true }); return { msg: `Salvo em ${plural(r.copiedTo.length, 'HD', 'HDs')}.` }; }], ['planilha', 'Planilha', async (q) => { const r = await x.sendLog(q); return { ok: !r.errors.length, msg: r.errors[0] || `${plural(r.files, 'arquivo', 'arquivos')} na aba “${r.logSheet}”.` }; }], ['davinci', 'DaVinci', doDay], ['nuvem', 'Nuvem', doCloud], ['fechamento', 'Fechamento do dia', async (q) => { const c = await closing(q); const ch = await sendClosing(c); return { ok: !c.pending, msg: `${c.pending ? plural(c.pending, 'pendência', 'pendências') : 'Sem pendência'}. Avisado em: ${ch.join(', ') || 'nenhum canal ligado'}.`, fecho: c }; }]].filter(([k]) => steps[k]);
    // Depois do último cartão: enfileira os backups da cascata e o resto dos passos.
    if (casc || after.length) queue.push({ kind: 'tarefa', title: 'Próximos passos', card: 'Próximos passos', aviso: false, flow, fn: async () => {
      const jobs = [];
      if (casc) { const others = b.dests.slice(1), ids = new Set(flow.cards.flatMap((c) => [c.ok ? c.id : null, ...c.skippedFrom]).filter(Boolean)); for (const id of ids) { const o = x.offloads().find((y) => y.id === id); if (!o) continue; const ds = others.filter((root) => { const d = o.dests.find((y) => y.root === root); return !d || o.files.some((f) => f.copies[d.folder] !== 'ok'); }); if (ds.length) jobs.push({ kind: 'backup', offloadId: id, dests: ds, card: o.card }); } }
      if (after.length) jobs.push({ kind: 'tarefa', name: 'dia-pronto', title: 'Dia pronto', card: 'Dia pronto', voz: 'Dia pronto', aviso: true, fn: async (t) => {
        const st = after.map(([k, nome]) => ({ k, nome, estado: 'espera', msg: '' })), badCards = flow.cards.filter((c) => !c.ok); let res = null, fecho = null; t.progress.steps = st;
        for (const [i, [, , fn]] of after.entries()) { t.check(); st[i].estado = 'fazendo'; Object.assign(t.progress, { done: 0, total: 0, filesDone: 0, filesTotal: 0, eta: 0, speed: 0, file: '', label: st[i].nome });
          try { const r = await fn({ project: flow.project, date: flow.date }, t); st[i].estado = r.ok === false ? 'atencao' : 'ok'; st[i].msg = r.msg || ''; if (r.result?.tipo === 'davinci') res = r.result; if (r.fecho) fecho = r.fecho; } catch (e) { if (signal.cancelled) throw e; st[i].estado = 'erro'; st[i].msg = e.message; } }
        const bad = st.filter((s) => s.estado !== 'ok').length + badCards.length + flow.log.filter((l) => !l.ok).length;
        return { ok: !bad, result: { tipo: 'fluxo', steps: [...flow.cards.map((c) => ({ nome: `Cartão ${c.card}`, estado: c.ok ? 'ok' : 'erro', msg: c.ok ? 'copiado e conferido' : 'a cópia não terminou bem' })), ...flow.log.map((l) => ({ nome: l.passo, estado: l.ok ? 'ok' : 'atencao', msg: l.msg })), ...st], davinci: res, fecho }, msg: bad ? `Dia pronto com ${plural(bad, 'ponto', 'pontos')} para olhar.` : 'Dia pronto: tudo feito e conferido.' };
      } });
      queue.unshift(...jobs); return { msg: `Seguindo: ${plural(jobs.length, 'passo', 'passos')}.` };
    } });
    x.pump(); return { queued: b.cards.length };
  }

  const task = (name, title, fn, voz) => async (b) => x.enqueueTask({ name, title, voz, fn: (t) => fn(b, t) });
  const okRoot = (p) => { const r = path.resolve(String(p || '')); if (!exists(r)) throw new Error('Pasta não encontrada.'); return r; };
  const luaOk = (p) => { const r = path.resolve(String(p || '')); if (r !== DATA && !r.startsWith(path.resolve(DATA) + path.sep) && !x.allowed(r) && !x.offloads().some((o) => o.dests?.some((d) => r.startsWith(path.resolve(d.root) + path.sep))) && !(x.config().nuvem && r.startsWith(path.resolve(x.config().nuvem)))) throw new Error('arquivo não permitido'); return r; };
  const routes = {
    'GET /api/pode-formatar': async () => { const v = (await x.listVolumes()).filter((y) => y.isCard), out = []; for (const c of v) out.push(await cardSafety(c.path)); return { cards: out }; },
    'POST /api/reconferir': async (b) => { const root = okRoot(b.path); return x.enqueueTask({ name: 'reconferir', title: `Reconferir ${path.basename(root)}`, voz: 'Reconferência', fn: (t) => recheck(root, t) }); },
    'GET /api/reconferencias': async () => ({ list: jread('reconferencias.json', []).map((r) => ({ ...r, changed: r.changed.slice(0, 50), missing: r.missing.slice(0, 50), extra: r.extra.length })) }),
    'POST /api/catalogar': async (b) => { const root = okRoot(b.path); return x.enqueueTask({ name: 'catalogar', title: `Catalogar ${path.basename(root)}`, fn: (t) => catalog(root, t) }); },
    'POST /api/buscar': async (b) => search(b.q),
    'POST /api/mostrar': async (b) => { const f = luaOk(b.path); if (!exists(f)) throw new Error('O arquivo não está aqui agora (HD desligado?).'); if (process.platform !== 'darwin') throw new Error('Mostrar no Finder só funciona no Mac.'); execFile('open', ['-R', f], () => {}); return {}; },
    'POST /api/nota': async (b) => {
      if (!b.key) throw new Error('clip sem identificação'); const n = { ...(notas[b.key] || {}) };
      if ('stars' in b) n.stars = Math.max(0, Math.min(5, Math.round(+b.stars || 0))); if ('tag' in b) n.tag = x.TAGS[b.tag] ? b.tag : ''; if ('text' in b) n.text = String(b.text || '').slice(0, 2000);
      if (!n.stars && !n.tag && !n.text) delete notas[b.key]; else notas[b.key] = { ...n, at: new Date().toISOString() }; jwrite('notas.json', notas); return { nota: notas[b.key] || {} };
    },
    'POST /api/fiscal': task('fiscal', 'Fiscal de problemas', doFiscal), 'POST /api/fiscal-lista': async (b) => { const { rows } = await dayRows(b); return { items: rows.filter((r) => fiscal[r.key]).map((r) => ({ key: r.key, name: r.name, cam: r.camLetter, tcIn: r.tcIn, fps: r.fps, ...fiscal[r.key] })), faltam: rows.filter((r) => !fiscal[r.key]).length }; },
    'POST /api/proxies': task('proxies', 'Proxies', doProxies),
    'POST /api/proxies-braw': async () => { if (process.platform !== 'darwin') throw new Error('Só no Mac.'); await new Promise((ok, no) => execFile('open', ['-a', 'Blackmagic Proxy Generator'], (e) => e ? no(new Error('Não achei o Blackmagic Proxy Generator. Ele vem com o DaVinci Resolve Studio.')) : ok())); return {}; },
    'GET /api/transcritor': async () => ({ pronto: tr.ready(DATA) }), 'POST /api/transcrever': task('transcrever', 'Transcrição', doTranscribe),
    'POST /api/transcricoes': async (b) => { const { rows } = await dayRows(b); return { pronto: tr.ready(DATA), clips: rows.map((r) => ({ key: r.key, name: r.name, cam: r.camLetter, participant: r.participant, duration: r.duration, tcIn: r.tcIn, segs: readTrans(r.key)?.segs.map(({ start, end, text }) => ({ start, end, text })) || null })) }; },
    'GET /api/davinci': async () => ({ ...(await davinci.status()), ffmpeg: !!ff.bin(), mapa: x.config().mapaAtem || { 1: 'A', 2: 'B', 3: 'C', 4: 'D' } }),
    'POST /api/davinci-info': async (b) => { const { date } = day(b), m = await fromPonte('marcas', date), c = await fromPonte('cortes', date), n = {}; for (const y of m.list) n[y.color || 'Green'] = (n[y.color || 'Green'] || 0) + 1; return { marcas: m.list.length, cores: n, cortes: c.list.length, entradas: c.extra.entradas || {}, usadas: [...new Set(c.list.map((y) => String(y.pgm)))] }; },
    'POST /api/davinci-dia': task('davinci', 'Dia no DaVinci', doDay), 'POST /api/davinci-corte': task('davinci', 'Corte da ATEM', doCuts), 'POST /api/davinci-destaques': task('davinci', 'Destaques do dia', doHighlights), 'POST /api/davinci-texto': task('davinci', 'Entrevista por texto', doText),
    'POST /api/fechamento': closing, 'POST /api/fechamento-enviar': async (b) => { const c = await closing(b); return { ...c, canais: await sendClosing(c) }; },
    'GET /api/nuvens': async () => ({ nuvens: clouds(), escolhida: x.config().nuvem || '' }), 'POST /api/nuvem': task('nuvem', 'Enviar para a nuvem', doCloud),
    'GET /api/fluxos': async () => ({ passos: STEPS.map(([k, nome]) => ({ k, nome })), fluxos: fluxos() }),
    'POST /api/fluxos': async (b) => { const nome = String(b.nome || '').trim().slice(0, 40); if (!nome) throw new Error('Dê um nome ao fluxo.'); let l = fluxos().filter((f) => f.nome !== nome); if (!b.apagar) l = [...l, { nome, steps: b.steps || {}, dests: b.dests || undefined, layout: b.layout || undefined }]; x.setConfig({ fluxos: l }); return { fluxos: l }; },
    'POST /api/dia-pronto': async (b) => startFlow(b),
    'GET /api/logo': async () => ({ tem: ['logo.png', 'logo.jpg'].some((f) => exists(path.join(DATA, f))) }),
    'POST /api/logo': async (b) => { for (const f of ['logo.png', 'logo.jpg']) fs.rmSync(path.join(DATA, f), { force: true }); if (!b.data) return { tem: false }; const m = /^data:image\/(png|jpeg);base64,([\w+/=]+)$/.exec(b.data); if (!m) throw new Error('Use uma imagem PNG ou JPG.'); const buf = Buffer.from(m[2], 'base64'); if (buf.length > 5e6) throw new Error('A imagem passa de 5 MB.'); fs.writeFileSync(path.join(DATA, m[1] === 'png' ? 'logo.png' : 'logo.jpg'), buf); return { tem: true }; },
  };
  return { routes, smallThumbs, closing, cardSafety };
};
