// Relatório do dia: CSV (planilha) e PDF.
const fs = require('fs');
const PDFDocument = require('pdfkit');

const COLS = [
  ['participant', 'Participante'], ['card', 'Cartão'], ['camLetter', 'Câmera'], ['name', 'Clip'], ['ext', 'Tipo'], ['place', 'Local'], ['people', 'Pessoas'], ['scene', 'Cena'], ['take', 'Take'], ['shot', 'Plano'], ['good', 'Bom take'],
  ['tcIn', 'TC entrada'], ['tcOut', 'TC saída'], ['duration', 'Duração'], ['fps', 'FPS'], ['codec', 'Codec'], ['res', 'Resolução'],
  ['status', 'Status da descarga'], ['copiesTxt', 'Cópias conferidas'], ['destsTxt', 'Destinos'], ['retries', 'Cópias refeitas'], ['sizeTxt', 'Tamanho'], ['size', 'Bytes'], ['xxh64', 'xxHash64'],
  ['recStart', 'Início REC'], ['iso', 'ISO'], ['shutter', 'Obturador'], ['wb', 'WB'], ['iris', 'Íris'], ['onAir', 'No ar (ATEM)'],
  ['operator', 'Operador'], ['note', 'Observação'], ['matchHow', 'Cruzado por'], ['damaged', 'Danificado'], ['cardComplete', 'Cartão completo'], ['offloadBy', 'Descarregado por'], ['rel', 'Caminho no cartão'],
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

    const cols = [['camLetter', 'Cam', 34], ['name', 'Clip', 112], ['scene', 'Cena', 34], ['take', 'Take', 28], ['good', 'Bom', 24], ['tcIn', 'TC entrada', 58], ['tcOut', 'TC saída', 58],
      ['duration', 'Duração', 44], ['fps', 'FPS', 26], ['codec', 'Codec', 62], ['people', 'Pessoas / local', 80], ['sizeTxt', 'Tamanho', 48], ['xxh64', 'xxHash64', 82], ['status', 'Status', 50], ['matchHow', 'Cruzado por', 0]];
    const fixed = cols.reduce((s, c) => s + c[2], 0);
    cols[cols.length - 1][2] = Math.max(40, W - fixed);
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
      if (doc.y > doc.page.height - 50) { doc.addPage(); header(); }
      const y = doc.y; let x = 28;
      if (i % 2) doc.rect(28, y - 1, W, 12).fill('#f3f6f9');
      doc.fontSize(7);
      for (const [k, , w] of cols) {
        let color = ink;
        if (k === 'status') color = r.status === 'OK' ? ok : bad;
        if (k === 'matchHow' && !r.matchHow) color = bad;
        if (k === 'matchHow' && /^não se aplica/.test(r.matchHow || '')) color = mute;
        const v = k === 'matchHow' ? (r.matchHow || 'sem registro') : k === 'people' ? [r.people, r.place].filter(Boolean).join(' · ') : (r[k] ?? '');
        doc.fillColor(color).text(String(v), x + 2, y + 1, { width: w - 4, lineBreak: false, ellipsis: true });
        x += w;
      }
      doc.y = y + 12;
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

module.exports = { toCsv, toPdf, COLS, gb };
