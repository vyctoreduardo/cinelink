// Lê o registro de REC do VMSLink (CSV da ponte, CSV baixado do app ou Google Planilhas)
// e cruza cada arquivo do cartão com a linha de REC correspondente.
const fs = require('fs');
const path = require('path');

// Cabeçalhos do VMSLink → chaves internas (mesma lista COLS do app.js).
const HEAD = {
  id: 'id', ID: 'id', 'Prefixo do arquivo': 'prefix', 'Prefixo': 'prefix', 'Data': 'date', 'Início': 'start', 'Fim': 'end', 'Duração': 'duration', 'TC entrada': 'tcIn', 'TC saída': 'tcOut',
  'Câmera': 'camLabel', 'Câmera (Bluetooth)': 'camName', 'Participante': 'participant', 'Modelo': 'model', 'Conexão': 'conn', 'Projeto': 'project', 'Câmera ID': 'camera', 'Operador': 'operator',
  'Diretor': 'director', 'Rolo': 'reel', 'Cena': 'scene', 'Take': 'take', 'Plano': 'shot', 'Int/Ext': 'location', 'Dia/Noite': 'time',
  'Tipo de take': 'takeType', 'Bom take': 'goodTake', 'Clip': 'clip', 'ISO': 'iso', 'Obturador': 'shutter', 'WB': 'wb', 'Íris': 'iris',
  'No ar (ATEM)': 'onAir', 'Lente': 'lens', 'Filtro': 'filter', 'Observação': 'note',
  'Data ISO': 'dateIso', 'FPS': 'fps', 'Codec': 'codec', 'Resolução': 'res', 'Início ISO': 'startIso',
};

// Colunas na ordem do VMSLink v43+ (para gravar linhas novas na mesma aba).
const SHEET_COLS = [
  ['camLabel', 'Câmera'], ['participant', 'Participante'], ['clip', 'Clip'], ['prefix', 'Prefixo do arquivo'], ['scene', 'Cena'], ['take', 'Take'], ['goodTake', 'Bom take'],
  ['tcIn', 'TC entrada'], ['tcOut', 'TC saída'], ['duration', 'Duração'], ['date', 'Data'], ['start', 'Início'], ['end', 'Fim'],
  ['reel', 'Rolo'], ['shot', 'Plano'], ['location', 'Int/Ext'], ['time', 'Dia/Noite'], ['takeType', 'Tipo de take'], ['lens', 'Lente'], ['filter', 'Filtro'],
  ['iso', 'ISO'], ['shutter', 'Obturador'], ['wb', 'WB'], ['iris', 'Íris'], ['fps', 'FPS'], ['codec', 'Codec'], ['res', 'Resolução'],
  ['onAir', 'No ar (ATEM)'], ['operator', 'Operador'], ['director', 'Diretor'], ['note', 'Observação'],
  ['id', 'ID'], ['dateIso', 'Data ISO'], ['startIso', 'Início ISO'], ['project', 'Projeto'], ['camera', 'Câmera ID'], ['camName', 'Câmera (Bluetooth)'], ['model', 'Modelo'], ['conn', 'Conexão'],
];
// Grava uma linha pelo doPost do script do VMSLink (o mesmo caminho dos RECs; atualiza se o ID já existe).
async function post(url, body) {
  const r = await fetch(String(url).trim(), { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) });
  const t = (await r.text()).trim();
  if (!r.ok || !/^ok/i.test(t)) throw new Error(`a planilha respondeu: ${t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 120) || r.status}`);
}
const sendRow = (url, sheet, row, columns = SHEET_COLS) => post(url, { sheet, columns, row });
// Script v45+: várias linhas numa chamada ("rows"). No v44 o script falha sem gravar nada,
// então cai para uma linha por chamada.
async function sendRows(url, sheet, rows, onProgress, columns = SHEET_COLS) {
  try {
    for (let i = 0; i < rows.length; i += 200) { await post(url, { sheet, columns, rows: rows.slice(i, i + 200) }); onProgress?.(Math.min(rows.length, i + 200), rows.length); }
    return { sent: rows.length, errors: [], batch: true };
  } catch (e) {
    let sent = 0; const errors = [];
    for (const r of rows) {
      try { await sendRow(url, sheet, r, columns); sent++; onProgress?.(sent, rows.length); }
      catch (err) { errors.push(`${r.clip || r.id}: ${err.message}`); if (errors.length >= 3 && !sent) break; }
    }
    return { sent, errors, batch: false };
  }
}

function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : (first.includes('\t') ? '\t' : ',');
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x !== ''));
}

function fromTable(rows) {
  if (!rows.length) return [];
  const keys = rows[0].map((h) => HEAD[String(h).trim()] || String(h).trim());
  return rows.slice(1).map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] == null ? '' : String(r[i])])));
}

function normalize(e) {
  const out = { ...e };
  if (!out.dateIso && out.date) { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(out.date); if (m) out.dateIso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  if (out.dateIso && /T/.test(out.dateIso)) out.dateIso = out.dateIso.slice(0, 10);
  if (!out.id) out.id = `${out.dateIso}-${out.start}-${out.camName}`;
  return out;
}

const fromCsv = (text) => fromTable(parseCsv(text)).map(normalize);

// Google Planilhas: o Apps Script do VMSLink (v44+) devolve a aba como JSON.
// GET /exec?ler=<aba>&chave=<CHAVE> → {"linhas":[[cabeçalho...],...]}; ?abas=1&chave= → {"abas":[...]}
// Aceita a chave sozinha ou a linha inteira do script (const CHAVE = '...').
const cleanKey = (k) => { const t = String(k || '').trim(); const m = /const\s+CHAVE\s*=\s*['"]([^'"]*)['"]/.exec(t) || /\b([0-9a-f]{24})\b/i.exec(t); return m ? m[1] : t.replace(/^['"]|['"]$/g, ''); };
async function sheetGet(url, params) {
  if ('chave' in params) params = { ...params, chave: cleanKey(params.chave) };
  const u = new URL(String(url).trim());
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  let r;
  try { r = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(20000) }); }
  catch { throw new Error('Não consegui falar com o script do Google. Confira a internet e o endereço do script.'); }
  const t = await r.text();
  let j;
  try { j = JSON.parse(t); } catch { throw new Error('O Apps Script não devolveu os dados. No VMSLink (v44 ou mais novo), copie o código novo do script e publique como nova versão.'); }
  if (j.erro === 'chave inválida') throw new Error(params.chave
    ? 'A chave não bate com a do script do Google. O script guarda a chave do dia em que o código foi copiado, e cada navegador ou endereço do VMSLink gera uma chave diferente. Abra o script (script.google.com → seu projeto), procure a linha const CHAVE = \'…\' e cole aqui essa chave (pode colar a linha inteira).'
    : 'Falta a chave: abra o script (script.google.com → seu projeto), copie o que está em const CHAVE = \'…\' e cole aqui.');
  if (j.erro) throw new Error(j.erro === 'aba não encontrada' ? `A aba “${params.ler}” não existe na planilha.` : j.erro);
  return j;
}
async function fromSheet(url, sheet, chave) {
  const j = await sheetGet(url, { ler: sheet || 'REC', chave });
  return fromTable(j.linhas || []).map((e) => normalize({ project: sheet, ...e, _tab: sheet }));
}
async function listSheets(url, chave) { return (await sheetGet(url, { abas: '1', chave })).abas || []; }

// CSVs salvos pela ponte do VMSLink (ponte/registros/REC-AAAA-MM-DD.csv).
function fromPonteDir(dir) {
  if (!fs.existsSync(dir)) return [];
  const all = new Map();
  for (const f of fs.readdirSync(dir).filter((x) => /\.csv$/i.test(x)).sort()) {
    for (const e of fromCsv(fs.readFileSync(path.join(dir, f), 'utf8'))) all.set(e.id, e);
  }
  return [...all.values()];
}

// ---------- Cruzamento ----------
const baseName = (s) => String(s || '').trim().replace(/\.(braw|mov|mp4|mxf)$/i, '').toUpperCase();
function tcToSec(tc, fps = 25) {
  const m = /(\d{1,2})[:;.](\d{2})[:;.](\d{2})(?:[:;.](\d{2}))?/.exec(String(tc || ''));
  if (!m) return null;
  return +m[1] * 3600 + +m[2] * 60 + +m[3] + (m[4] ? +m[4] / (Math.round(fps) || 25) : 0);
}
// Mesmo cartão/câmera: usa o prefixo do arquivo (A001) quando o registro tem; senão a letra da câmera.
function sameCam(c, x) {
  if (x.prefix && c.reel) return x.prefix.toUpperCase() === c.reel;
  const cam = (x.camera || x.camLabel || '').trim().toUpperCase();
  if (c.camLetter && cam) return cam === c.camLetter;
  return !cam;
}
const startMs = (x) => { const t = Date.parse(x.startIso || ''); return isNaN(t) ? null : t; };
const hmToMin = (s) => { const m = /(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : null; };

// clips: [{ id, name, reel, camLetter, tcIn, fps, nameTime:{hour,minute}, startGuess(ms), date }]; recs: registro normalizado.
// Ordem de confiança: 1) nome do clip igual; 2) mesmo prefixo (A001) e TC de entrada a até 2 s; 3) mesmo prefixo e hora de início a até 1 min.
function match(clips, recs) {
  const used = new Set(), result = new Map();
  const take = (clip, rec, how) => { used.add(rec.id); result.set(clip.id, { rec, how }); };
  for (const c of clips) {
    const r = recs.find((x) => !used.has(x.id) && x.clip && baseName(x.clip) === baseName(c.name));
    if (r) take(c, r, 'nome do clip');
  }
  for (const c of clips) {
    if (result.has(c.id) || c.tcIn == null) continue;
    const a = tcToSec(c.tcIn, c.fps);
    let best = null, bd = 2.01;
    for (const x of recs) {
      if (used.has(x.id) || (c.date && x.dateIso && x.dateIso !== c.date)) continue;
      if (!sameCam(c, x)) continue;
      const b = tcToSec(x.tcIn, c.fps); if (b == null || a == null) continue;
      const d = Math.abs(a - b);
      // empate (mesmo TC): fica com o REC cujo Início ISO está mais perto da hora do nome do arquivo
      if (d < bd || (best && d === bd && c.startGuess && startMs(x) != null && Math.abs(startMs(x) - c.startGuess) < Math.abs((startMs(best) ?? Infinity) - c.startGuess))) { bd = d; best = x; }
    }
    if (best) take(c, best, 'timecode');
  }
  for (const c of clips) {
    if (result.has(c.id) || !c.nameTime) continue;
    const a = c.nameTime.hour * 60 + c.nameTime.minute;
    let best = null, bd = 1.01;
    for (const x of recs) {
      if (used.has(x.id) || (c.date && x.dateIso && x.dateIso !== c.date)) continue;
      if (!(x.prefix || x.camera || x.camLabel) || !sameCam(c, x)) continue;
      const b = hmToMin(x.start); if (b == null) continue;
      const d = Math.abs(a - b); if (d < bd) { bd = d; best = x; }
    }
    if (best) take(c, best, 'hora de início');
  }
  return { byClip: result, orphanRecs: recs.filter((x) => !used.has(x.id)) };
}

module.exports = { cleanKey, SHEET_COLS, sendRow, sendRows, parseCsv, fromCsv, fromSheet, listSheets, fromPonteDir, match, tcToSec, HEAD };
