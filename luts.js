// Aba LUTs: ColorBox e SmartView (rede) e conversor da Blackmagic (USB), sempre pela ponte. A ponte manda o estado inteiro em {type:'luts'}.
(() => {
  const $ = (id) => document.getElementById(id), pedidos = new Map(); let est = null, n = 0, send = () => false, toast = () => {}, desenhado = '';
  const el = (tag, props = {}, ...f) => { const e = Object.assign(document.createElement(tag), props); e.append(...f.filter((x) => x != null)); return e; };
  function pedir(op, x = {}) {
    return new Promise((ok) => {
      const rid = 'l' + ++n, t = setTimeout(() => { pedidos.delete(rid); ok({ ok: false, msg: 'a ponte não respondeu. Ela está atualizada?' }); }, 150000);
      pedidos.set(rid, (r) => { clearTimeout(t); ok(r); }); if (!send({ type: 'lut', rid, op, ...x })) { clearTimeout(t); pedidos.delete(rid); ok({ ok: false, msg: 'Conecte a ponte na aba Setup primeiro.' }); }
    });
  }
  async function manda(op, x) {
    let r = await pedir(op, x); if (r.noAr) { const c = est?.caixas.find((y) => y.id === x.id); if (!confirm(`O ${c?.nome || 'ColorBox'} está no ar. Essa troca muda a imagem do ao vivo agora. Continuar?`)) { desenha(true); return r; } r = await pedir(op, { ...x, confirmado: true }); }
    if (!r.ok && !r.cheio) toast(r.msg, true); else if (r.msg && r.ok) toast(r.msg); desenha(true); return r;
  }

  const opcoes = (sel, lista, atual) => { for (const [v, t] of lista) sel.append(el('option', { value: v, textContent: t, selected: String(v) === String(atual) })); return sel; };
  const chave = (txt, on, fn, trava) => { const i = el('input', { type: 'checkbox', checked: on, disabled: trava }); i.onchange = () => fn(i.checked); return el('label', { className: 'sw' }, el('small', { textContent: txt }), i, el('i')); };
  const semCube = (s) => String(s).replace(/\.cube$/i, '');

  function enviar(c, trava) {
    const s = opcoes(el('select', { className: 'sel', disabled: trava || !est.arquivos.length }), est.arquivos.length ? est.arquivos.map((a) => [a, a]) : [['', 'Importe uma LUT abaixo']]); s.setAttribute('aria-label', 'LUT da ponte');
    if (escolha[c.id] && est.arquivos.includes(escolha[c.id])) s.value = escolha[c.id]; s.onchange = () => { escolha[c.id] = s.value; };
    const b = el('button', { className: 'pri', textContent: c.ocupado || 'Mandar', disabled: trava || !est.arquivos.length });
    b.onclick = async () => {
      const nome = s.value, r = await manda('aplicar', { id: c.id, nome }); if (!r.cheio) return;
      const p = prompt(`As ${c.posicoes.length} posições do ColorBox estão cheias. Qual número trocar por "${nome}"?\n\n${c.posicoes.map((x, i) => `${i + 1}. ${semCube(x)}`).join('\n')}`); if (p == null) return;
      const k = Math.trunc(+p); if (!(k >= 1 && k <= c.posicoes.length)) return toast('Número inválido: nada foi trocado.', true); manda('aplicar', { id: c.id, nome, entrada: k, confirmado: true });
    };
    return el('div', { className: 'row' }, s, b);
  }
  const escolha = {};

  function enviarTodos() {
    const l = (est?.caixas || []).filter((c) => c.tipo === 'conversor' && c.vivo && !ehAuto(c) && c.link === 'ok'); if (l.length < 2) return []; const novas = l.filter((c) => c.vivoNova && !c.ocupado);
    const b = el('button', { className: 'pri', textContent: `Enviar cor aos ${l.length} conversores`, disabled: !novas.length }); b.onclick = () => novas.forEach((c) => manda('vivoEnviar', { id: c.id })); return [b];
  }

  // Manual ou automático, por aparelho: vale para a cor do DaVinci e para o Proc Amp. Ponte antiga não manda c.auto.
  const ehAuto = (c) => c.auto ?? c.tipo === 'colorbox', pend = {}; // pend: Proc Amp do ColorBox mexido no manual e ainda não enviado
  function envio(c, trava) {
    if (c.auto == null) return []; const falta = (c.vivo && c.vivoNova) || c.pa?.falta || pend[c.id];
    const troca = async (on) => {
      if (on === c.auto) return; const av = [c.tipo === 'colorbox' ? c.noAr && 'Ele está no ar: cada mexida no DaVinci ou no Proc Amp aparece no ao vivo na hora.' : 'O conversor regrava a LUT inteira toda vez que você para de mexer.', falta && 'O que você mexeu e ainda não enviou vai agora.'].filter(Boolean);
      if (on && av.length && !confirm(`Passar o ${c.nome} para automático?\n\n${av.join('\n\n')}`)) return; const x = pend[c.id], r = await manda('auto', { id: c.id, on, confirmado: true }); if (r.ok && on && x) { delete pend[c.id]; manda('procAmp', { id: c.id, valores: x, confirmado: true }); }
    };
    const bt = (t, on) => { const b = el('button', { textContent: t, disabled: trava, className: c.auto === on ? 'pri' : '' }); b.dataset.foco = c.id + 'auto' + on; b.setAttribute('aria-pressed', c.auto === on); b.onclick = () => troca(on); return b; };
    return [el('div', { className: 'grid g2', role: 'group', ariaLabel: 'Envio da cor' }, bt('Manual', false), bt('Automático', true)),
      el('p', { className: 'hint', textContent: !c.auto ? 'A cor do DaVinci e o Proc Amp só vão quando você toca em Enviar.' : c.tipo === 'colorbox' ? 'A cor do DaVinci e o Proc Amp vão na hora, enquanto você mexe.' : 'A cor do DaVinci e o Proc Amp vão sozinhos quando você para de mexer.' })];
  }

  // Cor do DaVinci: um interruptor por caixa. A ponte precisa estar no Mac do DaVinci.
  function vivo(c, trava) {
    if (!est.davinci) return []; const dv = est.davinci, aut = ehAuto(c), rede = c.tipo === 'colorbox'; // ponte antiga não tem
    const aviso = rede ? `Mandar a cor do DaVinci para o ${c.nome} enquanto você mexe?\n\n${c.noAr ? 'Ele está no ar: cada mexida na cor aparece no ao vivo.\n\n' : ''}` : `Gravar a cor do DaVinci no ${c.nome} toda vez que você parar de mexer?\n\n`;
    const liga = (on) => { if (on && aut && !confirm(aviso + 'Vai a cor do clip que está sob a agulha, e ela troca a LUT que está na imagem agora.')) return desenha(true); manda('vivo', { id: c.id, on, confirmado: true }); };
    const l = [el('div', { className: 'swgrid' }, chave(aut ? 'DaVinci ao vivo' : 'Cor do DaVinci', c.vivo, liga, trava))]; if (!c.vivo) return l; const s = c.vivoErro || dv.aviso;
    if (!aut || (!rede && c.vivoErro)) { const b = el('button', { className: 'pri', textContent: c.ocupado || (c.vivoNova || !dv.temCor ? 'Enviar cor do DaVinci' : 'Enviar de novo'), disabled: trava || !dv.temCor }); b.dataset.foco = c.id + 'cor'; b.onclick = () => manda('vivoEnviar', { id: c.id }); l.push(b); }
    const clip = `Clip: ${dv.clip || 'sem nome'} · `, onde = rede ? 'o ColorBox' : 'o conversor';
    l.push(el('p', { className: 'hint' + (s ? ' warn' : ''), textContent: s || (!dv.temCor ? 'Esperando a cor do DaVinci…' : aut && c.vivoMs ? `${clip}última cor enviada em ${(c.vivoMs / 1000).toFixed(1).replace('.', ',')} s` : !c.vivoNova ? `${clip}${onde} está com esta cor` : aut ? `${clip}enviando…` : `${clip}cor nova, ainda não enviada`) })); return l;
  }
  function corVivo() {
    const dv = est?.davinci, ligadas = (est?.caixas || []).some((c) => c.vivo), l = []; if (!dv) return l; if (dv.aviso && !ligadas) l.push(el('p', { className: 'hint warn', textContent: dv.aviso }));
    if (dv.temCor) {
      const b = el('button', { textContent: 'Guardar a cor do DaVinci' }); b.onclick = () => { const nome = prompt('Nome da LUT:', semCube(dv.clip).replace(/\.\w{2,4}$/, '')); if (!nome) return; if (est.arquivos.includes(nome) && !confirm(`Já existe uma LUT "${nome}" na ponte. Trocar?`)) return; manda('guardarCor', { nome }); };
      l.push(b, el('p', { className: 'hint', textContent: 'O ColorBox perde a cor ao vivo se for desligado da tomada. Guarde a cor e use Mandar para ela ficar na caixa.' }));
    }
    return l;
  }

  // Diz se há LUT na imagem agora e liga ou desliga a que já está na caixa, sem precisar importar nada.
  function ativa(c, trava) {
    const cb = c.tipo === 'colorbox', byp = cb && (c.bypass || c.bypassBotao), on = cb ? c.ligada && !byp : c.sdi || c.hdmi;
    const nome = !cb ? c.lut || 'LUT sem nome' : c.aoVivo || c.dinamica ? 'Cor ao vivo' : c.entrada ? semCube(c.posicoes[c.entrada - 1] || '') : '';
    const extra = !cb ? (c.sdi !== c.hdmi ? ` · só no ${c.sdi ? 'SDI' : 'HDMI'}` : '') : byp && c.ligada ? ' · parada pelo bypass' : '';
    const b = el('button', { className: on ? '' : 'pri', textContent: on ? 'Desativar' : 'Ativar', disabled: trava || (!on && !nome) }); b.onclick = () => manda('ativar', { id: c.id, on: !on });
    return el('div', { className: 'lutOn' + (on ? ' on' : '') }, el('div', {}, el('b', { textContent: on ? 'LUT ativada' : 'LUT desativada' }), el('small', { textContent: nome ? nome + extra : c.posicoes.some(Boolean) ? 'Escolha uma LUT na lista abaixo' : 'Nenhuma LUT guardada na caixa' })), b);
  }

  // Monitor SmartView: guarda duas LUTs, e pela rede só dá para escolher qual vale.
  function monitor(c) {
    const trava = !!c.ocupado, bt = (txt, fn, on) => { const b = el('button', { textContent: txt, disabled: trava, className: on ? 'pri' : '' }); if (on !== undefined) b.setAttribute('aria-pressed', on); b.onclick = fn; return b; };
    return [el('div', { className: 'grid g3' }, ...['Sem LUT', 'LUT 1', 'LUT 2'].map((t, i) => bt(t, () => manda('escolher', { id: c.id, entrada: i }), c.entrada === i))),
      el('div', { className: 'grid g2' }, bt('Identificar', () => manda('identificar', { id: c.id })), bt('Renomear', () => renomeia(c)))];
  }
  const renomeia = (c) => { const nome = prompt(`Nome deste ${c.tipo === 'smartview' ? 'monitor' : 'conversor'} (até 32 letras):`, c.nome); if (nome?.trim()) manda('renomear', { id: c.id, nome }); };

  // Proc Amp do ColorBox (bloco 2 da caixa). Mostra o que está nela e só manda quando a pessoa mexe.
  const PA = [['gain', 'Ganho (contraste)', 0, 1.5, 0.01, 1, 2, ''], ['black', 'Preto', -20, 20, 0.1, 0, 1, ' IRE'], ['hue', 'Matiz', -179, 180, 1, 0, 0, '°'], ['sat', 'Saturação', 0, 1.5, 0.01, 1, 2, '']], LIVRE = 120000, livre = {}, fila = {};
  const num = (v, casas, un) => v.toFixed(casas).replace('.', ',') + un, solto = (c) => !c.noAr || livre[c.id]?.ate > Date.now();
  function libera(id, on) { clearTimeout(livre[id]?.relogio); if (on) livre[id] = { ate: Date.now() + LIVRE, relogio: setTimeout(() => libera(id, false), LIVRE) }; else delete livre[id]; if (!on) desenha(true); }
  // Um envio por vez: se a pessoa mexe mais rápido que a rede, só o último valor de cada controle vai.
  async function ajusta(c, x) {
    const f = (fila[c.id] ??= { falta: null, indo: false }); f.falta = { ...f.falta, ...x }; if (c.noAr && livre[c.id]) libera(c.id, true); if (f.indo) return; f.indo = true;
    while (f.falta) { const valores = f.falta; f.falta = null; const r = await pedir('procAmp', { id: c.id, valores, confirmado: solto(c) }); if (!r.ok) { f.falta = null; toast(r.noAr ? 'A trava No ar está ligada. Toque em Liberar ajustes.' : r.msg, true); } else await new Promise((ok) => setTimeout(ok, 60)); }
    f.indo = false; desenha(true);
  }
  function procAmp(c, trava) {
    const cx = c.procAmp; if (!cx) return []; if (!cx.ligado || ehAuto(c)) delete pend[c.id]; // ponte antiga não tem
    const p = { ...cx, ...pend[c.id] }, aut = ehAuto(c); // no manual, mexer não muda a imagem: a trava No ar só pergunta no Enviar
    const d = el('div', { className: 'lutPa' }), pode = p.ligado && (!aut || solto(c)) && !trava, liga = () => { if (!p.ligado && p.outro && !confirm(`O bloco 2 do ${c.nome} está em uso com outra matriz. Ligar o Proc Amp tira essa matriz da imagem. Continuar?`)) return; manda('procAmpLigar', { id: c.id, on: !p.ligado }); };
    const b = el('button', { className: p.ligado ? '' : 'pri', textContent: p.ligado ? 'Desligar' : 'Ligar', disabled: trava }); b.onclick = liga;
    d.append(el('div', { className: 'lutOn' + (p.ligado ? ' on' : '') }, el('div', {}, el('b', { textContent: p.ligado ? 'Proc Amp ligado' : 'Proc Amp desligado' }), el('small', { textContent: p.ligado ? (c.bypass || c.bypassBotao ? 'parado pelo bypass' : pend[c.id] ? 'Ajuste ainda não enviado' : 'antes da LUT') : p.outro ? 'O bloco 2 da caixa tem outra matriz' : 'Contraste, preto, matiz e saturação' })), b)); if (!p.ligado) return [d];
    if (aut && !solto(c)) { const l = el('button', { textContent: 'Liberar ajustes' }); l.onclick = () => { if (!confirm(`O ${c.nome} está no ar. Com os ajustes liberados, cada mexida aparece no ao vivo na hora. Eles travam de novo depois de 2 minutos parados. Liberar?`)) return; libera(c.id, true); desenha(true); }; d.append(l); }
    if (aut) { d.append(...controles(c.id, p, pode, (x) => ajusta(c, x), true)); return [d]; }
    d.append(...controles(c.id, p, pode, (x) => { const t = { ...pend[c.id], ...x }; for (const k in t) if (t[k] === cx[k]) delete t[k]; if (Object.keys(t).length) pend[c.id] = t; else delete pend[c.id]; desenha(true); }, false));
    if (pend[c.id]) { const e = el('button', { className: 'pri', textContent: c.ocupado || 'Enviar ajuste', disabled: trava }); e.dataset.foco = c.id + 'envia'; e.onclick = async () => { const x = pend[c.id], r = await manda('procAmp', { id: c.id, valores: x }); if (r.ok && pend[c.id] === x) { delete pend[c.id]; desenha(true); } }; d.append(e); } return [d];
  }
  // Os quatro controles, iguais nas duas caixas. aoVivo: manda enquanto arrasta. Sem ele, manda só quando a pessoa solta.
  function controles(id, p, pode, manda4, aoVivo) {
    const l = []; for (const [k, nome, min, max, passo, , casas, un] of PA) {
      const v = el('b', { textContent: num(p[k], casas, un) }), r = el('input', { type: 'range', min, max, step: passo, disabled: !pode }); r.value = p[k]; r.dataset.foco = id + k; r.setAttribute('aria-label', nome); r.setAttribute('aria-valuetext', v.textContent);
      const muda = () => { v.textContent = num(+r.value, casas, un); r.setAttribute('aria-valuetext', v.textContent); const vai = () => manda4({ [k]: +r.value }); if (mexendo && !aoVivo) mexendo.fim = vai; else vai(); };
      r.onpointerdown = () => { mexendo = {}; }; r.oninput = muda;
      const bt = (s) => { const x = el('button', { className: 'stp', textContent: s > 0 ? '+' : '−', disabled: !pode }); x.dataset.foco = id + k + s; x.setAttribute('aria-label', `${nome}: ${s > 0 ? 'mais' : 'menos'}`); x.onclick = () => { r.value = +r.value + s * passo; muda(); }; return x; };
      l.push(el('div', { className: 'knob' }, el('div', { className: 'kh' }, el('span', { textContent: nome }), v), el('div', { className: 'kr' }, bt(-1), r, bt(1))));
    }
    const z = el('button', { textContent: 'Voltar ao neutro', disabled: !pode || PA.every((x) => p[x[0]] === x[5]) }); z.onclick = () => { if (confirm(`Voltar os quatro ajustes ao neutro? Os valores de agora se perdem:\n\n${PA.map(([k, nome, , , , , casas, un]) => `${nome}: ${num(p[k], casas, un)}`).join('\n')}`)) manda4(Object.fromEntries(PA.map((x) => [x[0], x[5]]))); }; l.push(z); return l;
  }
  // No conversor o ajuste entra na LUT: a ponte refaz a partir da original e grava no botão Enviar, ou quando a pessoa para de mexer, no automático.
  function procAmpLut(c, trava) {
    const p = c.pa; if (!p || c.vivo) return []; const d = el('div', { className: 'lutPa' }), v = p.valores, neutro = PA.every((x) => v[x[0]] === x[5]), dica = (t, w) => d.append(el('p', { className: 'hint' + (w ? ' warn' : ''), textContent: t }));
    d.append(el('div', { className: 'lutOn' + (p.tem && !neutro ? ' on' : '') }, el('div', {}, el('b', { textContent: 'Proc Amp' }), el('small', { textContent: !p.tem ? 'Falta a LUT original' : p.falta ? (c.auto ? 'Grava quando você parar de mexer' : 'Ajuste ainda não enviado') : neutro ? `Original: ${p.base}` : `Sobre a original: ${p.base}` })))); if (p.erro) dica(p.erro, true);
    if (!p.tem) {
      dica('A LUT deste conversor não veio desta ponte, e ele não deixa o app copiar a que está nele. Mande a LUT original pelo botão Mandar e os ajustes aparecem aqui.');
      const b = el('button', { textContent: 'Ajustar sem LUT', disabled: trava }); b.onclick = () => { if (confirm(`Isso apaga a LUT que está no ${c.nome} e deixa a imagem sem LUT, só com o Proc Amp. O app não consegue trazer a LUT de volta. Continuar?`)) manda('procAmpZero', { id: c.id }); }; d.append(b); return [d];
    }
    const vai = async (x) => { Object.assign(v, x); p.falta = true; const r = await pedir('procAmpLut', { id: c.id, valores: x }); if (!r.ok) toast(r.msg, true); desenha(true); };
    d.append(...controles(c.id, v, !trava, vai, false)); if (p.erro || (p.falta && !c.auto)) { const b = el('button', { className: 'pri', textContent: c.ocupado || 'Enviar ajuste', disabled: trava }); b.dataset.foco = c.id + 'envia'; b.onclick = () => manda('procAmpEnviar', { id: c.id }); d.append(b); } if (!c.sdi && !c.hdmi) dica('A LUT está desativada neste conversor, então o ajuste não aparece na imagem.'); return [d];
  }
  // a tela não é refeita com o dedo no controle
  let mexendo = null; const soltou = () => { const m = mexendo; if (m) { mexendo = null; m.fim?.(); desenha(true); } }; addEventListener('pointerup', soltou); addEventListener('pointercancel', soltou);

  function caixa(c) {
    const ok = c.link === 'ok', trava = !!c.ocupado, d = el('div', { className: 'lutCx' }), rede = c.tipo === 'colorbox';
    const sub = !ok ? (c.link === 'erro' ? c.erro : 'conectando…') : c.semLut ? (c.tipo === 'smartview' ? `${c.modelo} · ${c.host} · não tem LUT` : 'Este modelo não recebe LUT pelo app') : c.tipo === 'smartview' ? `${c.modelo} · ${c.host}` : rede ? `AJA ColorBox · ${c.host}` : `BiDirectional 12G · ${c.serie ? 'série ' + c.serie : 'USB da ponte'}`;
    const cab = el('div', { className: 'cab' }, el('span', { className: 'dot' + (ok ? ' on' : '') }), el('div', {}, el('b', { textContent: c.nome || 'Caixa de LUT' }), el('small', { textContent: sub })));
    if (rede || c.tipo === 'smartview') { const x = el('button', { textContent: 'Remover' }); x.onclick = () => manda('remover', { id: c.id }); cab.append(x); } else if (ok && !c.semLut) { const x = el('button', { textContent: 'Renomear', disabled: trava }); x.onclick = () => renomeia(c); cab.append(x); } d.append(cab); if (!ok || c.semLut) return d; if (c.tipo === 'smartview') { d.append(...monitor(c)); return d; }
    if (rede) {
      if (c.modo !== 'LUT') { const b = el('button', { textContent: 'Passar para o modo LUT', disabled: trava }); b.onclick = () => { if (confirm(`O ColorBox está no modo ${c.modo}. Mudar de modo troca a imagem que está saindo dele agora. Mudar?`)) manda('modoLut', { id: c.id, confirmado: true }); }; d.append(el('p', { className: 'hint warn', textContent: `A caixa está no modo ${c.modo}. As LUTs só entram no modo LUT.` }), b); }
      else {
        const l = c.posicoes.map((x, i) => [i + 1, `${i + 1}. ${semCube(x)}`]).filter((x, i) => c.posicoes[i]), s = opcoes(el('select', { className: 'sel', disabled: trava }), [[0, 'Sem LUT'], ...l], c.ligada ? c.entrada : 0); s.onchange = () => manda('escolher', { id: c.id, entrada: +s.value });
        if (c.dinamica) s.prepend(el('option', { value: -1, textContent: 'Cor do DaVinci', selected: true, disabled: true }));
        d.append(ativa(c, trava), el('label', { className: 'lin' }, 'LUT em uso', s), enviar(c, trava), ...envio(c, trava), ...vivo(c, trava), ...procAmp(c, trava));
      }
      const ps = c.presets.map((x, i) => [i + 1, `${i + 1}. ${x}`]).filter((x, i) => c.presets[i]); if (ps.length) { const s = opcoes(el('select', { className: 'sel', disabled: trava }), [[0, 'Chamar preset…'], ...ps], 0); s.setAttribute('aria-label', 'Preset do ColorBox'); s.onchange = () => { if (+s.value) manda('preset', { id: c.id, entrada: +s.value }); }; d.append(el('div', { className: 'row' }, s)); }
      d.append(el('div', { className: 'swgrid' }, chave('Bypass (sem nada)', c.bypass, (on) => manda('bypass', { id: c.id, on }), trava), chave('Trava No ar', c.noAr, (on) => manda('noAr', { id: c.id, on }), trava))); if (c.noAr) d.append(el('p', { className: 'hint', textContent: 'Trava No ar ligada: o app pede confirmação antes de mudar a imagem desta caixa.' })); if (c.bypassBotao) d.append(el('p', { className: 'hint warn', textContent: 'O bypass está ligado no botão da própria caixa.' }));
    } else {
      d.append(ativa(c, trava), enviar(c, trava), ...envio(c, trava), ...vivo(c, trava), ...procAmpLut(c, trava), el('div', { className: 'swgrid' }, chave('LUT na saída SDI', c.sdi, (on) => manda('saida', { id: c.id, saida: 'sdi', on }), trava), chave('LUT na saída HDMI', c.hdmi, (on) => manda('saida', { id: c.id, saida: 'hdmi', on }), trava)));
      d.append(el('p', { className: 'hint', textContent: 'O conversor guarda uma LUT só: mandar outra troca a que está nele.' }));
    }
    return d;
  }

  function desenha(forca) {
    if (!$('lutCaixas') || mexendo || Object.values(fila).some((f) => f.indo)) return; const s = JSON.stringify(est); if (!forca && s === desenhado) return;
    if (!forca && $('t-luts').contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return void document.activeElement.addEventListener('blur', () => desenha(), { once: true }); // lista aberta não some da mão
    const foco = document.activeElement?.dataset?.foco; desenhado = s; const av = $('lutPonte'); $('lutImp').disabled = $('lutAdd').disabled = !est;
    av.hidden = !!est?.caixas.length; av.textContent = !est ? 'Para usar as caixas de LUT, ligue a ponte no notebook e conecte na aba Setup.' : est.usb ? 'Nenhuma caixa ainda. Ligue o conversor no USB do computador da ponte ou adicione o ColorBox ou o SmartView abaixo.' : 'Nenhuma caixa ainda. Adicione o ColorBox ou o SmartView abaixo. O conversor da Blackmagic só funciona com a ponte num computador e com a biblioteca USB instalada: feche a ponte e abra de novo com internet.';
    const conv = (est?.caixas || []).filter((c) => c.tipo === 'conversor' && !c.semLut && c.link === 'ok'), iguais = conv.length > 1 && new Set(conv.map((c) => c.nome)).size < conv.length;
    $('lutCaixas').replaceChildren(...(iguais ? [el('p', { className: 'hint', textContent: 'Há conversores com o mesmo nome. Para saber qual é qual, toque em Ativar ou Desativar, veja em qual saída a imagem muda e toque em Renomear.' })] : []), ...(est?.caixas || []).map(caixa), ...enviarTodos(), ...corVivo()); if (foco) [...$('lutCaixas').querySelectorAll('[data-foco]')].find((x) => x.dataset.foco === foco)?.focus({ preventScroll: true });
    $('lutLista').replaceChildren(...(est?.arquivos || []).map((a) => { const x = el('button', { textContent: 'Apagar' }); x.onclick = () => { if (confirm(`Apagar "${a}" da ponte? As caixas continuam com a LUT que já têm.`)) manda('apagar', { nome: a }); }; return el('div', { className: 'lutLin' }, el('b', { textContent: a }), x); }));
  }

  window.VMSLuts = {
    liga(o) {
      send = o.send; toast = o.toast;
      $('lutAdd').onclick = async () => { const r = await manda('adicionar', { host: $('lutIp').value, usuario: $('lutUser').value.trim(), senha: $('lutPass').value }); if (r.ok) $('lutIp').value = $('lutUser').value = $('lutPass').value = ''; };
      $('lutImp').onclick = () => $('lutArq').click();
      $('lutArq').onchange = async () => { const l = [...$('lutArq').files]; $('lutArq').value = ''; for (const f of l) { const nome = semCube(f.name); if (est?.arquivos.includes(nome) && !confirm(`Já existe uma LUT "${nome}" na ponte. Trocar?`)) continue; await manda('guardar', { nome, texto: await f.text() }); } };
      desenha(true);
    },
    temCaixa: (host) => !!est?.caixas.some((c) => c.host === host),
    // vindo da lista de achados: com senha, deixa o IP pronto e pede só o acesso
    async adicionar(host) { const r = await pedir('adicionar', { host }); if (r.ok) toast(r.msg); else { $('lutIp').value = host; toast(r.msg, true); if (/senha/.test(r.msg)) { document.querySelector('#tabs [data-t="luts"]').click(); $('lutUser').focus(); } } },
    receber(d) { if (d.type === 'lutOk') { const p = pedidos.get(d.rid); pedidos.delete(d.rid); p?.(d); } else if (d.type === 'luts') { est = d; desenha(); } },
    caiu() { est = null; mexendo = null; for (const k in pend) delete pend[k]; for (const k in livre) { clearTimeout(livre[k].relogio); delete livre[k]; } for (const [, p] of pedidos) p({ ok: false, msg: 'ponte desconectada' }); pedidos.clear(); desenha(); },
  };
})();
