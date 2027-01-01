// Proc Amp: ganho, preto, matiz e saturação. No ColorBox os quatro são da própria caixa. O conversor 12G não tem esses controles,
// então a conta entra na LUT, antes dela, como no ColorBox. Faixas e neutros da API da AJA: [mínimo, máximo, neutro].
const cube = require('./cube');
const PA = { gain: [0, 1.5, 1], black: [-20, 20, 0], hue: [-179, 180, 0], sat: [0, 1.5, 1] }, NEUTRO = Object.fromEntries(Object.keys(PA).map((k) => [k, PA[k][2]]));

// Só os controles pedidos, conferidos.
function valida(x) {
  const r = {}; for (const k in PA) if (x?.[k] !== undefined) { const v = x[k]; if (typeof v !== 'number' || !(v >= PA[k][0] && v <= PA[k][1])) throw new Error('valor fora da faixa do Proc Amp'); r[k] = v; } return r;
}
const igual = (a, b) => !!a && !!b && Object.keys(PA).every((k) => a[k] === b[k]), neutro = (v) => igual(v, NEUTRO);

// Conta em Y'CbCr BT.709. O ganho vale para a imagem toda, o preto soma em IRE (100 = branco), matiz gira a cor e saturação aumenta ou diminui.
// A AJA não publica a conta dela: o mesmo número pode dar uma diferença pequena entre as duas caixas.
function conta({ gain, black, hue, sat }) {
  const a = hue * Math.PI / 180, co = Math.cos(a) * gain * sat, se = Math.sin(a) * gain * sat;
  return (r, g, b) => {
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b, u = (b - y) / 1.8556, v = (r - y) / 1.5748, Y = y * gain + black / 100, U = u * co + v * se, V = v * co - u * se, R = Y + 1.5748 * V, B = Y + 1.8556 * U;
    return [R, (Y - 0.2126 * R - 0.0722 * B) / 0.7152, B];
  };
}
// Sempre a partir da LUT original inteira, para os ajustes não se somarem.
const aplica = (lut, v) => (neutro(v) ? lut : cube.para33(lut, conta(v)));
const lisa = () => { const p = [], n = cube.LADO; for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) p.push(r / (n - 1), g / (n - 1), b / (n - 1)); return { n, titulo: '', min: [0, 0, 0], max: [1, 1, 1], p }; };
module.exports = { PA, NEUTRO, valida, igual, neutro, aplica, lisa };
