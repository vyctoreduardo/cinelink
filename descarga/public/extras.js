// VMS Log 3: fluxos, Pode formatar, notas, fechamento, DaVinci e ferramentas. Tudo começa por clique.
const xDay = () => ({ project: $('dProj').value.trim(), date: $('dDate').value });
const luz = (l) => `<span class="luz ${l}"></span>`;
const item = (l, b, h = '', extra = '') => `<div class="item">${luz(l)}<div><b>${esc(b)}</b>${h ? `<p class="hint">${esc(h)}</p>` : ''}${extra}</div></div>`;
const goDesc = () => document.querySelector('[data-tab=desc]').click();
async function act(btn, fn) { const b = typeof btn === 'string' ? $(btn) : btn; b.disabled = true; try { return await fn(); } catch (e) { toast(e.message); } finally { b.disabled = false; } }
const start = (btn, route, body) => { $(btn).onclick = () => act(btn, async () => { const b = await body?.(); if (b === null) return; const r = await api(route, { ...xDay(), ...(b || {}) }); toast(`${r.title || 'Na fila'}: começou. O andamento fica no topo.`); setTimeout(poll, 250); }); };

// ---------- Dia e projeto iguais em todas as abas ----------
function syncDay() { document.querySelectorAll('.xProj').forEach((e) => e.value = $('dProj').value); document.querySelectorAll('.xDate').forEach((e) => e.value = $('dDate').value); }
document.querySelectorAll('.xProj').forEach((e) => e.onchange = () => { $('dProj').value = e.value; syncDay(); window.onTab(curTab); });
document.querySelectorAll('.xDate').forEach((e) => e.onchange = () => { $('dDate').value = e.value; syncDay(); window.onTab(curTab); });
let curTab = 'desc';
window.onTab = (t) => { curTab = t; syncDay(); if (t === 'mont') loadMont(); if (t === 'ferr') loadFerr(); };

// ---------- Andamento no topo ----------
$('pill').onclick = goDesc;
window.onPoll = (s, busy) => {
  const p = s.progress; $('pill').classList.toggle('on', busy);
  if (busy) $('pill').lastElementChild.textContent = `${s.paused ? 'Pausado' : p.label && p.phase === 'tarefa' ? p.label : p.card || 'Copiando'}${p.total ? ' ' + Math.floor(p.done / p.total * 100) + '%' : ''}`;
  $('pausa').disabled = !busy; $('pausa').lastElementChild.textContent = s.paused ? 'Continuar' : 'Pausar'; $('pausa').querySelector('use').setAttribute('href', s.paused ? '#i-play' : '#i-pause'); $('pausa').dataset.p = s.paused ? 1 : '';
  document.querySelector('.pbar').classList.toggle('run', !s.paused);
};
$('pausa').onclick = () => act('pausa', async () => { await api('pausar', { pausar: !$('pausa').dataset.p }); });
window.onTaskDone = (p, fresh) => { setTimeout(() => bindShow($('done')), 50); const r = p.result; if (!fresh) return; if (p.lastTask && curTab !== 'desc') toast(p.msg); if (r?.tipo === 'fiscal') drawFiscal(r.items, 0); if (r?.tipo === 'transcricao' && curTab === 'mont') loadTrans(); if (r?.tipo === 'reconferir') drawRe(r); if (r?.tipo === 'davinci') { $('mOut').innerHTML = `<div class="lista">${item(p.lastStatus === 'ok' ? 'ok' : 'alerta', p.msg, '', davinciHtml(r))}</div>`; bindShow($('mOut')); } };
const showBtn = (f, t) => `<button class="disco" data-show="${esc(f)}">${I('folder')} ${esc(t)}</button>`;
const bindShow = (el) => el.querySelectorAll('[data-show]').forEach((b) => b.onclick = () => act(b, () => api('mostrar', { path: b.dataset.show })));
const davinciHtml = (r) => `${r.timelines?.length ? `<p class="hint">${r.timelines.map((t) => `${esc(t.name)}: ${t.trechos} trecho(s)`).join('<br>')}</p>` : ''}${r.detalhe ? `<p class="hint">${esc(r.detalhe)}</p>` : ''}${r.files ? showBtn(r.files.lua, 'Script do DaVinci') + showBtn(r.files.fcpxml, 'FCPXML') : ''}${r.mp4 ? showBtn(r.mp4, 'Vídeo MP4') : ''}`;
window.resultHtml = (p) => {
  const r = p.result; if (!r) return '';
  if (r.tipo === 'fluxo') return `<div class="lista" style="margin-top:12px">${r.steps.map((s) => item(s.estado, s.nome, s.msg)).join('')}${r.fecho?.pending ? r.fecho.items.filter((i) => i.level !== 'ok').map((i) => item(i.level, i.text)).join('') : ''}</div>`;
  if (r.tipo === 'davinci') return davinciHtml(r);
  if (r.tipo === 'fiscal') return `<div class="lista" style="margin-top:12px">${fiscalRows(r.items)}</div>`;
  if (r.tipo === 'reconferir') return `<div class="lista" style="margin-top:12px">${reRows(r)}</div>`;
  return '';
};

// ---------- Fluxos ----------
let passos = [], fluxos = [], fluxoSel = localStorage.getItem('fluxo') || '';
const stepsNow = () => Object.fromEntries([...document.querySelectorAll('[data-passo]')].map((e) => [e.dataset.passo, e.checked]));
async function loadFluxos() { const r = await api('fluxos'); passos = r.passos; fluxos = r.fluxos; if (!fluxos.some((f) => f.nome === fluxoSel)) fluxoSel = fluxos[0]?.nome || ''; drawFluxos(fluxos.find((f) => f.nome === fluxoSel)?.steps || {}); }
function drawFluxos(st) {
  $('fluxos').innerHTML = fluxos.map((f) => `<button class="chip ${f.nome === fluxoSel ? 'sel' : ''}" data-fluxo="${esc(f.nome)}">${esc(f.nome)}</button>`).join('') + (fluxos.length > 1 && fluxoSel ? `<button class="chip" id="fluxoDel">Apagar “${esc(fluxoSel)}”</button>` : '');
  $('passos').innerHTML = passos.map((p) => `<label class="passo"><input type="checkbox" class="sw" data-passo="${p.k}" ${st[p.k] ? 'checked' : ''}><span>${esc(p.nome)}</span></label>`).join('');
  $('goFluxo').lastElementChild.textContent = fluxoSel || 'Dia pronto';
  document.querySelectorAll('[data-fluxo]').forEach((b) => b.onclick = async () => {
    const f = fluxos.find((y) => y.nome === b.dataset.fluxo); fluxoSel = f.nome; localStorage.setItem('fluxo', fluxoSel); drawFluxos(f.steps);
    if (f.dests?.length) { const on = f.dests.filter((d) => volumes.some((v) => v.path === d) || extraDests.includes(d)); if (on.length) { selDests = on; localStorage.setItem('selDests', JSON.stringify(on)); } if (on.length < f.dests.length) toast(`Falta ligar: ${f.dests.filter((d) => !on.includes(d)).map((d) => d.split('/').pop()).join(', ')}`); drawVols(); }
    if (f.layout && f.layout !== layout) { try { layout = (await api('organizacao', { layout: f.layout, custom: layoutCustom })).layout; drawLayouts(); scheduleCheck(); } catch {} }
  });
  if ($('fluxoDel')) $('fluxoDel').onclick = async () => { if (!confirm(`Apagar o fluxo “${fluxoSel}”?`)) return; await api('fluxos', { nome: fluxoSel, apagar: true }); fluxoSel = ''; loadFluxos(); };
}
$('fluxoSalvar').onclick = async () => { const nome = (prompt('Nome do fluxo (guarda os passos, os HDs e a organização):', fluxoSel) || '').trim(); if (!nome) return; try { await api('fluxos', { nome, steps: stepsNow(), dests: selDests, layout }); fluxoSel = nome; localStorage.setItem('fluxo', nome); await loadFluxos(); toast('Fluxo salvo'); } catch (e) { toast(e.message); } };
window.onSel = (cs, ds) => { $('goFluxo').disabled = !cs.length || !ds.length; };
$('goFluxo').onclick = () => startCopy(stepsNow());

// ---------- Cartão chegou: um clique e nada antes dele ----------
window.onNewCards = (list) => {
  if (!list.length) return; const el = $('novoCartao');
  el.innerHTML = `<div class="aviso-cartao">${I('card')}<div><b>${list.length === 1 ? `O cartão ${esc(list[0].reel || list[0].name)} chegou` : `${list.length} cartões chegaram`}</b><span class="hint">${list.map((v) => `${v.clips} clip(s), ${gb(v.mediaBytes)}`).join(' · ')}</span></div><button class="pri" id="ncGo">${selDests.length ? `Usar “${esc(fluxoSel || 'Dia pronto')}”` : 'Escolher cartão'}</button><button id="ncX">Agora não</button></div>`;
  $('ncX').onclick = () => el.innerHTML = '';
  $('ncGo').onclick = () => { for (const v of list) selCards.set(v.path, { path: v.path, mediaKind: v.mediaKind || 'camera', camLetter: v.camLetter || '', card: v.reel || v.name }); el.innerHTML = ''; drawVols(); if (selDests.length) startCopy(stepsNow()); };
  if (curTab !== 'desc') toast('Cartão chegou. Veja em Descarregar.');
};

// ---------- Pode formatar ----------
$('pfGo').onclick = () => act('pfGo', async () => { $('pfOut').innerHTML = '<p class="hint">Olhando os cartões…</p>'; const r = await api('pode-formatar'); $('pfOut').innerHTML = r.cards.length ? r.cards.map((c) => item(c.level, `${c.name}: ${c.text}`, [c.disks && 'Cópias em ' + c.disks, c.note, (c.missing.length ? c.missing : c.one).slice(0, 5).join(', ')].filter(Boolean).join('. '))).join('') : '<p class="vazio">Nenhum cartão ligado.</p>'; });

// ---------- Notas ----------
let notaRows = [];
const stars = (n, attr) => `<span class="estrelas">${[1, 2, 3, 4, 5].map((i) => `<button class="${i <= n ? 'on' : ''}" ${attr}="${i}" aria-label="${i} estrela(s)">${I(i <= n ? 'starf' : 'star')}</button>`).join('')}</span>`;
window.notaCell = (r) => `<span data-nk="${esc(r.key)}">${stars(r.stars, 'data-st')}</span> <button class="mini" data-nota="${esc(r.key)}">${r.tagTxt || r.notaTxt ? esc([r.tagTxt, r.notaTxt].filter(Boolean).join(': ')) : I('pencil') + ' anotar'}</button>`;
window.bindNotas = (rows) => {
  notaRows = rows; const T = $('dTable'); const redraw = (r) => { const c = T.querySelector(`[data-nk="${CSS.escape(r.key)}"]`)?.closest('td'); if (c) { c.innerHTML = notaCell(r); bind(c); } };
  const bind = (el) => { el.querySelectorAll('[data-st]').forEach((b) => b.onclick = async () => { const r = rows.find((x) => x.key === b.closest('[data-nk]').dataset.nk), n = +b.dataset.st === r.stars ? 0 : +b.dataset.st; try { await api('nota', { key: r.key, stars: n }); r.stars = n; redraw(r); } catch (e) { toast(e.message); } }); el.querySelectorAll('[data-nota]').forEach((b) => b.onclick = () => openNota(rows.find((x) => x.key === b.dataset.nota), redraw)); };
  bind(T);
};
function openNota(r, done) {
  let st = r.stars, tag = r.tag; $('nTit').textContent = r.name; $('nTxt').value = r.notaTxt; $('notaModal').classList.add('on');
  const draw = () => { $('nEst').innerHTML = stars(st, 'data-s2'); $('nTag').innerHTML = [['', 'Sem etiqueta'], ['melhor', 'Melhor'], ['nao-usar', 'Não usar']].map(([k, t]) => `<button class="chip ${tag === k ? 'sel' : ''}" data-t2="${k}">${t}</button>`).join(''); $('nEst').querySelectorAll('[data-s2]').forEach((b) => b.onclick = () => { st = +b.dataset.s2 === st ? 0 : +b.dataset.s2; draw(); }); $('nTag').querySelectorAll('[data-t2]').forEach((b) => b.onclick = () => { tag = b.dataset.t2; draw(); }); }; draw(); $('nTxt').focus();
  $('nOk').onclick = async () => { try { const text = $('nTxt').value.trim(); await api('nota', { key: r.key, stars: st, tag, text }); Object.assign(r, { stars: st, tag, tagTxt: { melhor: 'Melhor', 'nao-usar': 'Não usar' }[tag] || '', notaTxt: text }); done(r); closeNota(); } catch (e) { toast(e.message); } };
}
const closeNota = () => $('notaModal').classList.remove('on'); $('nX').onclick = closeNota; $('notaModal').onclick = (e) => { if (e.target === $('notaModal')) closeNota(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeNota(); });

// ---------- Fechamento ----------
const fecho = (btn, route) => $(btn).onclick = () => act(btn, async () => { $('fecOut').innerHTML = '<p class="hint">Conferindo…</p>'; try { const r = await api(route, xDay()); $('fecOut').innerHTML = item(r.pending ? 'alerta' : 'ok', r.head, r.canais ? `Enviado para: ${r.canais.join(', ') || 'nenhum canal ligado (veja Avisos, na aba Descarregar)'}` : '') + r.items.map((i) => item(i.level, i.text)).join('') + r.warnings.map((w) => item('aviso', w)).join(''); } catch (e) { $('fecOut').innerHTML = ''; throw e; } });
fecho('fecGo', 'fechamento'); fecho('fecEnv', 'fechamento-enviar');

// ---------- DaVinci ----------
const COR = { Green: 'Destaque', Red: 'Problema', Blue: 'Corte', Purple: 'Escrever' }; let coresOn = new Set(['Green']);
async function loadMont() {
  loadTrans();
  try {
    const [d, i] = await Promise.all([api('davinci'), api('davinci-info', xDay())]);
    $('mStatus').textContent = d.aberto ? 'O DaVinci está aberto: monto direto nele. Timelines que já existem não são alteradas.' : d.instalado ? 'O DaVinci está fechado. Abra o DaVinci antes de clicar.' : 'Não achei o DaVinci neste computador. Os arquivos ficam na pasta _DAVINCI do HD, para importar na máquina da edição.';
    $('mMarcas').textContent = i.marcas ? `${i.marcas} marcação(ões) do VMSLink neste dia. Escolha quais entram.` : 'Nenhuma marcação do VMSLink neste dia. Elas vêm do botão Marcar, durante o REC, com a ponte ligada.';
    $('mCores').innerHTML = Object.entries(COR).map(([k, t]) => `<button class="chip ${coresOn.has(k) ? 'sel' : ''}" data-cor="${k}">${t} ${i.cores[k] || 0}</button>`).join(''); document.querySelectorAll('[data-cor]').forEach((b) => b.onclick = () => { coresOn.has(b.dataset.cor) ? coresOn.delete(b.dataset.cor) : coresOn.add(b.dataset.cor); b.classList.toggle('sel'); });
    $('mCortes').textContent = i.cortes ? `${i.cortes} troca(s) de câmera guardadas neste dia. Diga qual câmera está em cada entrada da ATEM.` : 'Nenhum corte guardado neste dia. A ponte do VMSLink, na versão nova, precisa estar ligada na ATEM durante a gravação.';
    const ins = i.usadas.length ? i.usadas : ['1', '2', '3', '4']; $('mMapa').innerHTML = ins.filter((n) => +n > 0).map((n) => `<label>${esc(i.entradas[n] || 'Entrada ' + n)}</label><input class="txt small" maxlength="2" data-in="${esc(n)}" value="${esc(d.mapa[n] || '')}" placeholder="-">`).join('');
    $('mDest').disabled = !i.marcas; $('mCorte').disabled = !i.cortes;
  } catch (e) { toast(e.message); }
}
$('mLoad').onclick = loadMont; const aberto = () => ({ projetoAberto: $('mAberto').checked });
start('mDia', 'davinci-dia', aberto); start('mDest', 'davinci-destaques', () => { if (!coresOn.size) { toast('Escolha pelo menos um tipo de marcação.'); return null; } return { ...aberto(), antes: +$('mAntes').value, depois: +$('mDepois').value, cores: [...coresOn], mp4: $('mMp4').checked }; });
start('mCorte', 'davinci-corte', () => ({ ...aberto(), ajuste: +$('mAjuste').value || 0, mapa: Object.fromEntries([...document.querySelectorAll('[data-in]')].map((e) => [e.dataset.in, e.value.trim().toUpperCase()]).filter(([, v]) => v)) }));

let trClips = [], trSel = [], trDay = '';
const semAc = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
async function loadTrans() { const k = JSON.stringify(xDay()); if (k !== trDay) { trSel = []; trDay = k; } try { const r = await api('transcricoes', xDay()); trClips = r.clips; drawFalas(); } catch (e) { $('trFalas').innerHTML = `<p class="vazio">${esc(e.message)}</p>`; } }
function drawFalas() {
  const q = semAc($('trBusca').value.trim()), have = trClips.filter((c) => c.segs), id = (c, s) => `${c.key}|${s.start}`; let shown = 0;
  $('trFalas').innerHTML = have.map((c) => { const l = c.segs.filter((s) => !q || semAc(s.text).includes(q)); if (!l.length) return ''; return `<h4>${esc([c.participant, c.name].filter(Boolean).join(' · '))}</h4>` + l.map((s) => { if (++shown > 800) return ''; return `<button class="fala ${trSel.some((y) => y.id === id(c, s)) ? 'on' : ''}" data-f="${esc(id(c, s))}"><time>${hms(s.start)}</time><span>${hl(s.text, q)}</span></button>`; }).join(''); }).join('') || `<p class="vazio">${have.length ? (q ? 'Nenhuma frase com isso.' : 'Não ouvi fala nestes clips.') : trClips.length ? 'Este dia ainda não foi transcrito.' : 'Nenhum clip descarregado neste dia.'}</p>`;
  $('trFalas').querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { const k = b.dataset.f, i = trSel.findIndex((y) => y.id === k); if (i >= 0) trSel.splice(i, 1); else for (const c of have) { const s = c.segs.find((s) => id(c, s) === k); if (s) { trSel.push({ id: k, key: c.key, name: c.name, ...s }); break; } } b.classList.toggle('on', i < 0); drawSel(); });
  drawSel();
}
function hl(t, q) { if (!q) return esc(t); const n = semAc(t), i = n.indexOf(q); return i < 0 || n.length !== t.length ? esc(t) : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length)); }
function drawSel() {
  $('trMontar').disabled = !trSel.length;
  $('trSel').innerHTML = trSel.length ? `<h4>${trSel.length} frase(s), ${hms(trSel.reduce((n, s) => n + s.end - s.start, 0))}</h4>` + trSel.map((s, i) => `<div class="item"><div>${esc(s.text)}<p class="hint">${esc(s.name)} em ${hms(s.start)}</p></div><button data-up="${i}" ${i ? '' : 'disabled'} aria-label="Subir">${I('up')}</button><button data-rm="${i}" aria-label="Tirar">${I('x')}</button></div>`).join('') : '<p class="vazio">As frases escolhidas aparecem aqui, na ordem da timeline.</p>';
  $('trSel').querySelectorAll('[data-up]').forEach((b) => b.onclick = () => { const i = +b.dataset.up;[trSel[i - 1], trSel[i]] = [trSel[i], trSel[i - 1]]; drawSel(); }); $('trSel').querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => { trSel.splice(+b.dataset.rm, 1); drawFalas(); });
}
$('trBusca').oninput = drawFalas; start('trGo', 'transcrever'); start('trMontar', 'davinci-texto', () => ({ ...aberto(), nome: $('trNome').value.trim(), trechos: trSel.map(({ key, start, end, text }) => ({ key, start, end, text })) }));

// ---------- Ferramentas ----------
async function loadFerr() {
  const hds = volumes.filter((v) => !v.isCard), old = $('hdSel').value; $('hdSel').innerHTML = hds.map((v) => `<option value="${esc(v.path)}">${esc(v.name)}</option>`).join('') || '<option value="">Nenhum HD ligado</option>'; if (hds.some((v) => v.path === old)) $('hdSel').value = old;
  try { const n = await api('nuvens'), l = [...n.nuvens]; if (n.escolhida && !l.some((x) => x.path === n.escolhida)) l.push({ path: n.escolhida, name: n.escolhida.split('/').pop() }); $('nvSel').innerHTML = l.map((x) => `<option value="${esc(x.path)}" ${x.path === n.escolhida ? 'selected' : ''}>${esc(x.name)}</option>`).join('') || '<option value="">Nenhuma pasta de nuvem neste Mac</option>'; $('lgSt').textContent = (await api('logo')).tem ? 'Logo guardado.' : 'Sem logo.'; } catch {}
}
const addOpt = (sel, p) => { const o = document.createElement('option'); o.value = p; o.textContent = p; $(sel).append(o); $(sel).value = p; };
$('hdPasta').onclick = async () => { const p = await pickFolder(); if (p) addOpt('hdSel', p); }; $('nvPasta').onclick = async () => { const p = await pickFolder(); if (p) addOpt('nvSel', p); };
const hdBody = () => { if (!$('hdSel').value) { toast('Ligue um HD ou escolha uma pasta.'); return null; } return { path: $('hdSel').value }; };
start('hdRe', 'reconferir', hdBody); start('hdCat', 'catalogar', hdBody);
const reRows = (r) => r.changed.map((f) => item('erro', f, 'Mudou desde a cópia: o arquivo estragou ou foi alterado.')).join('') + r.missing.map((f) => item('alerta', f, 'Sumiu.')).join('') + (r.changed.length + r.missing.length ? `<p class="hint">Se outro HD tem a cópia boa, use “Refazer o que falta” no Histórico.</p>` : item('ok', `${r.ok} arquivos iguais ao dia da cópia`));
const drawRe = (r) => $('hdOut').innerHTML = reRows(r);
$('bqGo').onclick = () => act('bqGo', async () => { const r = await api('buscar', { q: $('bqTxt').value }); $('bqOut').innerHTML = r.items.length ? `<p class="hint">${r.total} resultado(s)${r.total > r.items.length ? `, mostrando ${r.items.length}` : ''}</p>` + r.items.map((e) => `<div class="item"><div><b>${esc(e.name)}</b><p class="hint">${[e.participant, e.project, e.date && e.date.split('-').reverse().join('/'), e.card, e.dur, gb(e.size)].filter(Boolean).map(esc).join(' · ')}</p>${e.nota ? `<p class="hint">Nota: ${esc(e.nota)}</p>` : ''}${e.fala ? `<p class="hint">“${esc(e.fala)}”</p>` : ''}${e.copies.map((c) => c.here ? showBtn(c.file, c.disk) : `<span class="disco off">${I('drive')} ${esc(c.disk)}, ${c.on ? 'não está mais lá' : 'desligado'}</span>`).join('')}</div></div>`).join('') : '<p class="vazio">Não achei nada com isso.</p>'; bindShow($('bqOut')); });
$('bqTxt').onkeydown = (e) => { if (e.key === 'Enter') $('bqGo').click(); };
const fiscalRows = (l) => { const bad = l.filter((x) => x.problems.length); return (bad.map((x) => `<div class="item">${luz(x.problems.some((p) => p.kind !== 'info') ? 'alerta' : 'aviso')}<div><b>${esc(x.name)}</b>${x.problems.map((p) => `<p class="hint">${esc(p.text)}</p>`).join('')}</div></div>`).join('')) + (l.length > bad.length ? item('ok', `${l.length - bad.length} clip(s) sem problema`) : ''); };
const drawFiscal = (l, faltam) => $('fiOut').innerHTML = (l.length ? fiscalRows(l) : '') + (faltam ? `<p class="hint">${faltam} clip(s) ainda não foram olhados.</p>` : l.length ? '' : '<p class="vazio">Nenhum clip neste dia.</p>');
$('fiVer').onclick = () => act('fiVer', async () => { const r = await api('fiscal-lista', xDay()); drawFiscal(r.items, r.faltam); });
start('fiGo', 'fiscal'); start('pxGo', 'proxies'); $('pxBraw').onclick = () => act('pxBraw', () => api('proxies-braw', {}));
start('nvGo', 'nuvem', () => { if (!$('nvSel').value) { toast('Escolha a pasta da nuvem.'); return null; } return { pasta: $('nvSel').value, relatorio: $('nvRel').checked, proxies: $('nvPx').checked, destaques: $('nvDe').checked }; });
$('lgFile').onchange = () => { const f = $('lgFile').files[0]; if (!f) return; const r = new FileReader(); r.onload = async () => { try { await api('logo', { data: r.result }); $('lgSt').textContent = 'Logo guardado.'; toast('Logo guardado'); } catch (e) { toast(e.message); } }; r.readAsDataURL(f); };
$('lgDel').onclick = async () => { await api('logo', {}); $('lgFile').value = ''; $('lgSt').textContent = 'Sem logo.'; };
loadFluxos().catch((e) => toast(e.message));
