// CineLink — interface e conexão Bluetooth
(() => {
  const P = window.BMProto;
  const $ = (id) => document.getElementById(id);
  const fmt = (v, d = 2) => v.toFixed(d).replace('.', ',');

  const T = window.CamTransports;
  const state = {
    cams: [], target: 'all', recording: false,
    focus: 0.5, shutterMode: 'angle', tools: 0,
    cc: { lift: [0, 0, 0, 0], gamma: [0, 0, 0, 0], gain: [1, 1, 1, 1], offset: [0, 0, 0, 0] },
    rack: JSON.parse(localStorage.getItem('rack') || '[null,null,null,null]'),
  };

  // ---------- Log ----------
  function log(dir, txt) {
    const el = $('log');
    el.textContent = `${new Date().toLocaleTimeString()} ${dir} ${txt}\n` + el.textContent.slice(0, 8000);
  }

  // ---------- Envio para a(s) câmera(s) selecionada(s) ----------
  function targets() { return state.target === 'all' ? state.cams : state.cams.filter((c) => c === state.target); }
  function act(action, ...args) { for (const c of targets()) c.do(action, ...args); }
  const throttles = {};
  function actThrottled(key, action, getArgs) {
    const t = throttles[key] || (throttles[key] = { last: 0, timer: null });
    const go = () => { t.last = Date.now(); t.timer = null; act(action, ...getArgs()); };
    clearTimeout(t.timer);
    if (Date.now() - t.last > 70) go(); else t.timer = setTimeout(go, 70);
  }

  // ---------- Câmeras ----------
  async function addCam(cam) {
    cam.onUpdate = (k, v) => { cam.state = cam.state || {}; cam.state[k] = v; if (cam === viewCam()) applyUpdate(k, v); drawCams(); };
    cam.onClose = () => { state.cams = state.cams.filter((c) => c !== cam); if (state.target === cam) state.target = 'all'; drawCams(); log('!', cam.name + ' desconectada'); };
    try {
      $('camName').textContent = 'conectando…';
      await cam.open();
      state.cams.push(cam); drawCams(); log('✓', cam.name + ' conectada por ' + cam.kind);
      $('addDlg').close();
    } catch (e) {
      log('!', e.message);
      if (e.name !== 'NotFoundError') alert('Não foi possível conectar: ' + e.message);
      drawCams();
    }
  }
  function viewCam() { return state.target === 'all' ? state.cams[0] : state.target; }
  function drawCams() {
    const bar = $('camBar'); bar.innerHTML = '';
    $('dot').classList.toggle('on', state.cams.length > 0);
    $('camName').textContent = state.cams.length ? (state.target === 'all' ? `${state.cams.length} câmera(s)` : state.target.name) : 'nenhuma câmera';
    if (!state.cams.length) return;
    const mk = (label, sel, onclick, cam) => {
      const b = document.createElement('button'); b.className = 'chip' + (sel ? ' sel' : '') + (cam?.state?.recording ? ' rec' : '');
      b.innerHTML = label; b.onclick = onclick; bar.appendChild(b); return b;
    };
    if (state.cams.length > 1) mk('Todas', state.target === 'all', () => selectCam('all'));
    state.cams.forEach((c) => {
      const b = mk(`${c.state?.recording ? '🔴 ' : ''}${c.name} <small style="opacity:.6">${c.kind}</small><span class="x">✕</span>`, state.target === c || state.cams.length === 1, (e) => {
        if (e.target.classList.contains('x')) { if (confirm('Desconectar ' + c.name + '?')) c.close(); } else selectCam(c);
      }, c);
    });
    const anyRec = state.cams.some((c) => c.state?.recording);
    setRec(state.target === 'all' ? anyRec : !!viewCam()?.state?.recording);
  }
  function selectCam(t) {
    state.target = t; drawCams();
    const c = viewCam(); if (c?.state) for (const [k, v] of Object.entries(c.state)) applyUpdate(k, v);
  }

  // ---------- Atualizações vindas da câmera ----------
  function applyUpdate(k, v) {
    switch (k) {
      case 'focus': if (v != null) setFocus(v, false); break;
      case 'iris': if (v != null) { $('iris').value = v; $('vIris').textContent = Math.round(v * 100) + '%'; } break;
      case 'fstop': $('sIris').textContent = 'f/' + fmt(v, 1); break;
      case 'zoom': if (v != null) { $('zoom').value = v; $('vZoom').textContent = Math.round(v * 100) + '%'; } break;
      case 'wb': $('wbK').value = v; $('vWbK').textContent = v + 'K'; $('sWb').textContent = v + 'K'; break;
      case 'tint': $('wbT').value = v; $('vWbT').textContent = v; break;
      case 'shutter': $('sShut').textContent = v; break;
      case 'iso': $('sIso').textContent = v; markSel('isoGrid', String(v)); break;
      case 'recording': drawCams(); break;
      case 'timecode': $('tc').textContent = v; break;
      case 'lift': case 'gamma': case 'gain': case 'offset': state.cc[k] = v; refreshCC(k); break;
    }
  }

  // ---------- Abas ----------
  $('tabs').addEventListener('click', (e) => {
    const t = e.target.dataset.t; if (!t) return;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('sel', b.dataset.t === t));
    document.querySelectorAll('main section').forEach((s) => s.classList.toggle('act', s.id === 't-' + t));
  });
  function markSel(gridId, val) { document.querySelectorAll('#' + gridId + ' button').forEach((b) => b.classList.toggle('sel', b.dataset.v === val)); }

  // ---------- Gravação ----------
  function setRec(on) { state.recording = on; $('rec').classList.toggle('on', on); $('rec').textContent = on ? '■ PARAR' : '● REC'; }
  $('rec').onclick = () => { const on = !state.recording; act('record', on); setRec(on); };

  // ---------- Lente ----------
  function setFocus(v, sendIt = true) {
    state.focus = v; $('focus').value = v; $('vFocus').textContent = Math.round(v * 100) + '%';
    if (sendIt) actThrottled('focus', 'focus', () => [v]);
  }
  $('focus').oninput = (e) => setFocus(+e.target.value);
  $('afBtn').onclick = $('qAF').onclick = () => act('autoFocus');
  $('iris').oninput = (e) => { const v = +e.target.value; $('vIris').textContent = Math.round(v * 100) + '%'; actThrottled('iris', 'iris', () => [v]); };
  $('zoom').oninput = (e) => { const v = +e.target.value; $('vZoom').textContent = Math.round(v * 100) + '%'; actThrottled('zoom', 'zoom', () => [v]); };
  $('aiBtn').onclick = $('qAI').onclick = () => act('autoIris');
  $('ois').onchange = (e) => act('ois', e.target.checked);
  $('rackDur').oninput = (e) => $('vRackDur').textContent = fmt(+e.target.value, 1) + ' s';

  // Rack focus
  let rackAnim = null;
  function drawRack() {
    const box = $('rackPts'); box.innerHTML = '';
    'ABCD'.split('').forEach((n, i) => {
      const b = document.createElement('button');
      const v = state.rack[i];
      b.innerHTML = `<b>${n}</b><br><small>${v == null ? 'vazio' : Math.round(v * 100) + '%'}</small>`;
      let hold;
      const save = () => { state.rack[i] = state.focus; localStorage.setItem('rack', JSON.stringify(state.rack)); drawRack(); navigator.vibrate?.(30); };
      b.onpointerdown = () => { hold = setTimeout(() => { hold = null; save(); }, 600); };
      b.onpointerup = () => { if (hold) { clearTimeout(hold); if (v != null) rackTo(v); else save(); } };
      b.onpointerleave = () => clearTimeout(hold);
      box.appendChild(b);
    });
  }
  function rackTo(target) {
    cancelAnimationFrame(rackAnim);
    const dur = +$('rackDur').value * 1000, from = state.focus, t0 = performance.now();
    const ease = $('rackEase').value === 'ease' ? (x) => (x < .5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2) : (x) => x;
    if (dur <= 0) { setFocus(target); return; }
    const step = (now) => {
      const x = Math.min(1, (now - t0) / dur);
      setFocus(from + (target - from) * ease(x));
      if (x < 1) rackAnim = requestAnimationFrame(step); else act('focus', target);
    };
    rackAnim = requestAnimationFrame(step);
  }
  drawRack();

  // ---------- Exposição ----------
  const ISOS = [100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000, 12800, 25600];
  ISOS.forEach((iso) => {
    const b = document.createElement('button'); b.textContent = iso; b.dataset.v = String(iso);
    b.onclick = () => { act('iso', iso); $('sIso').textContent = iso; markSel('isoGrid', String(iso)); };
    $('isoGrid').appendChild(b);
  });
  const ANGLES = [11.2, 15, 22.5, 45, 72, 90, 120, 144, 172.8, 180, 270, 360];
  const SPEEDS = [24, 25, 30, 48, 50, 60, 100, 120, 125, 250, 500, 1000, 2000];
  function drawShutter() {
    const g = $('shutGrid'); g.innerHTML = '';
    const angle = state.shutterMode === 'angle';
    (angle ? ANGLES : SPEEDS).forEach((v) => {
      const b = document.createElement('button'); b.textContent = angle ? v + '°' : '1/' + v; b.dataset.v = String(v);
      b.onclick = () => {
        act(angle ? 'shutterAngle' : 'shutterSpeed', v);
        $('sShut').textContent = b.textContent; markSel('shutGrid', String(v));
      };
      g.appendChild(b);
    });
    $('modeAng').classList.toggle('sel', angle); $('modeSpd').classList.toggle('sel', !angle);
  }
  $('modeAng').onclick = () => { state.shutterMode = 'angle'; drawShutter(); };
  $('modeSpd').onclick = () => { state.shutterMode = 'speed'; drawShutter(); };
  drawShutter();

  function sendWB() {
    const k = +$('wbK').value, t = +$('wbT').value;
    $('vWbK').textContent = k + 'K'; $('vWbT').textContent = t; $('sWb').textContent = k + 'K';
    actThrottled('wb', 'wb', () => [k, t]);
  }
  $('wbK').oninput = $('wbT').oninput = sendWB;
  [['☀️ Sol', 5600], ['☁️ Nublado', 6500], ['💡 Tungstênio', 3200], ['🔆 Fluorescente', 4000], ['🌇 Fim de tarde', 4500]].forEach(([n, k]) => {
    const b = document.createElement('button'); b.textContent = n;
    b.onclick = () => { $('wbK').value = k; $('wbT').value = 0; sendWB(); };
    $('wbPresets').appendChild(b);
  });
  $('awbBtn').onclick = $('qAWB').onclick = () => act('autoWB');

  // ---------- Cor ----------
  document.querySelectorAll('[data-cc]').forEach((box) => {
    const name = box.dataset.cc, min = +box.dataset.min, max = +box.dataset.max;
    ['R', 'G', 'B', 'Y'].forEach((ch, i) => {
      const lab = document.createElement('span'); lab.textContent = ch; lab.className = ch.toLowerCase();
      const r = document.createElement('input'); r.type = 'range'; r.min = min; r.max = max; r.step = 0.01; r.value = state.cc[name][i];
      r.style.accentColor = { R: '#ff6b6b', G: '#5fd38d', B: '#6ba6ff', Y: '#ddd' }[ch];
      const val = document.createElement('span'); val.className = 'val'; val.textContent = fmt(+r.value);
      r.oninput = () => { state.cc[name][i] = +r.value; val.textContent = fmt(+r.value); actThrottled(name, name, () => state.cc[name]); };
      r.ondblclick = () => { r.value = box.dataset.def; r.oninput(); };
      box.append(lab, r, val);
    });
  });
  function refreshCC(name) {
    const inputs = document.querySelectorAll(`[data-cc="${name}"] input`);
    const vals = document.querySelectorAll(`[data-cc="${name}"] .val`);
    state.cc[name].forEach((v, i) => { if (inputs[i]) { inputs[i].value = v; vals[i].textContent = fmt(v); } });
  }
  const sendContrast = () => { $('vCtr').textContent = fmt(+$('ctr').value); $('vPiv').textContent = fmt(+$('piv').value); actThrottled('ctr', 'contrast', () => [+$('piv').value, +$('ctr').value]); };
  $('ctr').oninput = $('piv').oninput = sendContrast;
  const sendHS = () => { $('vSat').textContent = fmt(+$('sat').value); $('vHue').textContent = fmt(+$('hue').value); actThrottled('hs', 'hueSat', () => [+$('hue').value, +$('sat').value]); };
  $('sat').oninput = $('hue').oninput = sendHS;
  $('lmix').oninput = (e) => { $('vLmix').textContent = fmt(+e.target.value); actThrottled('lmix', 'lumaMix', () => [+e.target.value]); };
  $('ccReset').onclick = () => {
    act('resetColor');
    state.cc = { lift: [0, 0, 0, 0], gamma: [0, 0, 0, 0], gain: [1, 1, 1, 1], offset: [0, 0, 0, 0] };
    Object.keys(state.cc).forEach(refreshCC);
    $('ctr').value = 1; $('piv').value = .5; $('sat').value = 1; $('hue').value = 0; $('lmix').value = 1;
    ['vCtr', 'vSat', 'vLmix'].forEach((i) => $(i).textContent = '1,00'); $('vPiv').textContent = '0,50'; $('vHue').textContent = '0,00';
  };

  // ---------- Monitor ----------
  function sendTools() {
    state.tools = ($('tZebra').checked ? 1 : 0) | ($('tPeak').checked ? 2 : 0) | ($('tFalse').checked ? 4 : 0);
    $('peakBtn').classList.toggle('sel', $('tPeak').checked);
    act('tools', state.tools);
  }
  $('tZebra').onchange = $('tPeak').onchange = $('tFalse').onchange = sendTools;
  $('peakBtn').onclick = () => { $('tPeak').checked = !$('tPeak').checked; sendTools(); };
  $('zebraLvl').oninput = (e) => { $('vZebra').textContent = Math.round(e.target.value * 100) + '%'; actThrottled('zebra', 'zebraLevel', () => [+e.target.value]); };
  $('peakLvl').oninput = (e) => { $('vPeak').textContent = Math.round(e.target.value * 100) + '%'; actThrottled('peak', 'peakingLevel', () => [+e.target.value]); };
  $('barsBtn').onclick = $('qBars').onclick = () => act('colorBars', 5);

  // ---------- Gravação (configurações) ----------
  document.querySelectorAll('[data-dr]').forEach((b) => b.onclick = () => {
    act('dynamicRange', +b.dataset.dr);
    document.querySelectorAll('[data-dr]').forEach((x) => x.classList.toggle('sel', x === b));
  });
  document.querySelectorAll('[data-codec]').forEach((b) => b.onclick = () => {
    const [c, v] = b.dataset.codec.split(',').map(Number); act('codec', c, v);
    document.querySelectorAll('[data-codec]').forEach((x) => x.classList.toggle('sel', x === b));
  });
  const sendAudio = () => { $('vAL').textContent = Math.round($('aL').value * 100) + '%'; $('vAR').textContent = Math.round($('aR').value * 100) + '%'; actThrottled('aud', 'audio', () => [+$('aL').value, +$('aR').value]); };
  $('aL').oninput = $('aR').oninput = sendAudio;

  // ---------- Início ----------
  let demoN = 0;
  $('connect').onclick = () => { $('mixWarn').hidden = location.protocol !== 'https:'; $('addBt').disabled = !navigator.bluetooth; $('addDlg').showModal(); };
  $('dlgClose').onclick = () => $('addDlg').close();
  $('addBt').onclick = () => addCam(new T.BleCam(log));
  $('addNet').onclick = () => { const h = $('hostIn').value.trim(); if (h) { localStorage.setItem('lastHost', h); addCam(new T.RestCam(h, log)); } };
  $('hostIn').value = localStorage.getItem('lastHost') || '';
  $('addDemo').onclick = () => addCam(new T.DemoCam(log, ++demoN));
  if (!navigator.bluetooth) $('nobt').hidden = false;
  if (location.hash === '#demo') addCam(new T.DemoCam(log, ++demoN));
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
