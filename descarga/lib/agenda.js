// Agenda do projeto (roteiro de viagem): em que dia, onde e quem é gravado.
// Arquivo CSV (Data;Início;Fim;Participante;Local;Pessoas;Observação; Participante é opcional) ou JSON [{data, inicio, fim, local, pessoas, obs}].
// Cada clip ganha o local e as pessoas do dia; se o dia tem horários, vale o trecho em que o clip começou.
const { parseCsv } = require('./registro');

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const KEYS = { data: 'date', dia: 'date', date: 'date', inicio: 'start', 'hora inicio': 'start', de: 'start', fim: 'end', ate: 'end', 'hora fim': 'end',
  local: 'place', lugar: 'place', cidade: 'place', pessoas: 'people', quem: 'people', entrevistados: 'people', 'quem e gravado': 'people',
  participante: 'participant', protagonista: 'participant', finalista: 'participant', observacao: 'note', obs: 'note', atividade: 'note', notas: 'note', nota: 'note' };

function isoDate(s) {
  s = String(s || '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(s);
  if (m) { const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : String(new Date().getFullYear()); return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return '';
}
const hhmm = (s) => { const m = /(\d{1,2})[:h](\d{2})?/.exec(String(s || '')); return m ? `${m[1].padStart(2, '0')}:${(m[2] || '00')}` : ''; };

function clean(e) {
  const people = String(e.people || '').trim();
  // Participante: coluna própria; se não houver, o primeiro nome de "Pessoas" (menos "Equipe").
  let participant = String(e.participant ?? '').trim();
  if (e.participant === undefined) { const first = people.split(/[,;+]/)[0].replace(/\(.*?\)/g, '').trim(); participant = /^equipe\b/i.test(first) ? '' : first; }
  const out = { date: isoDate(e.date), start: hhmm(e.start), end: hhmm(e.end), participant, place: String(e.place || '').trim(), people, note: String(e.note || '').trim() };
  return out.date ? out : null;
}

function parse(text) {
  text = String(text || '').trim();
  if (text.startsWith('[') || text.startsWith('{')) {
    let j = JSON.parse(text); if (!Array.isArray(j)) j = j.agenda || j.dias || [];
    return j.map((e) => clean(Object.fromEntries(Object.entries(e).map(([k, v]) => [KEYS[norm(k)] || k, Array.isArray(v) ? v.join(', ') : v])))).filter(Boolean);
  }
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const keys = rows[0].map((h) => KEYS[norm(h)] || norm(h));
  return rows.slice(1).map((r) => clean(Object.fromEntries(keys.map((k, i) => [k, r[i]])))).filter(Boolean);
}

const toMin = (s) => { const m = /^(\d{2}):(\d{2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
// Entrada da agenda para um clip: mesmo dia; com horários, o trecho que contém a hora de início do clip (ou o mais próximo antes dela).
function forClip(entries, date, startDate) {
  const day = entries.filter((e) => e.date === date);
  if (!day.length) return null;
  const timed = day.filter((e) => toMin(e.start) != null);
  if (!timed.length || !startDate) return merge(day);
  const t = startDate.getHours() * 60 + startDate.getMinutes();
  const inside = timed.filter((e) => toMin(e.start) <= t && (toMin(e.end) == null || t <= toMin(e.end)));
  if (inside.length) return merge(inside);
  const before = timed.filter((e) => toMin(e.start) <= t).sort((a, b) => toMin(b.start) - toMin(a.start))[0];
  if (before) return merge([before]);
  // antes do primeiro horário do dia: vale o primeiro trecho (ex.: chegou cedo à locação)
  return merge(day.filter((e) => toMin(e.start) == null)) || merge([timed.sort((a, b) => toMin(a.start) - toMin(b.start))[0]]);
}
function merge(list) {
  if (!list.length) return null;
  const uniq = (k) => [...new Set(list.map((e) => e[k]).filter(Boolean))].join(' / ');
  return { participant: uniq('participant'), place: uniq('place'), people: uniq('people'), note: uniq('note') };
}

const TEMPLATE = '﻿Data;Início;Fim;Local;Pessoas;Observação\r\n15/01/2027;08:00;12:00;Igreja Central, Belo Horizonte;Pr. João, coral;Culto da manhã\r\n15/01/2027;14:00;18:00;Praça da Liberdade;Maria Silva;Entrevista\r\n16/01/2027;;;Ouro Preto;Equipe toda;Viagem e imagens de apoio\r\n';

// Participante de um cartão: o que mais aparece entre os clips (pela hora de cada um). Vazio em dia de viagem.
function participantOf(entries, date, times) {
  const count = new Map();
  for (const t of times) { const p = forClip(entries, date, t)?.participant; if (p) for (const x of p.split(' / ')) count.set(x, (count.get(x) || 0) + 1); }
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
}

module.exports = { parse, forClip, participantOf, TEMPLATE, isoDate };
