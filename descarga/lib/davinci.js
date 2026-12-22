// Plano de montagem → DaVinci Resolve. Duas saídas: script Lua (o Resolve Studio roda sozinho, sem instalar Python) e FCPXML (qualquer versão importa).
// Regras: nunca apaga nem sobrescreve timeline; só importa o que ainda não está no Media Pool; não mexe nos arquivos.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { pathToFileURL } = require('url');

const FPS = { 23.976: [24000, 1001], 24: [24, 1], 25: [25, 1], 29.97: [30000, 1001], 30: [30, 1], 47.952: [48000, 1001], 48: [48, 1], 50: [50, 1], 59.94: [60000, 1001], 60: [60, 1] };
const rate = (f) => { const k = Object.keys(FPS).find((x) => Math.abs(+x - f) < 0.02); return k ? FPS[k] : [Math.round(f * 1000), 1000]; };
const fpsTxt = (f) => { const k = Object.keys(FPS).find((x) => Math.abs(+x - f) < 0.02); return k || String(f); };

const lua = (v) => {
  if (v === null || v === undefined) return 'nil';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (typeof v === 'string') return '"' + v.replace(/[\\"]/g, '\\$&').replace(/[\x00-\x1f]/g, (c) => '\\' + String(c.charCodeAt(0)).padStart(3, '0')) + '"';
  if (Array.isArray(v)) return '{' + v.map(lua).join(',') + '}';
  return '{' + Object.entries(v).filter(([, x]) => x !== undefined && x !== null).map(([k, x]) => `[${lua(k)}]=${lua(x)}`).join(',') + '}';
};

const ENGINE = fs.readFileSync(path.join(__dirname, 'davinci.lua'), 'utf8');
function toLua(plan) {
  const head = { project: plan.project, fps: fpsTxt(plan.fps), w: String(plan.w), h: String(plan.h), current: !!plan.useCurrent, syncAudio: !!plan.syncAudio };
  const used = new Set(plan.timelines.flatMap((t) => t.items.map((i) => i.clip)));
  const clips = (plan.onlyUsed ? plan.clips.filter((c) => used.has(c.id)) : plan.clips);
  const c = clips.map((x) => `C[#C+1]=(function() return ${lua({ id: x.id, path: x.path, bin: x.bin, meta: x.meta, color: x.color || undefined, proxy: x.proxy || undefined, audio: x.audio || undefined, markers: x.markers })} end)()`);
  const t = plan.timelines.filter((x) => x.items.length).map((x) => `T[#T+1]=(function() local I={}\n${x.items.map((i) => `I[#I+1]=${lua({ c: i.clip, a: i.in, b: i.out, r: i.rec, t: i.track, s: i.audioOnly || undefined })}`).join('\n')}\nreturn {name=${lua(x.name)},v=${x.videoTracks || 1},a=${x.audioTracks || 1},names=${lua(x.trackNames || [])},items=I,markers=${lua(x.markers || [])}} end)()`);
  return `-- Gerado pelo VMS Log em ${new Date().toLocaleString('pt-BR')}. No DaVinci: Workspace > Scripts.\nlocal P=${lua(head)}\nlocal C,T={},{}\n${c.join('\n')}\n${t.join('\n')}\n${ENGINE}`;
}

const xe = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
function toFcpxml(plan) {
  const [tn, td] = rate(plan.fps), t = (f) => f ? `${f * td}/${tn}s` : '0s'; // tempo em quadros da timeline
  const src = (f, c) => { const [n, d] = rate(c.fps || plan.fps); return f ? `${f * d}/${n}s` : '0s'; };
  const used = new Set(plan.timelines.flatMap((x) => x.items.map((i) => i.clip))), by = new Map(plan.clips.map((c) => [c.id, c]));
  const fm = new Map(), res = []; const fmt = (fps, w, h) => { const k = `${fpsTxt(fps)}|${w}x${h}`; if (!fm.has(k)) { const id = `f${fm.size + 1}`, [n, d] = rate(fps); fm.set(k, id); res.push(`<format id="${id}" frameDuration="${d}/${n}s" width="${w}" height="${h}"/>`); } return fm.get(k); };
  const seqFmt = fmt(plan.fps, plan.w, plan.h); const ids = new Map(); let n = 0;
  for (const c of plan.clips) {
    if (!used.has(c.id)) continue; const id = `a${++n}`; ids.set(c.id, id); const [w, h] = /^\d+x\d+$/.test(c.res) ? c.res.split('x') : [plan.w, plan.h];
    const frames = c.audio ? Math.round(c.sec * plan.fps) : c.frames;
    res.push(`<asset id="${id}" name="${xe(path.basename(c.path))}" start="${src(c.tc0 || 0, c)}" duration="${src(frames, c)}" ${c.audio ? '' : `hasVideo="1" format="${fmt(c.fps, w, h)}" `}hasAudio="1" audioSources="1" audioChannels="${c.channels || 2}" audioRate="48000"><media-rep kind="original-media" src="${xe(pathToFileURL(c.path).href)}"/></asset>`);
  }
  const seqs = plan.timelines.filter((x) => x.items.length).map((x) => {
    const len = (i) => Math.max(1, Math.round((i.out - i.in) * plan.fps / (by.get(i.clip).fps || plan.fps)));
    let pos = 0; const items = x.items.map((i) => { const r = i.rec ?? pos; pos = r + len(i); return { ...i, r, len: len(i) }; });
    const main = items.filter((i) => (i.track || 1) === 1 && !i.audioOnly).sort((a, b) => a.r - b.r), rest = items.filter((i) => !main.includes(i));
    const total = Math.max(...items.map((i) => i.r + i.len));
    const el = (i, lane, off) => { const c = by.get(i.clip); return `<asset-clip ref="${ids.get(i.clip)}" name="${xe(c.name)}" ${lane ? `lane="${lane}" ` : ''}offset="${off}" start="${src((c.tc0 || 0) + i.in, c)}" duration="${t(i.len)}"`; };
    const spine = []; let cur = 0; const slots = [];
    const gap = (a, b) => { slots.push({ a, b, gap: true }); };
    for (const i of main) { if (i.r > cur) gap(cur, i.r); slots.push({ a: Math.max(cur, i.r), b: i.r + i.len, i }); cur = i.r + i.len; }
    if (rest.length && total > cur) gap(cur, total);
    // O que vai em outra trilha fica preso ao pedaço da trilha principal onde começa
    for (const s of slots) {
      const mine = rest.filter((i) => i.r >= s.a && i.r < s.b), mk = (x.markers || []).filter((m) => m.frame >= s.a && m.frame < s.b), c = s.i && by.get(s.i.clip), org = s.i ? (c.tc0 || 0) + s.i.in : 0;
      const inside = (f) => s.i ? src(org + Math.round((f - s.a) * (c.fps || plan.fps) / plan.fps), c) : t(f - s.a);
      const kids = mine.map((i) => el(i, i.audioOnly ? -(i.track || 1) : (i.track || 1) - 1, inside(i.r)) + '/>').join('') + mk.map((m) => `<marker start="${inside(m.frame)}" duration="${t(1)}" value="${xe([m.name, m.note].filter(Boolean).join(': '))}"/>`).join('');
      spine.push(s.gap ? `<gap name="Gap" offset="${t(s.a)}" start="0s" duration="${t(s.b - s.a)}">${kids}</gap>` : `${el(s.i, 0, t(s.a))}>${kids}</asset-clip>`);
    }
    return `<project name="${xe(x.name)}"><sequence format="${seqFmt}" duration="${t(total)}" tcStart="0s" tcFormat="NDF"><spine>\n${spine.join('\n')}\n</spine></sequence></project>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n<fcpxml version="1.10"><resources>\n${res.join('\n')}\n</resources><library><event name="${xe(plan.project)}">\n${seqs.join('\n')}\n</event></library></fcpxml>\n`;
}

const APP = '/Applications/DaVinci Resolve/DaVinci Resolve.app';
const FUSCRIPT = process.env.DESCARGA_FUSCRIPT || APP + '/Contents/Libraries/Fusion/fuscript';
const SCRIPTS = process.env.DESCARGA_SCRIPTS || path.join(os.homedir(), 'Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility');
const running = () => process.env.DESCARGA_FUSCRIPT ? Promise.resolve(true) : new Promise((r) => execFile('pgrep', ['-x', 'Resolve'], (e, o) => r(!e && !!o.trim())));
const status = async () => ({ mac: process.platform === 'darwin' || !!process.env.DESCARGA_FUSCRIPT, instalado: fs.existsSync(FUSCRIPT), aberto: process.platform === 'darwin' || process.env.DESCARGA_FUSCRIPT ? await running() : false });

// Roda o script no DaVinci aberto. Se não der, deixa o script no menu dele e explica.
async function send(plan, luaFile) {
  const st = await status(), menu = `VMS Log - ${path.basename(luaFile)}`;
  const toMenu = () => { if (!st.mac) return ''; try { fs.mkdirSync(SCRIPTS, { recursive: true }); fs.copyFileSync(luaFile, path.join(SCRIPTS, menu)); return `No DaVinci, abra Workspace, Scripts, “${menu.replace(/\.lua$/, '')}”.`; } catch (e) { return `Não consegui pôr o script no menu do DaVinci (${e.message}).`; } };
  if (!st.mac) return { ok: false, msg: 'O DaVinci só é aberto pelo VMS Log no Mac. Os arquivos estão prontos na pasta.' };
  if (!st.instalado) return { ok: false, msg: 'Não achei o DaVinci Resolve neste Mac. Importe o arquivo FCPXML no computador da edição.' };
  if (!st.aberto) return { ok: false, msg: `O DaVinci está fechado. Abra o DaVinci e clique de novo. ${toMenu()}` };
  const out = await new Promise((r) => execFile(FUSCRIPT, ['-l', 'lua', luaFile], { timeout: 30 * 60000, maxBuffer: 20e6 }, (e, o, se) => r(`${o || ''}\n${se || ''}${e && !o ? '\n' + e.message : ''}`)));
  const lines = out.split('\n').map((l) => l.trim()).filter(Boolean), ok = lines.find((l) => l.startsWith('VMSLOG_OK')), warn = lines.filter((l) => l.startsWith('AVISO')).map((l) => l.replace(/^AVISO:?\s*/, ''));
  if (ok) return { ok: true, msg: ok.replace(/^VMSLOG_OK\s*/, ''), warn };
  const why = lines.find((l) => l.startsWith('VMSLOG_ERRO'))?.replace(/^VMSLOG_ERRO\s*/, '') || lines.slice(-2).join(' ').slice(0, 300) || 'o DaVinci não respondeu';
  return { ok: false, warn, msg: `O DaVinci não montou: ${why}. Confira em Preferences, System, General se “External scripting using” está em Local. ${toMenu()}` };
}
module.exports = { toLua, toFcpxml, send, status, fpsTxt };
