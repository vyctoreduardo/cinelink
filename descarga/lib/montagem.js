// Monta os planos de timeline (sem tocar em vídeo nenhum): dia bruto, sincronizado, corte da ATEM, destaques e entrevista por texto.
// O plano vira script do DaVinci e FCPXML em lib/davinci.js.
const fs = require('fs');

const nom = (fps) => Math.round(fps || 25);
// Timecode → quadros (com drop frame quando o clip usa).
function tcFrames(tc, fps, drop) {
  const m = /^(\d+)[:;.](\d+)[:;.](\d+)[:;.](\d+)$/.exec(String(tc || '').trim()); if (!m) return null;
  const n = nom(fps), [h, mi, s, f] = m.slice(1).map(Number), tot = h * 60 + mi;
  return ((tot * 60) + s) * n + f - (drop || /;/.test(tc) ? Math.round(n / 15) * (tot - Math.floor(tot / 10)) : 0);
}
const tcSecs = (tc, fps) => { const m = /^(\d+)[:;.](\d+)[:;.](\d+)[:;.](\d+)$/.exec(String(tc || '').trim()); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / nom(fps) : null; };
const midnight = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const dayPart = (r) => r.participant || 'Geral';

// Linha do logger → clip do plano. O arquivo tem de estar num HD ligado agora; prefer = HD escolhido.
function toClip(r, prefer) {
  const list = (r.files || []).filter((f) => f.ok && fs.existsSync(f.file));
  const f = list.find((x) => x.root === prefer) || list[0]; if (!f) return null;
  const fps = r.fps || 25, frames = r.frames || Math.round((r.durationSec || 0) * fps);
  let t0 = r.startAt ? Date.parse(r.startAt) : null, exact = false;
  const ts = tcSecs(r.tcIn, fps);
  // O timecode da câmera costuma ser a hora do dia: se bate com a hora do arquivo, ele dá o instante com precisão de quadro.
  if (t0 != null && ts != null && Math.abs(midnight(t0) + ts * 1000 - t0) < 3000) { t0 = midnight(t0) + ts * 1000; exact = true; }
  // Relógio da câmera errado: vale o início do REC anotado pelo VMSLink.
  const rec = r.rec?.startIso && r.rec.conn !== 'Arquivo' ? Date.parse(r.rec.startIso) : NaN;
  if (!isNaN(rec) && (t0 == null || Math.abs(rec - t0) > 2500)) { t0 = rec; exact = false; }
  const audio = r.mediaKind === 'audio';
  return { id: r.key, path: f.file, root: f.root, name: r.name, fps: audio ? 0 : fps, frames, sec: r.durationSec || frames / fps, tcIn: r.tcIn || '', drop: !!r.drop, tc0: tcFrames(r.tcIn, fps, r.drop), tcSec: ts, t0, exact, audio,
    slot: r.slot, cam: r.mediaKind === 'camera' ? r.camLetter : r.slot, reel: r.reel, person: dayPart(r), date: r.date, bin: [dayPart(r), r.date, r.slot], res: r.res, channels: r.audioCh || 0, stars: r.stars, tag: r.tag,
    color: r.tag === 'melhor' ? 'Green' : r.tag === 'nao-usar' ? 'Brown' : '', markers: [],
    meta: Object.fromEntries(Object.entries({ Scene: r.scene, Take: r.take, Shot: r.shot, 'Camera #': r.mediaKind === 'camera' ? r.camLetter : '', 'Reel Number': r.reel, Location: r.place, People: r.people || r.participant, 'Good Take': r.good || r.tag === 'melhor' ? 'true' : '', Comments: [r.notaTxt, r.note].filter(Boolean).join(' · ') }).filter(([, v]) => v)) };
}
const order = (a, b) => a.cam.localeCompare(b.cam, 'pt', { numeric: true }) || (a.t0 || 0) - (b.t0 || 0) || a.name.localeCompare(b.name);
function mainFps(clips) { const n = new Map(); for (const c of clips) if (c.fps) n.set(c.fps, (n.get(c.fps) || 0) + c.sec); return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 25; }
function mainRes(clips) { const v = clips.filter((c) => !c.audio && /^\d+x\d+$/.test(c.res)).map((c) => c.res.split('x').map(Number)); return v.length && Math.max(...v.map((x) => x[0])) >= 3840 ? [3840, 2160] : [1920, 1080]; }
const whole = (c) => ({ clip: c.id, in: 0, out: c.frames });

// Marcações do VMSLink em cima dos clips: pelo prefixo (A001) e timecode; senão pela câmera e hora.
const CORES = { Green: 'Destaque', Red: 'Problema', Blue: 'Corte', Purple: 'Escrever' };
function placeMarks(clips, marks) {
  const placed = [], lost = [];
  for (const m of marks) {
    let best = null;
    for (const c of clips) {
      if (c.audio || !c.frames) continue;
      const byPrefix = m.prefix && c.reel ? m.prefix.toUpperCase().slice(0, 4) === c.reel : (m.camId || m.cam || '').toUpperCase().replace(/^CAM\s*/, '').slice(0, 1) === c.cam;
      if (!byPrefix) continue;
      const f = tcFrames(m.tc, c.fps, c.drop); let pos = null;
      if (f != null && c.tc0 != null && f >= c.tc0 && f < c.tc0 + c.frames && (!m.at || c.t0 == null || Math.abs(m.at - c.t0) < 20 * 3600e3)) pos = f - c.tc0;
      else if (m.at && c.t0 != null && m.at >= c.t0 && m.at < c.t0 + c.sec * 1000) pos = Math.round((m.at - c.t0) / 1000 * c.fps);
      if (pos != null) { best = { mark: m, clip: c, frame: pos }; if (f != null) break; }
    }
    if (best) { placed.push(best); best.clip.markers.push({ frame: best.frame, color: m.color || 'Green', name: m.name || CORES[m.color] || 'Marcação', note: m.note || '', id: `vmslink:${m.id}` }); } else lost.push(m);
  }
  return { placed, lost };
}

// Câmeras (e som) uma em cima da outra pelo timecode. Tempo morto em que ninguém gravou vira 1 segundo.
function syncItems(clips, fps) {
  const list = clips.map((c) => ({ c, s: c.tcSec ?? (c.t0 != null ? (c.t0 - midnight(c.t0)) / 1000 : null) })).filter((x) => x.s != null && x.c.sec > 0).sort((a, b) => a.s - b.s);
  const cams = [...new Set(list.filter((x) => !x.c.audio).map((x) => x.c.cam))].sort((a, b) => a.localeCompare(b, 'pt', { numeric: true }));
  const snd = [...new Set(list.filter((x) => x.c.audio).map((x) => x.c.bin.join('/')))];
  const items = []; let groupStart = 0, groupEnd = -1, pos = 0;
  for (const x of list) {
    if (groupEnd < 0) { groupStart = x.s; groupEnd = x.s; }
    else if (x.s > groupEnd + 1) { pos += groupEnd - groupStart + 1; groupStart = x.s; groupEnd = x.s; }
    items.push({ ...whole(x.c), rec: Math.round((pos + x.s - groupStart) * fps), track: x.c.audio ? cams.length + 1 + snd.indexOf(x.c.bin.join('/')) : cams.indexOf(x.c.cam) + 1, ...(x.c.audio ? { audioOnly: true, out: Math.round(x.c.sec * fps) } : {}) });
    groupEnd = Math.max(groupEnd, x.s + x.c.sec);
  }
  // Mesma câmera nunca sobrepõe (arredondamento de um quadro)
  for (const t of new Set(items.map((i) => i.track))) { let end = -1; for (const i of items.filter((y) => y.track === t).sort((a, b) => a.rec - b.rec)) { if (i.rec < end) i.rec = end; const c = clips.find((y) => y.id === i.clip); end = i.rec + Math.round((i.out - i.in) * fps / (c.fps || fps)); } }
  return { items, videoTracks: cams.length, audioTracks: cams.length + snd.length, trackNames: cams.map((x) => /^[A-Z]$/.test(x) ? `CAM ${x}` : x) };
}

const base = (project, clips) => { const [w, h] = mainRes(clips); return { project: project || 'VMS Log', fps: mainFps(clips), w, h, clips, timelines: [] }; };

// Dia pronto: bins por pessoa/dia/câmera, uma timeline por pessoa com tudo na ordem (câmera, hora), uma sincronizada e uma só com os melhores.
function planDay(project, date, clips, marks = []) {
  const p = base(project, clips); placeMarks(clips, marks);
  const use = clips.filter((c) => c.tag !== 'nao-usar' && c.frames > 0);
  for (const who of [...new Set(use.map((c) => c.person))].sort((a, b) => a.localeCompare(b, 'pt'))) {
    const mine = use.filter((c) => c.person === who), vid = mine.filter((c) => !c.audio).sort(order);
    if (!vid.length) continue;
    p.timelines.push({ name: `${who} ${date} bruto`, items: vid.map(whole) });
    const best = vid.filter((c) => c.tag === 'melhor' || c.stars >= 4);
    if (best.length) p.timelines.push({ name: `${who} ${date} melhores`, items: best.map(whole) });
    if (new Set(mine.map((c) => c.cam)).size > 1) p.timelines.push({ name: `${who} ${date} sincronizado`, ...syncItems(mine, p.fps) });
  }
  p.syncAudio = clips.some((c) => c.audio) && clips.some((c) => !c.audio);
  return p;
}

// Corte ao vivo da ATEM refeito com os arquivos originais.
// cuts: [{ at, ini?, pgm, tc?, fps? }] (hora em que cada entrada foi ao ar); map: { '1': 'A', … }.
function planCuts(project, date, clips, cuts, map, { ajuste = 0, nomes = {} } = {}) {
  const p = base(project, clips), cams = clips.filter((c) => !c.audio && c.t0 != null && c.frames > 0 && c.tag !== 'nao-usar');
  const list = cuts.filter((c) => c.at && c.pgm != null).map((c) => ({ ...c, t: c.ini && c.at - c.ini < 10000 ? (c.at + c.ini) / 2 : c.at })).sort((a, b) => a.t - b.t);
  const lastEnd = Math.max(0, ...cams.map((c) => c.t0 + c.sec * 1000));
  const items = [], markers = []; let pos = 0, approx = 0, missing = 0, exactN = 0;
  // Instante em que o clip começou, na régua da ATEM: se o timecode da câmera acompanha o da ATEM (até 1,5 s de diferença), usa ele e fica exato.
  const start = (c, cut) => {
    const a = c.tcSec == null ? null : cut.tcSec ?? tcSecs(cut.tc, cut.fps);
    if (a != null) { const t = cut.at - (a - c.tcSec) * 1000; if (Math.abs(t - c.t0) < 1500) return { t0: t, exact: true }; }
    return { t0: c.t0, exact: false };
  };
  const anyRec = (a, b) => cams.some((c) => c.t0 < b && c.t0 + c.sec * 1000 > a);
  const gap = (a, b, why) => {
    if (!anyRec(a, b)) return; // ninguém gravando: não existe no dia
    const len = Math.min(10, (b - a) / 1000); if (len < 1 / p.fps) return;
    markers.push({ frame: Math.round(pos * p.fps), color: 'Red', name: 'Sem arquivo', note: why }); pos += len; missing++;
  };
  list.forEach((cut, i) => {
    let t = cut.t; const end = Math.min(list[i + 1]?.t ?? Infinity, lastEnd), cam = map[cut.pgm];
    const label = cam ? `CAM ${cam} no ar, sem arquivo dela nesta hora` : `Entrada ${nomes[cut.pgm] || cut.pgm} no ar (não é câmera com arquivo)`;
    const mine = cams.filter((c) => c.cam === cam).map((c) => ({ c, ...start(c, cut) })).sort((a, b) => a.t0 - b.t0);
    while (t < end - 1) {
      const x = mine.find((y) => y.t0 <= t + 1 && y.t0 + y.c.sec * 1000 > t + 1), next = mine.find((y) => y.t0 > t + 1);
      if (!x) { const b = Math.min(end, next ? next.t0 : end); gap(t, b, label); t = b; continue; }
      const b = Math.min(end, x.t0 + x.c.sec * 1000), len = (b - t) / 1000;
      const r0 = Math.round(pos * p.fps), r1 = Math.round((pos + len) * p.fps), k = x.c.fps / p.fps;
      if (r1 > r0) {
        const inn = Math.max(0, Math.min(x.c.frames - 1, Math.round((t - x.t0) / 1000 * x.c.fps) + ajuste)), out = Math.min(x.c.frames, inn + Math.max(1, Math.round((r1 - r0) * k)));
        const prev = items[items.length - 1];
        if (prev && prev.clip === x.c.id && prev.rec + Math.round((prev.out - prev.in) / k) === r0 && Math.abs(prev.out - inn) <= 1) prev.out = out; // mesma câmera seguindo: não corta
        else items.push({ clip: x.c.id, in: inn, out, rec: r0, track: 1 });
        x.exact ? exactN++ : approx++;
      }
      pos += len; t = b;
    }
  });
  while (markers.length && items.length && markers[markers.length - 1].frame >= items[items.length - 1].rec + 1 && !items.some((i) => i.rec > markers[markers.length - 1].frame)) { markers.pop(); missing--; }
  p.timelines.push({ name: `Corte ATEM ${date}`, items, markers });
  p.stats = { cortes: list.length, trechos: items.length, exatos: exactN, aproximados: approx, semArquivo: missing };
  return p;
}

// Destaques: cada marcação vira um trecho com alguns segundos antes e depois. Trechos que se encostam viram um.
function planMarks(project, date, clips, marks, { antes = 5, depois = 10, cores = ['Green'] } = {}) {
  const p = base(project, clips), { placed, lost } = placeMarks(clips, marks);
  const segs = placed.filter((x) => cores.includes(x.mark.color || 'Green') && x.clip.tag !== 'nao-usar')
    .map((x) => ({ c: x.clip, in: Math.max(0, x.frame - Math.round(antes * x.clip.fps)), out: Math.min(x.clip.frames, x.frame + Math.round(depois * x.clip.fps)), marks: [x], t: x.mark.at || 0 })).sort((a, b) => a.c.id === b.c.id ? a.in - b.in : (a.t || a.c.t0) - (b.t || b.c.t0));
  const out = [];
  for (const s of segs) { const l = out.find((y) => y.c === s.c && s.in <= y.out && s.out >= y.in); if (l) { l.in = Math.min(l.in, s.in); l.out = Math.max(l.out, s.out); l.marks.push(...s.marks); } else out.push(s); }
  let pos = 0; const markers = [];
  const items = out.map((s) => { for (const x of s.marks) markers.push({ frame: pos + Math.round((x.frame - s.in) * p.fps / s.c.fps), color: x.mark.color || 'Green', name: x.mark.name || CORES[x.mark.color] || 'Destaque', note: x.mark.note || '' }); pos += Math.round((s.out - s.in) * p.fps / s.c.fps); return { clip: s.c.id, in: s.in, out: s.out }; });
  p.timelines.push({ name: `Destaques ${date}`, items, markers });
  p.stats = { marcacoes: marks.length, usadas: placed.length, trechos: items.length, semClip: lost.length };
  return p;
}

// Entrevista por texto: frases escolhidas, na ordem em que a pessoa colocou.
function planText(project, name, clips, picks, { folga = 0.15 } = {}) {
  const p = base(project, clips), by = new Map(clips.map((c) => [c.id, c])); let pos = 0; const markers = [], items = [];
  for (const k of picks) {
    const c = by.get(k.key); if (!c) continue; const fps = c.fps || p.fps, max = c.frames || Math.round(c.sec * fps);
    const a = Math.max(0, Math.round((k.start - folga) * fps)), b = Math.min(max, Math.round((k.end + folga) * fps)); if (b <= a) continue;
    markers.push({ frame: pos, color: 'Blue', name: String(k.text || '').slice(0, 60), note: k.text || '' });
    items.push({ clip: c.id, in: a, out: b, ...(c.audio ? { audioOnly: true } : {}) }); pos += Math.round((b - a) * p.fps / fps);
  }
  p.timelines.push({ name, items, markers }); return p;
}

module.exports = { toClip, planDay, planCuts, planMarks, planText, placeMarks, syncItems, tcFrames, tcSecs, CORES };
