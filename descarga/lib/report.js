// Relatório do dia: CSV (planilha) e PDF.
const fs = require('fs');
const PDFDocument = require('pdfkit');

const COLS = [
  ['participant', 'Participante'], ['card', 'Cartão'], ['camLetter', 'Câmera'], ['name', 'Clip'], ['ext', 'Tipo'], ['place', 'Local'], ['people', 'Pessoas'], ['scene', 'Cena'], ['take', 'Take'], ['shot', 'Plano'], ['good', 'Bom take'],
  ['tcIn', 'TC entrada'], ['tcOut', 'TC saída'], ['duration', 'Duração'], ['fps', 'FPS'], ['codec', 'Codec'], ['res', 'Resolução'],
  ['status', 'Status da descarga'], ['copiesTxt', 'Cópias conferidas'], ['destsTxt', 'Destinos'], ['retries', 'Cópias refeitas'], ['sizeTxt', 'Tamanho'], ['size', 'Bytes'], ['xxh64', 'xxHash64'],
  ['recStart', 'Início REC'], ['iso', 'ISO'], ['shutter', 'Obturador'], ['wb', 'WB'], ['iris', 'Íris'], ['onAir', 'No ar (ATEM)'],
  ['operator', 'Operador'], ['note', 'Observação'], ['matchHow', 'Cruzado por'], ['damaged', 'Danificado'], ['cardComplete', 'Cartão completo'], ['offloadBy', 'Descarregado por'], ['rel', 'Caminho no cartão'],
  ['stars', 'Estrelas'], ['tagTxt', 'Etiqueta'], ['notaTxt', 'Nota do clip'], ['fiscal', 'Fiscal de problemas'],
];

const gb = (n) => n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(0, Math.round(n / 1e3)) + ' KB';

function toCsv(log) {
  const q = (v) => { const t = String(v ?? ''); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const lines = [COLS.map(([, h]) => q(h)).join(';'), ...log.rows.map((r) => COLS.map(([k]) => q(r[k])).join(';'))];
  if (log.orphanRecs.length) {
    lines.push('', q('REGISTRADO NO VMSLINK SEM ARQUIVO NOS CARTÕES'), ['Câmera', 'Cena', 'Take', 'Início', 'TC entrada', 'Duração', 'Clip', 'Observação'].join(';'));
    for (const x of log.orphanRecs) lines.push([x.camera || x.camName, x.scene, x.take, x.start, x.tcIn, x.duration, x.clip, x.note].map(q).join(';'));
  }
  return '﻿' + lines.join('\r\n');
}

function toPdf(log, file) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 28, info: { Title: `Relatório de descarga ${log.project} ${log.date}`, Creator: 'VMS Log' } });
    const out = fs.createWriteStream(file);
    doc.pipe(out); out.on('finish', resolve); out.on('error', reject);
    const W = doc.page.width - 56;
    const ink = '#0d1b33', mute = '#5d6b80', ok = '#0f8a6a', bad = '#c0392b', teal = '#1462ff';

    if (log.logo) { try { doc.image(log.logo, 28 + W - 150, 24, { fit: [150, 46], align: 'right' }); } catch {} doc.x = 28; doc.y = 28; }
    doc.fillColor(teal).fontSize(9).text('VMS LOG', { characterSpacing: 2 });
    doc.fillColor(ink).fontSize(20).text(`${log.project || 'Sem projeto'} · ${log.dateBr}`);
    doc.fillColor(mute).fontSize(9).text(`Gerado em ${new Date().toLocaleString('pt-BR')} · ${log.host}`);
    doc.moveDown(0.6);

    const t = log.totals;
    const boxes = [['Clips', t.clips], ['Arquivos', t.files], ['Total', gb(t.bytes)], ['Duração', t.durationTxt], ['Verificados', `${t.verified}/${t.files}`], ['Cruzados c/ registro', `${t.matched}/${t.camClips ?? t.clips}`], ...(t.drone?.clips ? [['Drone', `${t.drone.clips} · ${t.drone.durationTxt}`]] : []), ...(t.audio?.clips ? [['Som', `${t.audio.clips} · ${t.audio.durationTxt}`]] : []), ['Duplicados', t.duplicates || 0]];
    const bw = W / boxes.length, y0 = doc.y;
    boxes.forEach(([k, v], i) => {
      doc.roundedRect(28 + i * bw + 2, y0, bw - 4, 40, 4).fillAndStroke('#eef4f8', '#d5dee8');
      doc.fillColor(mute).fontSize(7).text(k.toUpperCase(), 28 + i * bw + 10, y0 + 7, { width: bw - 20 });
      doc.fillColor(ink).fontSize(13).text(String(v), 28 + i * bw + 10, y0 + 19, { width: bw - 20 });
    });
    doc.y = y0 + 50; doc.x = 28;

    if (log.dayAgenda?.length) {
      doc.fillColor(ink).fontSize(10).text('Agenda do dia');
      doc.fontSize(8).fillColor(ink);
      for (const e of log.dayAgenda) doc.text(`${e.start ? e.start + (e.end ? '–' + e.end : '') + '  ' : ''}${e.participant ? e.participant + '  ·  ' : ''}${e.place || ''}${e.people ? '  ·  ' + e.people : ''}${e.note ? '  ·  ' + e.note : ''}`);
      doc.moveDown(0.5);
    }
    // Como ficou organizado: árvore de pastas em cada HD
    if (log.tree?.length) {
      doc.fillColor(ink).fontSize(10).text('Como ficou organizado');
      doc.fontSize(8);
      for (const t of log.tree) {
        doc.fillColor(teal).text(t.root);
        const seen = new Set();
        for (const f of t.folders) {
          const parts = f.rel.split('/');
          parts.forEach((p, i) => {
            const key = parts.slice(0, i + 1).join('/');
            if (seen.has(key)) return; seen.add(key);
            const last = i === parts.length - 1;
            doc.fillColor(last ? (f.ok ? ok : bad) : ink).text(`${'    '.repeat(i + 1)}${last ? '» ' : ''}${p}${last ? `   ${f.files} arquivos · ${gb(f.bytes)} · ${f.ok ? 'conferido' : 'INCOMPLETO'}` : '/'}`);
          });
        }
      }
      doc.moveDown(0.5);
    }
    doc.fillColor(ink).fontSize(10).text('Cartões e destinos', { underline: false });
    doc.fontSize(8).fillColor(mute);
    const hms = (sec) => { sec = Math.round(sec || 0); return sec >= 3600 ? `${Math.floor(sec / 3600)}h${String(Math.floor(sec / 60) % 60).padStart(2, '0')}` : sec >= 60 ? `${Math.floor(sec / 60)} min ${sec % 60} s` : `${sec} s`; };
    const KIND = { card: 'descarga', backup: 'backup', refazer: 'refazer' };
    for (const c of log.cards) {
      doc.fillColor(ink).text(`${c.participant ? c.participant + '  ·  ' : ''}${c.camLetter ? c.camLetter + '  ·  ' : ''}${c.card}${c.volume && c.volume !== c.card ? ' (' + c.volume + ')' : ''}  ·  ${c.files} arquivos  ·  ${gb(c.bytes)}  ·  ${c.status === 'ok' ? 'completo' : c.status}${c.operator ? '  ·  descarregado por ' + c.operator : ''}`, { continued: false });
      for (const d of c.dests) doc.fillColor(d.ok ? ok : bad).text(`    ${d.ok ? 'OK' : 'FALHOU'}  ${d.folder}`);
      const extra = [c.skipped ? `${c.skipped} arquivo(s) já estavam no HD (iguais pelo xxHash) e foram pulados` : '', c.retries ? `${c.retries} cópia(s) refeitas por erro` : '', c.damaged ? `${c.damaged} clip(s) danificados no cartão` : '', c.recovered ? 'o app foi fechado no meio desta descarga e ela foi retomada' : ''].filter(Boolean);
      if (extra.length) doc.fillColor(mute).text(`    ${extra.join('  ·  ')}`);
      for (const r of c.runs || []) {
        doc.fillColor(mute).text(`    ${new Date(r.at).toLocaleString('pt-BR')}  ${KIND[r.kind] || r.kind}: ${r.files} arquivo(s), ${gb(r.bytes)} lidos/gravados em ${hms(r.seconds)} (${(r.speed / 1e6).toFixed(0)} MB/s)  ·  ${r.status}`);
        for (const e of r.errors || []) doc.fillColor(bad).text(`        ! ${e}`);
      }
    }
    doc.moveDown(0.5);

    const th = log.rows.some((r) => r.thumb), RH = th ? 30 : 12, ty = th ? 9 : 0;
    const cols = [...(th ? [['thumb', '', 50]] : []), ['camLetter', 'Cam', 34], ['name', 'Clip', 112], ['scene', 'Cena', 34], ['take', 'Take', 28], ['good', 'Bom', 24], ['tcIn', 'TC entrada', 58], ['tcOut', 'TC saída', 58],
      ['duration', 'Duração', 44], ['fps', 'FPS', 26], ['codec', 'Codec', 62], ['people', 'Pessoas / local', 80], ['sizeTxt', 'Tamanho', 48], ['xxh64', 'xxHash64', 82], ['status', 'Status', 50],  ['matchHow', 'Cruzado por', 0]];
    const fixed = cols.reduce((s, c) => s + c[2], 0);
    cols[cols.length - 1][2] = Math.max(40, W - fixed);
    if (th) cols.splice(cols.findIndex((c) => c[0] === 'xxh64'), 1), cols[cols.length - 1][2] = 72;
    const header = () => {
      const y = doc.y; let x = 28;
      doc.rect(28, y - 2, W, 14).fill(ink);
      doc.fillColor('#ffffff').fontSize(7);
      for (const [, h, w] of cols) { doc.text(h, x + 2, y + 1, { width: w - 4, lineBreak: false }); x += w; }
      doc.y = y + 14;
    };
    doc.fillColor(ink).fontSize(10).text('Clips do dia', 28); doc.moveDown(0.3);
    header();
    log.rows.filter((r) => r.isClip).forEach((r, i) => {
      if (doc.y > doc.page.height - (th ? 66 : 50)) { doc.addPage(); header(); }
      const y = doc.y; let x = 28;
      if (i % 2) doc.rect(28, y - 1, W, RH).fill('#f3f6f9');
      doc.fontSize(7);
      for (const [k, , w] of cols) {
        if (k === 'thumb') { if (r.thumb) { try { doc.image(r.thumb, x + 2, y + 1, { fit: [w - 4, RH - 4] }); } catch {} } x += w; continue; }
        let color = ink;
        if (k === 'status') color = r.status === 'OK' ? ok : bad;
        if (k === 'matchHow' && !r.matchHow) color = bad;
        if (k === 'matchHow' && /^não se aplica/.test(r.matchHow || '')) color = mute;
        const v = k === 'name' && (r.stars || r.tagTxt) ? `${r.name}${r.stars ? '  ' + r.stars + ' estrela(s)' : ''}${r.tagTxt ? '  ' + r.tagTxt : ''}` : k === 'matchHow' ? (r.matchHow || 'sem registro') : k === 'people' ? [r.people, r.place].filter(Boolean).join(' · ') : (r[k] ?? '');
        doc.fillColor(color).text(String(v), x + 2, y + 1 + ty, { width: w - 4, height: 9, lineBreak: false, ellipsis: true });
        x += w;
      }
      doc.y = y + RH;
    });

    if (log.orphanRecs.length) {
      doc.moveDown(0.8);
      if (doc.y > doc.page.height - 80) doc.addPage();
      doc.x = 28;
      doc.fillColor(bad).fontSize(10).text(`Registrado no VMSLink, sem arquivo nos cartões (${log.orphanRecs.length})`);
      doc.fontSize(8).fillColor(ink);
      for (const x of log.orphanRecs) doc.text(`Câm ${x.camera || x.camName || '?'} · cena ${x.scene || '-'} take ${x.take || '-'} · início ${x.start || '-'} · TC ${x.tcIn || '-'} · ${x.duration || ''} ${x.clip ? '· ' + x.clip : ''}`);
    }
    const noRec = log.rows.filter((r) => r.isClip && !r.matchHow);
    if (noRec.length) {
      doc.moveDown(0.6); doc.x = 28;
      doc.fillColor(bad).fontSize(10).text(`Arquivos sem registro no VMSLink (${noRec.length})`);
      doc.fontSize(8).fillColor(ink).text(noRec.map((r) => r.name).join(', '));
    }
    const noted = log.rows.filter((r) => r.notaTxt), prob = log.rows.filter((r) => r.fiscal && r.fiscal !== 'sem problemas');
    for (const [title, list, k, col] of [['Notas dos clips', noted, 'notaTxt', ink], ['Fiscal de problemas', prob, 'fiscal', bad]]) if (list.length) {
      doc.moveDown(0.6); doc.x = 28; if (doc.y > doc.page.height - 80) doc.addPage();
      doc.fillColor(col).fontSize(10).text(`${title} (${list.length})`); doc.fontSize(8).fillColor(ink);
      for (const r of list) doc.text(`${r.name}: ${r[k]}`);
    }
    if (log.dupGroups?.length) {
      doc.moveDown(0.6); doc.x = 28;
      if (doc.y > doc.page.height - 80) doc.addPage();
      doc.fillColor(bad).fontSize(10).text(`Duplicados (${log.dupGroups.length})`);
      doc.fontSize(8).fillColor(ink);
      for (const g of log.dupGroups) doc.text(`${g.kind === 'idêntico' ? 'Idênticos (mesmo xxHash ' + g.xxh64 + ')' : 'Mesmo nome, conteúdo diferente'}: ${g.items.map((it) => `${it.card}/${it.rel} (${gb(it.size)}${it.xxh64 ? ', ' + it.xxh64 : ''})`).join('  |  ')}`);
    } else { doc.moveDown(0.6); doc.x = 28; doc.fillColor(ok).fontSize(9).text('Nenhum duplicado entre os cartões (nomes e conteúdo comparados pelo xxHash64).'); }
    const dmg = log.rows.filter((r) => r.damaged);
    if (dmg.length) { doc.moveDown(0.6); doc.x = 28; doc.fillColor(bad).fontSize(10).text(`Clips danificados no cartão (${dmg.length})`); doc.fontSize(8).fillColor(ink); for (const r of dmg) doc.text(`${r.card}/${r.rel}: ${r.damaged}`); }
    const failed = log.rows.filter((r) => r.status !== 'OK');
    doc.moveDown(0.6); doc.x = 28;
    if (failed.length) {
      doc.fillColor(bad).fontSize(10).text(`ATENÇÃO: ${failed.length} arquivo(s) não estão OK em todos os destinos`);
      doc.fontSize(8).fillColor(ink); for (const r of failed) doc.text(`${r.status} · ${r.card}/${r.rel} · ${r.destsTxt}`);
    } else doc.fillColor(ok).fontSize(9).text(`Todos os ${log.rows.length} arquivos foram descarregados e conferidos pelo xxHash64 em todos os destinos.`);
    const retried = log.rows.filter((r) => r.retries);
    if (retried.length) { doc.moveDown(0.3); doc.fillColor(mute).fontSize(8).text(`Cópias que saíram corrompidas e foram refeitas automaticamente: ${retried.map((r) => `${r.name} (${r.retries}x)`).join(', ')}`); }
    doc.end();
  });
}

// Página web do dia num arquivo só (miniaturas e logo dentro dele): dá para mandar por mensagem e abrir no celular.
function toHtml(log) {
  const e = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const img = (f) => { try { return `data:image/${/\.png$/i.test(f) ? 'png' : 'jpeg'};base64,${fs.readFileSync(f).toString('base64')}`; } catch { return ''; } };
  const t = log.totals, clips = log.rows.filter((r) => r.isClip), groups = new Map();
  for (const r of clips) { const k = [r.participant, r.camLetter && r.camLetter.length === 1 ? 'Câmera ' + r.camLetter : r.camLetter].filter(Boolean).join(' · '); groups.set(k, [...(groups.get(k) || []), r]); }
  const stat = (k, v) => `<div class="s"><small>${k}</small><b>${e(v)}</b></div>`, prob = clips.filter((r) => r.fiscal && r.fiscal !== 'sem problemas');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${e(log.project || 'Descarga')} · ${log.dateBr}</title><style>
:root{color-scheme:light dark;--bg:#f3f6fb;--c:#fff;--l:#dfe6f1;--f:#0d1b33;--m:#5b6b85;--a:#1462ff;--ok:#0f7d4f;--bad:#c0262f}@media(prefers-color-scheme:dark){:root{--bg:#06080f;--c:#10141f;--l:#232a3a;--f:#eef2fa;--m:#97a3b8;--a:#6aa8ff;--ok:#3ccf87;--bad:#ff8b94}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--f);font:15px/1.5 system-ui,-apple-system,sans-serif}main{max-width:1180px;margin:0 auto;padding:28px 16px 60px}header{display:flex;justify-content:space-between;gap:20px;align-items:center;flex-wrap:wrap}header img{max-height:56px;max-width:200px}h1{margin:0;font-size:28px;letter-spacing:-.4px}h2{font-size:17px;margin:30px 0 10px}p{color:var(--m);margin:4px 0}
.st{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:20px 0}.s{background:var(--c);border:1px solid var(--l);border-radius:16px;padding:12px 14px}.s small{display:block;color:var(--m)}.s b{font-size:20px;font-variant-numeric:tabular-nums}
.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}.k{background:var(--c);border:1px solid var(--l);border-radius:16px;overflow:hidden}.k.x{opacity:.55}.t{aspect-ratio:16/9;background:#0a0d15 center/cover;color:#8b97ad;display:grid;place-items:center;font-size:12px}.i{padding:10px 12px;font-size:13px}.i b{display:block;word-break:break-all}.i span{color:var(--m)}.n{margin-top:6px}.bad{color:var(--bad)}.ok{color:var(--ok)}.tag{display:inline-block;border-radius:20px;padding:0 9px;border:1px solid var(--l);font-size:12px;color:var(--f)}</style></head><body><main>
<header><div><h1>${e(log.project || 'Sem projeto')}</h1><p>${log.dateBr}${log.dayAgenda?.length ? ' · ' + e([...new Set(log.dayAgenda.map((a) => a.place).filter(Boolean))].join(', ')) : ''}</p></div>${log.logo ? `<img src="${img(log.logo)}" alt="">` : ''}</header>
<div class="st">${stat('Clips', t.clips)}${stat('Duração', t.durationTxt || '0')}${stat('Tamanho', gb(t.bytes))}${stat('Conferidos', `${t.verified}/${t.files}`)}${stat('Cartões', log.cards.length)}</div>
<p class="${t.notOk ? 'bad' : 'ok'}">${t.notOk ? `${t.notOk} arquivo(s) não estão OK em todos os destinos.` : 'Todos os arquivos foram copiados e conferidos.'}</p>
${prob.length ? `<h2>Para olhar com atenção</h2>${prob.map((r) => `<p><b>${e(r.name)}</b>: ${e(r.fiscal)}</p>`).join('')}` : ''}
${[...groups].map(([k, list]) => `<h2>${e(k || 'Clips')} <span style="color:var(--m);font-weight:400">${list.length} clip(s)</span></h2><div class="g">${list.map((r) => `<div class="k${r.tag === 'nao-usar' ? ' x' : ''}"><div class="t"${r.thumb ? ` style="background-image:url(${img(r.thumb)})"></div>` : `>${e(r.ext)}</div>`}<div class="i"><b>${e(r.name)}</b><span>${[r.duration, r.tcIn, r.codec, r.res].filter(Boolean).map(e).join(' · ')}</span>${r.scene || r.take ? `<div>${e([r.scene && 'cena ' + r.scene, r.take && 'take ' + r.take].filter(Boolean).join(', '))}</div>` : ''}${r.stars || r.tagTxt ? `<div class="n">${'★'.repeat(r.stars || 0)} ${r.tagTxt ? `<span class="tag">${e(r.tagTxt)}</span>` : ''}</div>` : ''}${r.notaTxt ? `<div class="n">${e(r.notaTxt)}</div>` : ''}</div></div>`).join('')}</div>`).join('')}
</main></body></html>`;
}

module.exports = { toHtml, toCsv, toPdf, COLS, gb };
