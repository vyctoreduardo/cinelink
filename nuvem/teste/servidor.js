// Servidor de passagem: segurança e repasse. Uso: node nuvem/teste/servidor.js (precisa de "npm install" na pasta nuvem)
const assert = require('assert'), { sobe, liga, espera, COD } = require('./comum');
(async () => {
  const s = await sobe(9941);
  try {
    const a = await liga(s.host, COD); assert(a.aberta); console.log('✓ o primeiro código vira o dono do servidor');
    const x = await liga(s.host, 'ZZZZZZZZZZZZZZZZZZZZ'); await espera(300); assert.equal(x.fechou, 4401); assert.equal(x.msgs.length, 0);
    const y = await liga(s.host, null); await espera(300); assert.equal(y.fechou, 4401); console.log('✓ código errado ou sem código é recusado, sem ver nada');
    const b = await liga(s.host, COD), nb = await liga(s.host, COD); await espera(200);
    assert(a.msgs.some((m) => m.type === 'reenvia'));
    const cam = (id, name) => ({ type: 'share', cams: [{ id, name, kind: 'Bluetooth' }] });
    a.manda(cam('a:1', 'A:CAM')); b.manda(cam('b:1', 'B:CAM')); await espera(300);
    assert.deepEqual(nb.cams().map((c) => c.id).sort(), ['a:1', 'b:1']); console.log('✓ o notebook vê as câmeras dos dois celulares');
    a.manda({ type: 'upds', l: [['a:1', 'iso', 800], ['b:1', 'iso', 1]] }); await espera(200);
    assert.deepEqual(nb.msgs.filter((m) => m.type === 'upds').at(-1).l, [['a:1', 'iso', 800]]); console.log('✓ um celular só fala pelas próprias câmeras');
    nb.manda({ type: 'rcmd', id: 'b:1', action: 'iso', args: [1600] }); await espera(200);
    assert.equal(b.msgs.filter((m) => m.type === 'rcmd').length, 1); assert.equal(a.msgs.filter((m) => m.type === 'rcmd').length, 0); console.log('✓ o comando vai só para o celular daquela câmera');
    nb.manda({ type: 'rcmd', id: 'nada', action: 'iso', args: [1] }); await espera(200); assert(nb.msgs.some((m) => m.type === 'semCam')); console.log('✓ câmera ausente devolve aviso');
    const a2 = await liga(s.host, COD); a2.manda(cam('a:1', 'A:CAM')); await espera(300);
    assert.equal(nb.cams().filter((c) => c.id === 'a:1').length, 1); assert.equal(a.fechou, 4000); console.log('✓ celular que religa não repete a câmera');
    b.w.terminate(); await espera(400); assert(!nb.cams().some((c) => c.id === 'b:1')); console.log('✓ celular que sai leva a câmera dele');
    // a2 fica mudo (sem ping), como quem perdeu o sinal; o notebook continua respondendo
    const t = setInterval(() => nb.w.send('ping'), 4000); await espera(33000); clearInterval(t);
    assert.equal(nb.cams().length, 0); assert.equal(nb.fechou, undefined); console.log('✓ celular sem sinal é solto em até 30 s');
    const c = await liga(s.host, COD), novo = 'NNNNNNNNNNNNNNNNNNNN'; c.w.send('ping'); await espera(200); nb.manda({ type: 'trocaCodigo', codigo: novo }); await espera(400);
    assert.equal(c.fechou, 4401); const v = await liga(s.host, COD); await espera(300); assert.equal(v.fechou, 4401); const n = await liga(s.host, novo); await espera(300); assert.equal(n.fechou, undefined); console.log('✓ trocar o código tira os outros aparelhos e o código velho para de valer');
  } catch (e) { console.error('✕', e.stack); process.exitCode = 1; } finally { s.fim(); process.exit(); }
})();
