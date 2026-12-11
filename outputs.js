// Saídas de monitoramento de cada modelo Blackmagic e funções disponíveis por saída.
// Chaves canônicas das saídas (mesmos bits do protocolo Bluetooth, comandos 3.0 e 4.1).
(function (root) {
  const OUTPUTS = {
    LCD: { label: 'LCD', bit: 0x01 },
    HDMI: { label: 'HDMI', bit: 0x02 },
    EVF: { label: 'EVF', bit: 0x04 },
    SDI_MAIN: { label: 'SDI Main', bit: 0x08 },
    SDI_FRONT: { label: 'SDI Front', bit: 0x10 },
  };

  // Funções por saída. ble: grupo/bit do protocolo Bluetooth; rest: endpoint /monitoring/{saída}/...
  const FEATURES = [
    { key: 'zebra', label: 'Zebra', ble: ['tools', 0x1], rest: 'zebra' },
    { key: 'focusAssist', label: 'Foco (peaking)', ble: ['tools', 0x2], rest: 'focusAssist' },
    { key: 'falseColor', label: 'False color', ble: ['tools', 0x4], rest: 'falseColor' },
    { key: 'frameGuide', label: 'Guias de quadro', ble: ['overlay', 0x2], rest: 'frameGuide' },
    { key: 'status', label: 'Status na tela', ble: ['overlay', 0x1], rest: null },
    { key: 'cleanFeed', label: 'Clean feed', ble: ['overlay', 0x4], rest: 'cleanFeed' },
    { key: 'displayLUT', label: 'LUT de monitor', ble: null, rest: 'displayLUT' },
    { key: 'frameGrids', label: 'Grades', ble: null, rest: 'frameGrids' },
    { key: 'safeArea', label: 'Área segura', ble: null, rest: 'safeArea' },
  ];

  // Saídas por modelo (pelas especificações da Blackmagic). A ordem importa: o primeiro que bater vale.
  const MODELS = [
    [/micro studio/i, ['HDMI', 'SDI_MAIN']],
    [/studio camera.*(pro|6k)/i, ['LCD', 'HDMI', 'SDI_MAIN']],
    [/studio camera/i, ['LCD', 'HDMI']],
    [/pyxis/i, ['LCD', 'EVF', 'SDI_MAIN']],
    [/ursa cine|ursa mini pro|ursa broadcast|ursa/i, ['LCD', 'EVF', 'SDI_MAIN', 'SDI_FRONT']],
    [/pocket.*6k.*(g2|pro)/i, ['LCD', 'HDMI', 'EVF']],
    [/pocket|cinema camera 6k|cinema camera 4k/i, ['LCD', 'HDMI']],
  ];
  function outputsForModel(model) {
    for (const [re, outs] of MODELS) if (re.test(model || '')) return outs;
    return Object.keys(OUTPUTS); // modelo desconhecido: mostra todas
  }
  // Nome que a API REST devolve em /monitoring/display -> chave canônica
  function canonFromRest(name) {
    const n = String(name).toLowerCase();
    if (n.includes('front')) return 'SDI_FRONT';
    if (n.includes('sdi')) return 'SDI_MAIN';
    if (n.includes('hdmi')) return 'HDMI';
    if (n.includes('evf') || n.includes('viewfinder')) return 'EVF';
    if (n.includes('lcd') || n.includes('main') || n.includes('screen')) return 'LCD';
    return null;
  }
  root.CamOutputs = { OUTPUTS, FEATURES, outputsForModel, canonFromRest };
})(typeof window !== 'undefined' ? window : globalThis);
