// VMS Log — interface
const $ = (id) => document.getElementById(id);
const I = (n) => `<svg class="ic"><use href="#i-${n}"/></svg>`;
// Brilho de vidro que segue o mouse nos cartões e clips
document.addEventListener('pointermove', (e) => { const el = e.target.closest?.('.vol,.clip'); if (!el) return; const r = el.getBoundingClientRect(); el.style.setProperty('--mx', `${e.clientX - r.left}px`); el.style.setProperty('--my', `${e.clientY - r.top}px`); }, { passive: true });
// Pílula das abas que desliza até a aba escolhida
function movePill() {
  const nav = document.querySelector('nav'), sel = nav.querySelector('button.sel'); let pill = $('navPill');
  if (!pill) { pill = document.createElement('span'); pill.id = 'navPill'; nav.prepend(pill); }
  if (!sel) return;
  pill.style.width = sel.offsetWidth + 'px'; pill.style.transform = `translateX(${sel.offsetLeft}px)`; pill.style.top = sel.offsetTop + 'px'; pill.style.height = sel.offsetHeight + 'px';
}
addEventListener('resize', movePill); addEventListener('load', movePill);
// Número que conta até o valor (porcentagem do progresso)
function tween(el, to, fmt) { const from = +el.dataset.v || 0; el.dataset.v = to; const t0 = performance.now(); cancelAnimationFrame(el._raf); const step = (t) => { const k = Math.min(1, (t - t0) / 600), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if (k < 1) el._raf = requestAnimationFrame(step); }; el._raf = requestAnimationFrame(step); }
// Anima só o que é novo (sem piscar quando a lista é refeita)
function markNew(container, sel, keyOf, store) { const now = new Set(); container.querySelectorAll(sel).forEach((el) => { const k = keyOf(el); now.add(k); if (!store.has(k)) el.classList.add('in'); }); store.clear(); now.forEach((k) => store.add(k)); }
const seenChk = new Set(), seenTree = new Set(), seenRecent = new Set();
const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const gb = (n) => n >= 1e12 ? (n / 1e12).toFixed(2) + ' TB' : n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(0) + ' MB' : Math.round((n || 0) / 1e3) + ' KB';
const hms = (s) => { s = Math.max(0, Math.round(s || 0)); const p = (n) => String(n).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}h${p(Math.floor(s / 60) % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`; };
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 3200); }
async function api(path, body) {
  const r = await fetch('/api/' + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error || r.statusText); return j;
}

// ---------- Tema (escuro = preto, claro = azul) ----------
const savedTheme = localStorage.getItem('theme');
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
$('theme').onclick = () => {
  const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  const next = cur === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next; localStorage.setItem('theme', next);
};

// ---------- Abas ----------
document.querySelectorAll('nav button[data-tab]').forEach((b) => b.onclick = () => {
  document.querySelectorAll('nav button[data-tab]').forEach((x) => x.classList.toggle('sel', x === b));
  document.querySelectorAll('main section').forEach((s) => s.classList.toggle('on', s.id === 't-' + b.dataset.tab));
  movePill();
  if (b.dataset.tab === 'dia') loadDay();
  if (b.dataset.tab === 'hist') loadHist();
  window.onTab?.(b.dataset.tab);
  if (b.dataset.tab === 'ag') { if (!$('aProj').value) $('aProj').value = $('proj').value; loadAgenda(); }
});

let info = {}, volumes = [];
const selCards = new Map();          // path → { path, name, camLetter, card }
let selDests = [];                   // caminhos, na ordem escolhida
let bDests = [];
let extraDests = JSON.parse(localStorage.getItem('extraDests') || '[]');
let extraCards = [];
let agDay = [];
let agKnown = null;
async function loadAgDay() {
  try {
    const r = await api('agenda', { project: $('proj').value.trim(), sync: true });
    agDay = r.entries;
    // projetos com agenda viram opções no campo Projeto; agenda nova chegando avisa
    const opts = new Set([...r.sync.projects, ...[...$('projList').options].map((o) => o.value)]);
    $('projList').innerHTML = [...opts].map((x) => `<option value="${esc(x)}">`).join('');
    if (agKnown && r.sync.projects.some((p) => !agKnown.includes(p))) toast('Agenda nova chegou: ' + r.sync.projects.filter((p) => !agKnown.includes(p)).join(', '));
    agKnown = r.sync.projects;
    if (!$('proj').value && r.sync.projects.length === 1) { $('proj').value = r.sync.projects[0]; $('proj').oninput(); return; }
  } catch { agDay = []; }
  drawVols();
}
setInterval(loadAgDay, 5 * 60000);

async function init() {
  info = await api('info');
  $('ver').textContent = 'v' + info.version + (info.platform !== 'darwin' ? ' · modo teste (não é Mac)' : '');
  $('proj').value = $('dProj').value = localStorage.getItem('proj') || info.config.project || '';
  $('date').value = $('dDate').value = info.today;
  $('oper').value = info.config.operator || info.defaultOperator || '';
  $('rSheet').value = info.config.sheetUrl || ''; $('rKey').value = info.config.sheetKey || '';
  if (info.config.sheetUrl) loadTabs().catch(() => {});
  $('rPonte').innerHTML = info.ponteReg ? '<span class="g">pasta ponte/registros encontrada, lida automaticamente</span>' : '<span class="hint">a pasta ponte/registros não existe neste Mac (ok se a ponte roda em outro computador)</span>';
  $('rImp').textContent = info.imported ? `${info.imported} REC(s) importados de CSV` : '';
  selDests = JSON.parse(localStorage.getItem('selDests') || '[]');
  await loadVolumes();
  loadAgDay();
  loadLayouts();
  poll();
}
$('proj').oninput = () => { localStorage.setItem('proj', $('proj').value); $('dProj').value = $('proj').value; clearTimeout(loadAgDay.t); loadAgDay.t = setTimeout(loadAgDay, 400); drawPreview(); };
$('date').onchange = () => { $('dDate').value = $('date').value; drawVols(); };

// ---------- Cartões e destinos ----------
async function loadVolumes() {
  $('refresh').disabled = true;
  try { volumes = (await api('volumes')).volumes; } catch (e) { toast(e.message); }
  $('refresh').disabled = false;
  for (const p of [...selCards.keys()]) if (!volumes.some((v) => v.path === p) && !extraCards.some((v) => v.path === p)) selCards.delete(p);
  drawVols();
}
$('refresh').onclick = loadVolumes;
// Cartão ejetado (no Finder ou aqui) ou HD desplugado some da lista sozinho; cartão novo aparece sozinho.
let volSig = '';
setInterval(async () => {
  if (document.hidden) return;
  try {
    const sig = (await api('volumes-nomes')).paths.join('|');
    if (volSig && sig !== volSig) { const antes = new Set(volSig.split('|')); await loadVolumes(); window.onNewCards?.(volumes.filter((v) => v.isCard && !antes.has(v.path))); }
    volSig = sig;
  } catch {}
}, 2500);

const KIND_BADGE = { camera: 'CÂMERA', drone: 'DRONE', audio: 'SOM' };
const slotOf = (c) => c.mediaKind === 'drone' ? 'DRONE' : c.mediaKind === 'audio' ? 'AUDIO' : 'CAM_' + (c.camLetter || 'X');
function volTile(v, sel, num, kind) {
  const used = v.total ? 1 - v.free / v.total : 0;
  const fresh = !seenVols.has(kind + v.path); seenVols.add(kind + v.path);
  return `<div class="vol ${sel ? 'sel' : ''} ${fresh ? 'new' : ''}" style="--i:${volTile.i = (volTile.i || 0) + 1}" data-k="${kind}" data-p="${esc(v.path)}"><span class="num">${num || ''}</span>
    <div class="nm">${esc(v.name)} ${v.isCard ? `<span class="badge">${I({ camera: 'camera', drone: 'drone', audio: 'mic' }[(sel && selCards.get(v.path).mediaKind) || v.mediaKind] || 'card')}${KIND_BADGE[(sel && selCards.get(v.path).mediaKind) || v.mediaKind] || 'CARTÃO'}</span>` : kind === 'dest' ? '<span class="badge hd">HD</span>' : ''}</div>
    <div class="meta">${v.isCard ? `${v.clips} ${v.mediaKind === 'audio' ? 'arquivo(s) de som' : 'clip(s)'} · ${gb(v.mediaBytes)}${v.reel ? ' · ' + esc(v.reel) : ''}` : v.total ? `${gb(v.free)} livres de ${gb(v.total)}` : esc(v.path)}</div>
    ${v.total ? `<div class="bar ${used > .9 ? 'full' : ''}"><i style="width:${(used * 100).toFixed(0)}%"></i></div>` : ''}
    ${kind === 'card' ? `<button class="see" data-see="${esc(v.path)}" data-nm="${esc(v.name)}">${I(v.mediaKind === 'audio' ? 'wave' : 'play')} ${v.mediaKind === 'audio' ? 'Ouvir' : 'Ver clips'}</button>` : ''}
    ${kind === 'card' && sel ? `<div class="row" style="margin-top:8px"><label>Tipo</label><select class="txt" data-kind="${esc(v.path)}" style="min-width:0;flex:1">${[['camera', 'Câmera'], ['drone', 'Drone'], ['audio', 'Som (gravador)']].map(([k, t]) => `<option value="${k}" ${selCards.get(v.path).mediaKind === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
      ${selCards.get(v.path).mediaKind === 'camera' ? `<label>Câmera</label><input class="txt small" maxlength="2" data-cam="${esc(v.path)}" value="${esc(selCards.get(v.path).camLetter)}">` : ''}</div>
      <div class="row"><label>Quem foi gravado</label><select class="txt" data-part="${esc(v.path)}" style="min-width:0;flex:1">${partOptions(selCards.get(v.path).participant)}</select></div>` : ''}
  </div>`;
}
// Participante: automático pela agenda, um da agenda (qualquer dia, para gravação adiantada), nenhum ou outro nome.
function partOptions(cur) {
  const names = [...new Set(agDay.map((e) => e.participant).filter(Boolean))];
  if (typeof cur === 'string' && cur && !names.includes(cur)) names.push(cur);
  const dayP = [...new Set(agDay.filter((e) => e.date === $('date').value).map((e) => e.participant).filter(Boolean))];
  const opt = (v, t, sel) => `<option value="${esc(v)}" ${sel ? 'selected' : ''}>${esc(t)}</option>`;
  return opt('__auto', `Automático pela agenda${dayP.length ? ' (' + dayP.join(' / ') + ')' : ''}`, cur === undefined) + names.map((n) => opt(n, n, cur === n)).join('') + opt('', 'Nenhum (sem pasta de participante)', cur === '') + opt('__outro', 'Outro nome…', false);
}
const seenVols = new Set();
function drawVols() {
  const cards = [...volumes.filter((v) => v.isCard), ...extraCards];
  volTile.i = 0;
  $('cards').innerHTML = cards.length ? cards.map((v) => volTile(v, selCards.has(v.path), I('check'), 'card')).join('') : '<p class="hint">Nenhum cartão com clips encontrado. Coloque o cartão no leitor e toque em Atualizar.</p>';
  const dests = [...volumes.filter((v) => !v.isCard), ...extraDests.filter((p) => !volumes.some((v) => v.path === p)).map((p) => ({ path: p, name: p.split('/').pop() || p, total: 0 }))];
  $('dests').innerHTML = dests.length ? dests.map((v) => volTile(v, selDests.includes(v.path), selDests.indexOf(v.path) + 1, 'dest')).join('') : '<p class="hint">Nenhum HD encontrado. Conecte o HD ou use Escolher pasta.</p>';
  $('bDests').innerHTML = dests.map((v) => volTile(v, bDests.includes(v.path), bDests.indexOf(v.path) + 1, 'bdest')).join('');
  document.querySelectorAll('[data-see]').forEach((b) => b.onclick = (ev) => { ev.stopPropagation(); showClips(b.dataset.see, b.dataset.nm); });
  document.querySelectorAll('.vol').forEach((el) => el.onclick = (ev) => {
    if (['INPUT', 'BUTTON', 'SELECT', 'OPTION'].includes(ev.target.tagName)) return;
    const p = el.dataset.p, k = el.dataset.k;
    if (k === 'card') {
      if (selCards.has(p)) selCards.delete(p);
      else { const v = cards.find((x) => x.path === p); selCards.set(p, { path: p, mediaKind: v.mediaKind || 'camera', camLetter: v.camLetter || '', card: v.reel || v.name }); }
    } else if (k === 'dest') { selDests = selDests.includes(p) ? selDests.filter((x) => x !== p) : [...selDests, p]; localStorage.setItem('selDests', JSON.stringify(selDests)); }
    else { bDests = bDests.includes(p) ? bDests.filter((x) => x !== p) : [...bDests, p]; $('bGo').disabled = !bDests.length; }
    drawVols();
  });
  document.querySelectorAll('[data-cam]').forEach((i) => i.oninput = () => { selCards.get(i.dataset.cam).camLetter = i.value.toUpperCase(); drawPreview(); });
  document.querySelectorAll('[data-kind]').forEach((i) => { i.onclick = (e) => e.stopPropagation(); i.onchange = () => { selCards.get(i.dataset.kind).mediaKind = i.value; drawVols(); }; });
  document.querySelectorAll('[data-part]').forEach((i) => { i.onclick = (e) => e.stopPropagation(); i.onchange = () => {
    const c = selCards.get(i.dataset.part); let v = i.value;
    if (v === '__outro') { v = (prompt('Nome de quem foi gravado:') || '').trim(); if (!v) { drawVols(); return; } }
    c.participant = v === '__auto' ? undefined : v; drawVols();
  }; });
  drawPreview();
}
function drawPreview() {
  const cs = [...selCards.values()], ds = selDests.filter((p) => volumes.some((v) => v.path === p) || extraDests.includes(p));
  const bytes = cs.reduce((s, c) => s + ((volumes.find((v) => v.path === c.path) || extraCards.find((v) => v.path === c.path))?.mediaBytes || 0), 0);
  $('go').disabled = !cs.length || !ds.length;
  window.onSel?.(cs, ds);
  $('go').textContent = cs.length && ds.length ? `Descarregar ${cs.length} cartão(ões) para ${ds.length} destino(s)` : 'Descarregar';
  if (!cs.length || !ds.length) { $('preview').textContent = 'Escolha os cartões e pelo menos um destino.'; scheduleCheck(); return; }
  $('preview').innerHTML = `${cs.length} cartão(ões), cerca de <b>${gb(bytes)}</b>, para ${ds.length} destino(s). Cada arquivo é lido uma vez do cartão, gravado em todos os destinos ao mesmo tempo e relido em cada um para conferir o xxHash64. O que você já tem é conferido e pulado. No fim, o relatório (PDF + CSV) é salvo sozinho nos HDs.`;
  scheduleCheck();
}

// ---------- Organização + checagem antes de copiar ----------
let layouts = {}, layout = 'pessoa-dia', layoutCustom = '', lastCheck = null;
async function loadLayouts() {
  try { const r = await api('organizacao'); layouts = r.layouts; layout = r.layout; layoutCustom = r.custom; } catch {}
  $('layoutCustom').value = layoutCustom;
  drawLayouts();
}
function drawLayouts() {
  $('layouts').innerHTML = Object.entries(layouts).map(([k, v]) => `<button class="chip ${layout === k ? 'sel' : ''}" data-lay="${k}">${esc(v.nome)}</button>`).join('') + `<button class="chip ${layout === 'custom' ? 'sel' : ''}" data-lay="custom">${I('pencil')} Personalizado</button>`;
  $('customRow').style.display = layout === 'custom' ? '' : 'none';
  document.querySelectorAll('[data-lay]').forEach((b) => b.onclick = async () => {
    if (b.dataset.lay === 'custom') { layout = 'custom'; drawLayouts(); $('layoutCustom').focus(); if (!$('layoutCustom').value) return; }
    try { const r = await api('organizacao', { layout: b.dataset.lay, custom: $('layoutCustom').value.trim() }); layout = r.layout; drawLayouts(); scheduleCheck(); toast('Organização: ' + (layouts[layout]?.nome || 'personalizada')); } catch (e) { toast(e.message); }
  });
}
$('layoutSave').onclick = async () => { try { await api('organizacao', { layout: 'custom', custom: $('layoutCustom').value.trim() }); layout = 'custom'; drawLayouts(); scheduleCheck(); toast('Modelo personalizado salvo'); } catch (e) { toast(e.message); } };
function scheduleCheck() { clearTimeout(scheduleCheck.t); scheduleCheck.t = setTimeout(runCheck, 350); }
async function runCheck() {
  const cs = [...selCards.values()], ds = selDests.filter((p) => volumes.some((v) => v.path === p) || extraDests.includes(p));
  if (!cs.length) { lastCheck = null; $('tree').innerHTML = '<p class="hint">Escolha os cartões e os destinos para ver as pastas.</p>'; $('checks').innerHTML = '<p class="hint">Escolha os cartões e os destinos. Eu confiro espaço, formato do HD (FAT32/NTFS), data dos clips, câmera repetida, bateria e o que você já tem.</p>'; return; }
  const seq = runCheck.seq = (runCheck.seq || 0) + 1;
  $('checks').innerHTML = '<p class="hint">Conferindo…</p>';
  let r; try { r = await api('checar-tudo', { cards: cs, dests: ds, project: $('proj').value.trim(), date: $('date').value }); } catch (e) { $('checks').innerHTML = `<p class="r">${esc(e.message)}</p>`; return; }
  if (seq !== runCheck.seq) return;
  lastCheck = r;
  const ic = { erro: 'x', alerta: 'alert', aviso: 'info', ok: 'check' };
  $('checks').innerHTML = (r.items.length ? r.items : [{ level: 'ok', text: 'Tudo certo para descarregar.' }]).map((x, i) => `<div class="chk ${x.level}" style="--i:${i}" data-k="${esc(x.level + x.text)}"><i>${I(ic[x.level])}</i><span>${esc(x.text)}</span></div>`).join('');
  markNew($('checks'), '.chk', (el) => el.dataset.k, seenChk);
  drawTree(r.folders, ds.length ? ds : ['(escolha o HD)']);
  $('go').disabled = r.blocked || !ds.length;
  if (r.blocked) $('go').textContent = 'Resolva os itens em vermelho';
  if ($('goFluxo')) $('goFluxo').disabled = $('go').disabled;
}
function drawTree(folders, roots) {
  let i = 0;
  const node = () => ({ kids: new Map(), leaf: null });
  const html = roots.map((root) => {
    const top = node();
    for (const f of folders) { let n = top; const parts = f.rel.split('/'); parts.forEach((p, k) => { if (!n.kids.has(p)) n.kids.set(p, node()); n = n.kids.get(p); if (k === parts.length - 1) n.leaf = f; }); }
    const walk = (n) => '<ul>' + [...n.kids.entries()].map(([name, c]) => c.leaf
      ? `<li style="--i:${i++}" data-k="${esc(c.leaf.rel)}"><span class="leaf">${I('card')}<b>${esc(name)}</b><small>${esc(c.leaf.name)} · ${c.leaf.files} arquivo(s) · ${gb(c.leaf.bytes)}${c.leaf.have ? ` · ${gb(c.leaf.have)} você já tem` : ''}</small></span></li>`
      : `<li style="--i:${i++}" data-k="${esc(name)}"><span class="dir">${I('folder')}${esc(name)}</span>${walk(c)}</li>`).join('') + '</ul>';
    return `<li style="--i:${i++}" data-k="${esc(root)}"><span class="root">${I('drive')}${esc(root.split('/').pop() || root)}</span>${walk(top)}</li>`;
  }).join('');
  $('tree').innerHTML = `<ul>${html}</ul>`;
  markNew($('tree'), 'li', (el) => [...el.parentElement.closest('li') ? [el.parentElement.closest('li').dataset.k] : [], el.dataset.k].join('/'), seenTree);
}
async function pickFolder() { try { return (await api('escolher-pasta', {})).path; } catch (e) { const p = prompt('Caminho da pasta:'); return p && p.trim(); } }
$('addDest').onclick = async () => { const p = await pickFolder(); if (!p) return; if (!extraDests.includes(p)) extraDests.push(p); localStorage.setItem('extraDests', JSON.stringify(extraDests)); selDests = [...selDests.filter((x) => x !== p), p]; localStorage.setItem('selDests', JSON.stringify(selDests)); drawVols(); };
$('bAddDest').onclick = async () => { const p = await pickFolder(); if (!p) return; if (!extraDests.includes(p)) extraDests.push(p); localStorage.setItem('extraDests', JSON.stringify(extraDests)); bDests = [...bDests.filter((x) => x !== p), p]; $('bGo').disabled = false; drawVols(); };
$('addCard').onclick = async () => { const p = await pickFolder(); if (!p) return; await api('config', { extraRoots: [...new Set([...(info.config.extraRoots || []), p.replace(/\/[^/]*$/, '') || p])] }).then((r) => info.config = r.config).catch(() => {}); const name = p.split('/').pop(); extraCards.push({ path: p, name, isCard: true, clips: '?', mediaBytes: 0 }); selCards.set(p, { path: p, mediaKind: 'camera', camLetter: '', card: name }); drawVols(); };

// ---------- Ver clips (antes de descarregar) ----------
const isSafari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
async function showClips(card, name) {
  $('clipsModal').classList.add('on'); $('player').style.display = 'none'; $('player').innerHTML = '';
  $('clipsTitle').textContent = name; $('clipsGrid').innerHTML = '<p class="hint">Lendo os clips…</p>';
  $('clipsHint').innerHTML = 'Toque num clip para assistir ou ouvir. Drone (H.264/H.265) e som (WAV) tocam aqui. ProRes toca aqui no <b>Safari</b>; BRAW abre no <b>Blackmagic RAW Player</b> do Mac (vem com o DaVinci Resolve / Blackmagic Camera Setup). Nada é alterado no cartão.';
  let clips;
  try { clips = (await api('clips', { card })).clips; } catch (e) { $('clipsGrid').innerHTML = `<p class="r">${esc(e.message)}</p>`; return; }
  if (!clips.length) { $('clipsGrid').innerHTML = '<p class="hint">Nenhum clip neste cartão.</p>'; return; }
  const total = clips.reduce((s, c) => s + c.size, 0);
  $('clipsTitle').textContent = `${name} · ${clips.length} clip(s) · ${gb(total)}`;
  $('clipsGrid').innerHTML = clips.map((c, i) => `<div class="clip" data-i="${i}">
    <div class="th" id="th${i}">${c.audio ? I('wave') + ' ' + esc(c.ext.toUpperCase()) : c.ext === 'braw' ? 'BRAW' : '…'}<span class="dur">${esc(c.duration)}</span></div>
    <div class="inf"><b>${c.damaged ? I('alert') + ' ' : ''}${esc(c.name)}</b><span>${[c.codec, c.res, c.fps && c.fps + ' fps', c.scene && 'cena ' + c.scene, c.take && 'take ' + c.take, gb(c.size)].filter(Boolean).map(esc).join(' · ')}</span>${c.tcIn ? `<br><span>TC ${esc(c.tcIn)} → ${esc(c.tcOut)}</span>` : ''}${c.damaged ? `<div class="r">${esc(c.damaged)}</div>` : ''}</div></div>`).join('');
  // miniaturas uma a uma (o Mac gera pelo Quick Look)
  for (const [i, c] of clips.entries()) {
    if (c.audio) continue;
    const img = new Image();
    img.onload = () => { const el = $('th' + i); if (el) { el.style.backgroundImage = `url("${img.src}")`; el.firstChild.textContent = ''; } };
    img.onerror = () => { const el = $('th' + i); if (el && el.firstChild) el.firstChild.textContent = c.ext === 'braw' ? 'BRAW (sem miniatura)' : 'sem miniatura'; };
    img.src = '/api/miniatura?f=' + encodeURIComponent(c.path);
    await new Promise((r) => { img.addEventListener('load', r); img.addEventListener('error', r); setTimeout(r, 4000); });
  }
  document.querySelectorAll('.clip').forEach((el) => el.onclick = () => play(clips[+el.dataset.i]));
}
function play(c) {
  const pl = $('player'); pl.style.display = '';
  const open = `<button data-open="padrao">Abrir no Mac${c.ext === 'braw' ? ' (Blackmagic RAW Player)' : c.audio ? '' : ' (QuickTime)'}</button><button data-open="quicklook">Quick Look</button>`;
  const head = `<div class="row" style="justify-content:space-between"><b>${esc(c.name)}</b><span class="hint">${esc(c.codec)} · ${esc(c.res)} · TC ${esc(c.tcIn)}</span></div>`;
  if (c.ext === 'braw') pl.innerHTML = head + `<p class="hint">BRAW não toca em navegador nenhum. Abra no player do Mac:</p><div class="row">${open}</div>`;
  else if (c.audio) pl.innerHTML = head + `<audio controls autoplay src="/api/video?f=${encodeURIComponent(c.path)}" style="width:100%"></audio><div class="row">${open}</div>`;
  else {
    pl.innerHTML = head + `<video controls autoplay playsinline src="/api/video?f=${encodeURIComponent(c.path)}"></video><div class="row">${open}<span class="hint" id="vMsg"></span></div>`;
    const v = pl.querySelector('video');
    const fail = () => { $('vMsg').innerHTML = isSafari ? 'O Safari não conseguiu tocar este arquivo. Use Abrir no Mac.' : 'Este navegador não toca ProRes. Abra o app no <b>Safari</b> (localhost:9922) ou use Abrir no Mac.'; };
    v.onerror = fail; v.onloadedmetadata = () => { if (!v.videoWidth) fail(); };
  }
  pl.querySelectorAll('[data-open]').forEach((b) => b.onclick = async () => { try { await api('abrir', { path: c.path, como: b.dataset.open }); toast('Abrindo no Mac…'); } catch (e) { toast(e.message); } });
  pl.scrollIntoView({ behavior: 'smooth' });
}
$('clipsClose').onclick = () => { $('clipsModal').classList.remove('on'); $('player').innerHTML = ''; };
$('clipsModal').onclick = (e) => { if (e.target === $('clipsModal')) $('clipsClose').onclick(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('clipsClose').onclick(); });

// ---------- Descarregar ----------
$('go').onclick = () => startCopy();
async function startCopy(steps) {
  const project = $('proj').value.trim();
  if (!project && !confirm('Sem nome de projeto. Continuar assim?')) return;
  try {
    await api('config', { project });
    $('go').disabled = true;
    clearTimeout(scheduleCheck.t); await runCheck();
    const chk = lastCheck || { items: [] };
    if (chk.blocked) { toast('Resolva os itens em vermelho antes de descarregar.'); $('checks').scrollIntoView({ behavior: 'smooth' }); return; }
    const alerts = chk.items.filter((w) => w.level === 'alerta');
    if (alerts.length && !confirm(`Atenção:\n\n${alerts.map((a) => '- ' + a.text).join('\n')}\n\nDescarregar mesmo assim?`)) { $('go').disabled = false; return; }
    $('done').innerHTML = '';
    const r = await api(steps ? 'dia-pronto' : 'descarregar', { steps, cards: [...selCards.values()], dests: selDests, project, date: $('date').value, operator: $('oper').value.trim() });
    toast(`${r.queued} cartão(ões) na fila`);
    selCards.clear(); drawVols();
  } catch (e) { toast(e.message); }
}
$('cancel').onclick = async () => { if (confirm('Cancelar a descarga em andamento? O arquivo pela metade é apagado do destino.')) await api('cancelar', {}); };

let wasBusy = false, lastSeq = null, recentKey = '';
const speeds = [];
function drawSpark() {
  const max = Math.max(1, ...speeds), n = speeds.length; if (n < 2) return;
  const pts = speeds.map((v, i) => `${(i / (n - 1) * 300).toFixed(1)},${(42 - v / max * 38).toFixed(1)}`);
  $('sparkL').setAttribute('d', 'M' + pts.join(' L')); $('sparkA').setAttribute('d', `M0,44 L${pts.join(' L')} L300,44 Z`);
}
// Som no fim (sem arquivo de áudio): duas notas subindo = deu certo; uma nota grave = deu problema.
function chime(ok) {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    (ok ? [660, 990] : [220, 180]).forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; o.type = 'sine'; o.connect(g); g.connect(ac.destination); const t = ac.currentTime + i * 0.16; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35); o.start(t); o.stop(t + 0.4); });
  } catch {}
}
const CHECK = '<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" fill="rgba(47,191,113,.18)" stroke="#2fbf71" stroke-width="2"/><path d="M15 27l7 7 15-16" fill="none" stroke="#2fbf71" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const WARN = '<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" fill="rgba(255,77,90,.16)" stroke="#ff4d5a" stroke-width="2"/><path d="M26 14v16M26 37v1" fill="none" stroke="#ff4d5a" stroke-width="4" stroke-linecap="round"/></svg>';
let pollT = 0;
async function poll() {
  try {
    const s = await api('estado'), p = s.progress, busy = p.phase !== 'parado';
    $('prog').style.display = busy ? '' : 'none';
    $('cancel').disabled = !busy;
    window.onPoll?.(s, busy);
    if (busy) {
      const pct = p.total ? (p.done / p.total) * 100 : 0;
      const ph = { copiando: 'Copiando', conferindo: 'Conferindo xxHash', backup: 'Backup', refazendo: 'Refazendo', mhl: 'Gravando MHL', revisando: 'Revisando o que já tem', relatorio: 'Relatório' }[p.phase] || p.label || p.phase;
      $('pPhase').textContent = ph; $('pPhase').className = 'phase ' + p.phase;
      $('pTitle').textContent = p.card;
      speeds.push(p.speed || 0); if (speeds.length > 90) speeds.shift(); drawSpark();
      const rk = (p.recent || []).map((x) => x.rel).join('|');
      if (rk !== recentKey) { recentKey = rk; $('recent').innerHTML = (p.recent || []).map((x) => `<li class="${x.ok ? '' : 'bad'}" data-k="${esc(x.rel)}">${I(x.ok ? 'check' : 'x')}<span>${esc(x.rel)}</span> <span class="hint">${gb(x.size)}</span></li>`).join(''); markNew($('recent'), 'li', (el) => el.dataset.k, seenRecent); }
      tween($('pPct'), pct, (v) => v.toFixed(1) + '%'); $('pBar').style.width = pct + '%';
      $('pFile').textContent = p.file || '-'; $('pFiles').textContent = `${p.filesDone}/${p.filesTotal}`;
      $('pSpeed').textContent = p.speed && p.phase !== 'tarefa' ? (p.speed / 1e6).toFixed(0) + ' MB/s' : '-'; $('pEta').textContent = p.eta ? hms(p.eta) : '-';
      $('pQueue').textContent = s.queue.length ? `Na fila: ${s.queue.join(', ')}` : '';
      document.title = `${pct.toFixed(0)}% · VMS Log`;
    } else document.title = 'VMS Log';
    $('pErr').innerHTML = p.errors.slice(-8).map((e) => `<div class="err">${I('alert')} ${esc(e)}</div>`).join('') + (p.notes || []).slice(-6).map((e) => `<div class="hint y">${I('info')} ${esc(e)}</div>`).join('');
    if (!busy && p.msg && p.seq !== lastSeq) {
      const fresh = lastSeq !== null; lastSeq = p.seq; // cada término tem um número: tarefa rápida ou repetida também aparece
      const ok = p.lastStatus === 'ok';
      const rep = p.lastReport;
      const task = p.lastTask && !p.lastId && !rep; window.onTaskDone?.(p, fresh);
      $('done').innerHTML = `<div class="donebox ${ok ? 'ok' : ''}">${ok ? CHECK : WARN}<div style="flex:1"><div class="msg ${ok ? 'okmsg' : 'r'}">${esc(p.msg)}</div>` + (p.errors.length ? p.errors.map((e) => `<div class="err">${I('alert')} ${esc(e)}</div>`).join('') : '') + (p.notes || []).map((e) => `<div class="y" style="font-size:12.5px">${I('info')} ${esc(e)}</div>`).join('') +
        (rep ? `<div class="hint">Relatório do dia salvo${rep.copiedTo?.length ? ` em ${rep.copiedTo.length} HD(s), na pasta _RELATORIOS do projeto` : ''}.</div>` : '') +
        `<div class="row">${rep ? `<button class="pri" data-href="${rep.pdf}">${I('file')} Abrir relatório (PDF)</button><button data-href="${rep.csv}">${I('download')} CSV</button>` : ''}` +
        (ok && !task ? `<button id="ejectLast">${I('eject')} Ejetar cartões descarregados</button>` : '') +
        (p.lastId && (p.lastStatus === 'incompleto' || p.lastStatus === 'erro' || p.lastStatus === 'com erros') ? `<button class="pri" id="redoLast">${I('redo')} Refazer o que falta</button>` : '') + `<button id="toLogger">${I('list')} Ver no logger do dia</button>` + '</div>' + (window.resultHtml?.(p) || '') + '</div></div>';
      $('done').querySelectorAll('[data-href]').forEach((b) => b.onclick = () => window.open(b.dataset.href, '_blank'));
      if ($('toLogger')) $('toLogger').onclick = () => document.querySelector('[data-tab=dia]').click();
      if (fresh) chime(ok);
      if ($('ejectLast')) $('ejectLast').onclick = ejectDone;
      if ($('redoLast')) $('redoLast').onclick = () => redo([p.lastId]);
      if (fresh) { speeds.length = 0; loadVolumes(); try { new Notification('VMS Log', { body: p.msg }); } catch {} }
    }
    if (lastSeq === null) lastSeq = p.seq;
    wasBusy = busy;
  } catch {}
  clearTimeout(pollT); pollT = setTimeout(poll, wasBusy ? 700 : 2000);
}
async function redo(ids) {
  try { const r = await api('refazer', { ids }); toast(`Refazendo ${r.queued} descarga(s): só os arquivos que não passaram`); document.querySelector('[data-tab=desc]').click(); }
  catch (e) { toast(e.message); }
}
async function ejectDone() {
  const h = await api('descargas');
  const recent = h.offloads.filter((o) => o.status === 'ok' && o.source !== undefined || o.status === 'ok').slice(0, 6);
  const paths = [...new Set(volumes.filter((v) => v.isCard && recent.some((o) => o.volume === v.name)).map((v) => v.path))];
  for (const p of paths) { try { await api('ejetar', { path: p }); toast('Ejetado: ' + p); volumes = volumes.filter((v) => v.path !== p); selCards.delete(p); drawVols(); } catch (e) { toast('Não ejetou ' + p + ': ' + e.message); } }
  loadVolumes();
}
if ('Notification' in window && Notification.permission === 'default') document.addEventListener('click', () => Notification.requestPermission(), { once: true });

// ---------- Logger do dia ----------
async function loadDay() {
  $('dTable').innerHTML = '<tr><td class="hint">Carregando…</td></tr>';
  let d;
  try { d = await api('dia', { date: $('dDate').value, project: $('dProj').value.trim() }); } catch (e) { $('dTable').innerHTML = `<tr><td class="r">${esc(e.message)}</td></tr>`; return; }
  const t = d.totals;
  $('dTiles').innerHTML = [['Clips', t.clips], ['Arquivos', t.files], ['Total', gb(t.bytes)], ['Duração', t.durationTxt || '0'], ['Verificados', `${t.verified}/${t.files}`, t.verified === t.files], ['Cruzados c/ VMSLink', `${t.matched}/${t.camClips ?? t.clips}`, t.matched === (t.camClips ?? t.clips)], ...(t.drone?.clips ? [['Drone', `${t.drone.clips} · ${t.drone.durationTxt}`]] : []), ...(t.audio?.clips ? [['Som', `${t.audio.clips} · ${t.audio.durationTxt}`]] : []), ['RECs no registro', t.recs], ['Duplicados', t.duplicates, !t.duplicates], ['Clips danificados', t.damaged, !t.damaged]]
    .map(([k, v, ok]) => `<div class="tile"><small>${k}</small><b class="${ok === true ? 'g' : ok === false ? 'y' : ''}">${esc(v)}</b></div>`).join('');
  $('dWarn').innerHTML = d.warnings.map((w) => `<div class="err">${I('alert')} ${esc(w)}</div>`).join('') +
    (d.dayAgenda?.length ? `<div class="hint" style="margin-top:6px"><b>Agenda do dia:</b> ${d.dayAgenda.map((e) => esc(`${e.start ? e.start + (e.end ? '–' + e.end : '') + ' ' : ''}${e.place}${e.people ? ' · ' + e.people : ''}`)).join(' | ')}</div>` : '');
  const cols = [['participant', 'Participante'], ['camLetter', 'Cam'], ['name', 'Clip'], ['place', 'Local'], ['people', 'Pessoas'], ['scene', 'Cena'], ['take', 'Take'], ['good', 'Bom'], ['tcIn', 'TC entrada'], ['tcOut', 'TC saída'], ['duration', 'Duração'], ['fps', 'FPS'], ['codec', 'Codec'], ['res', 'Resolução'], ['sizeTxt', 'Tamanho'], ['xxh64', 'xxHash64'], ['verified', 'Cópias'], ['matchHow', 'Cruzado por'], ['note', 'Obs.']];
  cols.splice(3, 0, ['nota', 'Nota']);
  const clips = d.rows.filter((r) => r.isClip);
  $('dTable').innerHTML = `<tr>${cols.map(([, h]) => `<th>${h}</th>`).join('')}</tr>` + (clips.length ? clips.map((r) => `<tr>${cols.map(([k]) => {
    if (k === 'verified') return `<td class="${r.verified === 'Sim' ? 'g' : 'r'}">${I(r.verified === 'Sim' ? 'check' : 'x')} ${r.copies}</td>`;
    if (k === 'matchHow') return `<td class="${/^não se aplica/.test(r.matchHow || '') ? '' : r.matchHow ? (r.matchHow === 'hora de início' || r.matchHow === 'gerado do arquivo' ? 'y' : 'g') : 'r'}">${esc(r.matchHow || 'sem registro')}</td>`;
    if (k === 'nota') return `<td>${window.notaCell ? notaCell(r) : ''}</td>`;
    if (k === 'good') return `<td>${r.good ? I('star') : ''}</td>`;
    if (k === 'name' && r.damaged) return `<td class="r" title="${esc(r.damaged)}">${I('alert')} ${esc(r.name)}</td>`;
    return `<td class="${k === 'xxh64' ? 'mono' : ''}">${esc(r[k])}</td>`;
  }).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length}" class="hint">Nenhum clip descarregado neste dia${$('dProj').value ? ' para este projeto' : ''}.</td></tr>`);
  window.bindNotas?.(clips);
  const noRec = clips.filter((r) => !r.matchHow);
  $('dGenRow').style.display = noRec.length ? '' : 'none';
  $('dGen').textContent = `Criar registro dos ${noRec.length} clip(s) sem REC` + (info.config.sheetUrl ? ' e enviar à planilha' : '');
  const dmg = clips.filter((r) => r.damaged);
  $('dOrph').innerHTML = (dmg.length ? `<h2>Clips danificados no cartão</h2>${dmg.map((r) => `<div class="err">${I('alert')} ${esc(r.card)}/${esc(r.rel)}: ${esc(r.damaged)}</div>`).join('')}<p class="hint">A cópia é idêntica ao cartão (xxHash confere), mas o próprio arquivo veio incompleto da câmera. Teste no DaVinci.</p>` : '') +
    `<h2>Conferência com o VMSLink</h2>` +
    (d.orphanRecs.length ? `<p class="r"><b>${d.orphanRecs.length} REC(s) registrados sem arquivo nos cartões descarregados:</b></p><table><tr><th>Câmera</th><th>Prefixo</th><th>Cena</th><th>Take</th><th>Início</th><th>TC entrada</th><th>Duração</th><th>Clip</th></tr>${d.orphanRecs.map((x) => `<tr><td>${esc(x.camera || x.camName)}</td><td>${esc(x.prefix)}</td><td>${esc(x.scene)}</td><td>${esc(x.take)}</td><td>${esc(x.start)}</td><td>${esc(x.tcIn)}</td><td>${esc(x.duration)}</td><td>${esc(x.clip)}</td></tr>`).join('')}</table>` : '<p class="g">' + I('check') + ' Todo REC do registro tem arquivo.</p>') +
    (noRec.length ? `<p class="y"><b>${noRec.length} arquivo(s) sem REC no registro:</b> ${noRec.map((r) => esc(r.name)).join(', ')}</p>` : clips.length ? '<p class="g">' + I('check') + ' Todo arquivo tem REC no registro.</p>' : '') +
    `<h2 style="margin-top:16px">Duplicados em todos os cartões${$('dProj').value ? ' do projeto' : ''}</h2>` +
    (d.dupGroups.length ? d.dupGroups.map((g) => `<div style="margin:8px 0"><b class="${g.kind === 'idêntico' ? 'y' : 'r'}">${g.kind === 'idêntico' ? `Idênticos (mesmo xxHash ${esc(g.xxh64)})${g.sameName ? '' : ', com nomes diferentes'}` : `Mesmo nome “${esc(g.name)}”, conteúdo diferente`}</b>` +
      g.items.map((it) => `<div class="mono hint">${esc(it.card)}/${esc(it.rel)} · ${gb(it.size)} · ${esc(it.xxh64 || '?')}</div>`).join('') + '</div>').join('')
      : '<p class="g">' + I('check') + ' Nenhum duplicado: nenhum nome repetido com conteúdo diferente e nenhum conteúdo igual em dois lugares (comparado pelo xxHash64).</p>');
}
$('dLoad').onclick = loadDay;
$('dSend').onclick = async () => {
  const project = $('dProj').value.trim();
  if (!project && !confirm('Sem projeto escolhido: vou mandar todas as descargas para a aba "Log de cartões geral". Continuar?')) return;
  $('dSend').disabled = true; $('dSendSt').className = 'hint'; $('dSendSt').textContent = 'Enviando…';
  const t = setInterval(async () => { try { const g = (await api('gerar-progresso')).progress; if (g) $('dSendSt').textContent = `Enviando… ${g.done}/${g.total}`; } catch {} }, 1000);
  try {
    const r = await api('enviar-log', { project, marcarRec: $('dMark').checked });
    $('dSendSt').className = r.errors.length ? 'r' : 'g';
    $('dSendSt').textContent = `${r.errors.length ? 'Atenção:' : ''} ${r.files} arquivo(s) de ${r.days} dia(s) na aba “${r.logSheet}”` + ($('dMark').checked ? `, ${r.recs} REC(s) marcados` : '') + (r.errors.length ? ` · ${r.errors.length} erro(s): ${r.errors[0]}` : '') + (r.batch === false ? ' (o script antigo envia uma linha por vez; reimplante a versão nova para ficar rápido)' : '');
  } catch (e) { $('dSendSt').className = 'r'; $('dSendSt').textContent = e.message; }
  clearInterval(t); $('dSend').disabled = false;
};
$('dGen').onclick = async () => {
  if (!confirm('Criar uma linha de registro para cada clip sem REC' + (info.config.sheetUrl ? ' e gravar na planilha do projeto?' : '?'))) return;
  $('dGen').disabled = true;
  const t = setInterval(async () => { try { const g = (await api('gerar-progresso')).progress; if (g) $('dGenSt').textContent = `Enviando à planilha… ${g.done}/${g.total}`; } catch {} }, 1000);
  try {
    const r = await api('gerar-registro', { date: $('dDate').value, project: $('dProj').value.trim() });
    $('dGenSt').innerHTML = `<span class="g">${I('check')} ${r.created} linha(s) criadas${r.sheet ? `, ${r.sent} gravadas na planilha` : ' (só neste Mac: configure a planilha na aba Registro)'}.</span>` + r.errors.map((e) => `<div class="err">${I('alert')} ${esc(e)}</div>`).join('');
    toast(`${r.created} registro(s) criados` + (r.sheet ? `, ${r.sent} na planilha` : ''));
    await loadDay();
  } catch (e) { $('dGenSt').innerHTML = `<span class="r">${esc(e.message)}</span>`; }
  clearInterval(t); $('dGen').disabled = false;
};
$('dReport').onclick = async () => {
  $('dReport').disabled = true; $('dLinks').innerHTML = '<span class="hint">Gerando…</span>';
  try {
    const r = await api('relatorio', { date: $('dDate').value, project: $('dProj').value.trim(), miniaturas: $('dMini').checked, web: $('dWeb').checked });
    $('dLinks').innerHTML = `<a href="${r.pdf}"><button>${I('download')} PDF</button></a><a href="${r.csv}"><button>${I('download')} CSV</button></a>` + (r.web ? `<a href="${r.web}" target="_blank"><button>${I('link')} Página web</button></a>` : '') +
      (r.copiedTo.length ? `<span class="hint">Também salvo em: ${r.copiedTo.map((p) => `<span class="path">${esc(p)}</span>`).join(', ')}</span>` : '');
    $('dWarn').innerHTML = r.warnings.map((w) => `<div class="err">${I('alert')} ${esc(w)}</div>`).join('');
  } catch (e) { $('dLinks').innerHTML = `<span class="r">${esc(e.message)}</span>`; }
  $('dReport').disabled = false;
};

// ---------- Histórico e backup ----------
const bSel = new Set();
async function loadHist() {
  const h = await api('descargas');
  $('hTable').innerHTML = '<tr><th></th><th>Data</th><th>Projeto</th><th>Cam</th><th>Cartão</th><th>Arquivos</th><th>Tamanho</th><th>Status</th><th>Cópias</th><th></th></tr>' + (h.offloads.length ? h.offloads.map((o) => `<tr>
    <td><input type="checkbox" data-o="${o.id}" ${bSel.has(o.id) ? 'checked' : ''} ${o.dests.some((d) => d.ok) ? '' : 'disabled'}></td>
    <td>${esc(o.date)}</td><td>${esc(o.project)}</td><td>${esc(o.camLetter)}</td><td>${esc(o.card)}</td><td>${o.files}</td><td>${gb(o.bytes)}</td>
    <td><span class="pill ${o.status === 'ok' ? 'ok' : 'bad'}">${esc(o.status)}</span>${o.damaged ? `<div class="y" style="font-size:11.5px">${I('alert')} ${o.damaged} clip(s) danificado(s) no cartão</div>` : ''}</td>
    <td>${o.dests.map((d) => `<div class="${d.ok ? 'g' : 'r'}">${I(d.ok ? 'check' : 'x')} <span class="mono">${esc(d.root)}</span>${d.ok ? '' : ` · faltam ${d.pending ?? '?'}${d.gone ? ' (HD desconectado)' : ''}`}</div>`).join('')}</td>
    <td>${o.status !== 'ok' && o.status !== 'copiando' ? `<button data-redo="${o.id}">${I('redo')} Refazer o que falta</button>` : ''}<button data-rep="${esc(o.date)}|${esc(o.project)}">${I('file')} Relatório</button></td></tr>`).join('') : '<tr><td colspan="10" class="hint">Nenhuma descarga ainda.</td></tr>');
  document.querySelectorAll('[data-redo]').forEach((b) => b.onclick = () => redo([b.dataset.redo]));
  document.querySelectorAll('[data-rep]').forEach((b) => b.onclick = async () => { const [date, ...pr] = b.dataset.rep.split('|'); b.disabled = true; try { const r = await api('relatorio', { date, project: pr.join('|') }); window.open(r.pdf, '_blank'); } catch (e) { toast(e.message); } b.disabled = false; });
  document.querySelectorAll('[data-o]').forEach((c) => c.onchange = () => { c.checked ? bSel.add(c.dataset.o) : bSel.delete(c.dataset.o); });
  drawVols();
}
$('bGo').onclick = async () => {
  if (!bSel.size) return toast('Marque as descargas na tabela.');
  try { const r = await api('backup', { ids: [...bSel], dests: bDests }); toast(`${r.queued} backup(s) na fila. Acompanhe na aba Descarregar.`); bSel.clear(); document.querySelector('[data-tab=desc]').click(); } catch (e) { toast(e.message); }
};

// ---------- Agenda ----------
async function loadAgenda(forcar) {
  const r = await api('agenda', { project: $('aProj').value.trim(), sync: true, forcar: !!forcar });
  $('aSync').innerHTML = r.sync.at ? `${r.sync.error ? `<span class="y">${I('alert')} ${esc(r.sync.error)}</span>` : '<span class="g">' + I('check') + ' Agendas do chat sincronizadas</span>'} às ${new Date(r.sync.at).toLocaleTimeString('pt-BR').slice(0, 5)}${r.sync.projects.length ? ` · disponíveis: ${r.sync.projects.map((p) => `<a href="#" data-agp="${esc(p)}">${esc(p)}</a>`).join(', ')}` : ''}` : '';
  $('aSync').querySelectorAll('[data-agp]').forEach((a) => a.onclick = (e) => { e.preventDefault(); $('aProj').value = a.dataset.agp; loadAgenda(); });
  const fmt = (d) => d.split('-').reverse().join('/');
  $('aTable').innerHTML = '<tr><th>Dia</th><th>Horário</th><th>Participante</th><th>Local</th><th>Pessoas</th><th>Observação</th></tr>' + (r.entries.length ? r.entries.map((e) => `<tr><td>${esc(fmt(e.date))}</td><td>${esc(e.start ? e.start + (e.end ? '–' + e.end : '') : '')}</td><td><b>${esc(e.participant)}</b></td><td>${esc(e.place)}</td><td>${esc(e.people)}</td><td>${esc(e.note)}</td></tr>`).join('') : '<tr><td colspan="6" class="hint">Sem agenda para este projeto.</td></tr>');
}
$('aLoad').onclick = () => loadAgenda(true);
$('aFile').onchange = async () => {
  const f = $('aFile').files[0]; if (!f) return;
  try { const r = await api('agenda/importar', { project: $('aProj').value.trim(), text: await f.text(), substituir: $('aRepl').checked }); toast(`${r.added} linha(s) de agenda importadas`); loadAgenda(); }
  catch (e) { toast(e.message); }
  $('aFile').value = '';
};
$('aClear').onclick = async () => { if (!confirm('Apagar a agenda importada deste projeto?')) return; await api('agenda/limpar', { project: $('aProj').value.trim() }); loadAgenda(); };

// ---------- Avisos quando terminar ----------
async function loadAvisos() {
  try {
    const r = await api('avisos'); const a = r.avisos;
    $('avMac').checked = a.mac; $('avVoz').checked = a.voz; $('avPonte').checked = a.ponte; $('avNtfy').value = a.ntfy || '';
    if (!r.mac) { $('avMac').disabled = $('avVoz').disabled = true; }
    drawAvResumo(a);
  } catch {}
}
function drawAvResumo(a) {
  const on = [a.mac && 'Mac', a.voz && 'voz', a.ponte && 'ponte', a.ntfy && 'celular (ntfy)'].filter(Boolean);
  $('avResumo').textContent = on.length ? '· ' + on.join(', ') : '· desligados';
  $('avNtfyHint').innerHTML = a.ntfy ? `No app <b>ntfy</b> do celular: toque em + e assine <b class="mono">${esc(a.ntfy)}</b> (ou abra <span class="mono">ntfy.sh/${esc(a.ntfy)}</span>). Quem souber o tópico vê os avisos.` : 'Instale o app <b>ntfy</b> no celular (Android ou iPhone), toque em + e assine o mesmo tópico. Use um nome difícil: quem souber o tópico vê os avisos.';
}
async function saveAvisos() { const r = await api('avisos', { mac: $('avMac').checked, voz: $('avVoz').checked, ponte: $('avPonte').checked, ntfy: $('avNtfy').value }); $('avNtfy').value = r.avisos.ntfy; drawAvResumo(r.avisos); }
['avMac', 'avVoz', 'avPonte'].forEach((id) => $(id).onchange = saveAvisos);
$('avNtfy').onchange = saveAvisos;
$('avNtfyGen').onclick = () => { $('avNtfy').value = 'vmslog-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join(''); saveAvisos(); };
$('avTest').onclick = async () => { $('avSt').textContent = 'Enviando…'; try { const r = await api('avisos/testar', {}); $('avSt').textContent = r.channels.length ? 'Enviado: ' + r.channels.join(', ') + '.' : 'Nenhum aviso saiu: ligue uma opção acima (a ponte precisa estar ligada).'; } catch (e) { $('avSt').textContent = e.message; } };
loadAvisos();

// ---------- Registro ----------
// Achar a chave sozinho: abre por um instante o VMSLink (site e ponte), que entrega a chave guardada ali; o app testa cada uma no script.
$('rKeyFind').onclick = async () => {
  if ($('rSheet').value.trim()) await api('config', { sheetUrl: $('rSheet').value.trim() });
  const st = $('rSheetSt'); st.className = 'hint'; st.textContent = 'Procurando a chave no VMSLink…';
  // 1º: a ponte do VMSLink neste computador (sem abrir nada)
  try { const r = await api('achar-chave', { keys: $('rKey').value.trim() ? [$('rKey').value.trim()] : [] }); if (r.url) $('rSheet').value = r.url; $('rKey').value = r.key; st.className = 'g'; st.innerHTML = `${I('check')} Chave encontrada e salva. Planilha conectada: ${r.abas.length} aba(s).`; loadTabs().catch(() => {}); return; } catch {}
  let origins = []; try { origins = (await api('chave-origens')).origins; } catch {}
  const pages = origins.map((o) => o + 'chave.html');
  const w = window.open(pages[0] + '#next=' + encodeURIComponent(pages.slice(1).join(',')), 'vmskey', 'width=420,height=180,left=120,top=120');
  if (!w) { st.className = 'r'; st.textContent = 'O navegador bloqueou a janelinha. Permita pop-ups para localhost:9922 e toque de novo.'; return; }
  const keys = new Set($('rKey').value.trim() ? [$('rKey').value.trim()] : []);
  const onMsg = (e) => { if (e.data && typeof e.data.vmslinkChave === 'string' && e.data.vmslinkChave) keys.add(e.data.vmslinkChave); };
  addEventListener('message', onMsg);
  await new Promise((r) => { const t0 = Date.now(); const iv = setInterval(() => { if (w.closed || Date.now() - t0 > 9000) { clearInterval(iv); r(); } }, 200); });
  removeEventListener('message', onMsg); try { w.close(); } catch {}
  st.textContent = `Testando ${keys.size} chave(s) no script…`;
  try {
    const r = await api('achar-chave', { keys: [...keys] });
    $('rKey').value = r.key; st.className = 'g'; st.innerHTML = `${I('check')} Chave encontrada e salva. Planilha conectada: ${r.abas.length} aba(s).`;
    loadTabs().catch(() => {});
  } catch (e) { st.className = 'r'; st.textContent = e.message; }
};
$('rSheetSave').onclick = async () => {
  const c = await api('config', { sheetUrl: $('rSheet').value.trim(), sheetKey: $('rKey').value.trim() });
  $('rKey').value = c.config.sheetKey || '';
  $('rSheetSt').textContent = 'Testando…'; $('rSheetSt').className = 'hint';
  try { const a = await loadTabs(); $('rSheetSt').textContent = `Conectado: ${a.length} aba(s) (${a.slice(0, 5).join(', ')})`; $('rSheetSt').className = 'g'; }
  catch (e) {
    // chave errada: tenta sozinho a chave que a ponte do VMSLink conhece
    if (/chave/i.test(e.message)) { try { const r = await api('achar-chave', { keys: [] }); $('rKey').value = r.key; $('rSheetSt').innerHTML = `${I('check')} A chave certa veio da ponte do VMSLink e foi salva: ${r.abas.length} aba(s).`; $('rSheetSt').className = 'g'; loadTabs().catch(() => {}); return; } catch {} }
    $('rSheetSt').textContent = e.message + (/chave/i.test(e.message) ? ' Ou toque em “Achar a chave sozinho”.' : ''); $('rSheetSt').className = 'r';
  }
};
async function loadTabs() { const a = (await api('abas', {})).abas; $('projList').innerHTML = a.map((x) => `<option value="${esc(x)}">`).join(''); return a; }
$('rFile').onchange = async () => {
  let n = 0;
  for (const f of $('rFile').files) { try { n += (await api('registro/importar', { csv: await f.text() })).added; } catch (e) { toast(f.name + ': ' + e.message); } }
  info = await api('info'); $('rImp').textContent = `${info.imported} REC(s) importados de CSV`; if (n) toast(`${n} REC(s) importados`);
};
$('rClear').onclick = async () => { await api('registro/limpar', {}); $('rImp').textContent = ''; toast('CSVs esquecidos'); };

init();
