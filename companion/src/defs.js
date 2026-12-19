// Ações, feedbacks, variáveis e botões prontos do módulo VMSLink para o Companion.
import { getJson } from './client.js'
export const MAX_CAMS = 8

const WHITE = 0xffffff
const BLACK = 0x000000
const RED = 0xcc0000
const GREEN = 0x00a651
const AMBER = 0xe0a000
const NAVY = 0x0b1f3a
const TEAL = 0x00b3a4

// ---------- Opções ----------
const CAM_CHOICES = [
	{ id: 'todas', label: 'Todas as câmeras' },
	{ id: 'selecionada', label: 'Câmera selecionada no app' },
	...Array.from({ length: MAX_CAMS }, (_, i) => ({ id: String(i + 1), label: `Câmera ${i + 1} (ordem da barra)` })),
]
const camOpt = (def = 'todas') => ({
	type: 'dropdown',
	id: 'cam',
	label: 'Câmera',
	default: def,
	choices: CAM_CHOICES,
	allowCustom: true,
	tooltip: 'Também aceita o nome da câmera ou a letra da claquete (A, B…)',
})
const onOffOpt = (label = 'Fazer') => ({
	type: 'dropdown',
	id: 'modo',
	label,
	default: 'toggle',
	choices: [
		{ id: 'toggle', label: 'Alternar' },
		{ id: 'on', label: 'Ligar' },
		{ id: 'off', label: 'Desligar' },
	],
})
const opOpt = (setLabel = 'Definir valor') => ({
	type: 'dropdown',
	id: 'op',
	label: 'Ajuste',
	default: '+',
	choices: [
		{ id: '+', label: 'Mais (+)' },
		{ id: '-', label: 'Menos (−)' },
		{ id: 'set', label: setLabel },
	],
})
const numOpt = (id, label, def, min, max, step = 1, visible) => ({
	type: 'number',
	id,
	label,
	default: def,
	min,
	max,
	step,
	...(visible ? { isVisibleExpression: visible } : {}),
})
const isSet = "$(options:op) == 'set'"
const notSet = "$(options:op) != 'set'"

// + / − viram passo; "definir" manda o valor
function stepOrSet(o, stepKey, valKey, scale = 1) {
	if (o.op === 'set') return [Number(o[valKey]) * scale, '']
	const n = Math.abs(Number(o[stepKey]) || 1) * scale
	return [o.op === '-' ? -n : n, 'step']
}

// ---------- Ações ----------
export function actionDefs(self) {
	const send = (...a) => self.send(...a)
	return {
		rec: {
			name: 'Gravar / parar',
			options: [camOpt('todas'), onOffOpt('Gravação')],
			callback: async ({ options: o }) => send(o.cam, 'record', o.modo),
		},
		iris: {
			name: 'Íris (f-stop)',
			description: '+ fecha (f maior), − abre (f menor)',
			options: [camOpt('selecionada'), opOpt('Definir f-stop'), numOpt('passos', 'Passos', 1, 1, 10, 1, notSet), numOpt('f', 'f-stop (ex.: 2.8)', 2.8, 1, 22, 0.1, isSet)],
			callback: async ({ options: o }) => send(o.cam, 'fstop', ...stepOrSet(o, 'passos', 'f')),
		},
		autoIris: {
			name: 'Íris automática (uma vez)',
			options: [camOpt('selecionada')],
			callback: async ({ options: o }) => send(o.cam, 'autoIris'),
		},
		iso: {
			name: 'ISO',
			options: [camOpt('selecionada'), opOpt('Definir ISO'), numOpt('passos', 'Passos', 1, 1, 10, 1, notSet), numOpt('iso', 'ISO', 800, 100, 25600, 1, isSet)],
			callback: async ({ options: o }) => send(o.cam, 'iso', ...stepOrSet(o, 'passos', 'iso')),
		},
		gain: {
			name: 'Ganho em dB (Studio / URSA Broadcast)',
			options: [camOpt('selecionada'), opOpt('Definir dB'), numOpt('passos', 'Passos', 1, 1, 10, 1, notSet), numOpt('db', 'Ganho (dB)', 0, -12, 36, 1, isSet)],
			callback: async ({ options: o }) => send(o.cam, 'gain', ...stepOrSet(o, 'passos', 'db')),
		},
		shutter: {
			name: 'Obturador (ângulo ou velocidade)',
			options: [
				camOpt('selecionada'),
				{
					type: 'dropdown',
					id: 'tipo',
					label: 'Tipo',
					default: '',
					choices: [
						{ id: '', label: 'O que a câmera estiver usando' },
						{ id: 'angulo', label: 'Ângulo (°)' },
						{ id: 'velocidade', label: 'Velocidade (1/x)' },
					],
				},
				opOpt('Definir valor'),
				numOpt('passos', 'Passos', 1, 1, 10, 1, notSet),
				numOpt('valor', 'Valor (180 = 180°, 50 = 1/50)', 180, 1, 2000, 0.1, isSet),
			],
			callback: async ({ options: o }) => send(o.cam, 'shutter', ...stepOrSet(o, 'passos', 'valor'), { tipo: o.tipo }),
		},
		wb: {
			name: 'Balanço de branco (K)',
			options: [camOpt('selecionada'), opOpt('Definir K'), numOpt('passoK', 'Passo (K)', 100, 10, 2000, 10, notSet), numOpt('k', 'Temperatura (K)', 5600, 2500, 10000, 50, isSet)],
			callback: async ({ options: o }) => send(o.cam, 'wb', ...stepOrSet(o, 'passoK', 'k')),
		},
		tint: {
			name: 'Tint',
			options: [camOpt('selecionada'), opOpt('Definir tint'), numOpt('passos', 'Passo', 1, 1, 20, 1, notSet), numOpt('tint', 'Tint', 0, -50, 50, 1, isSet)],
			callback: async ({ options: o }) => send(o.cam, 'tint', ...stepOrSet(o, 'passos', 'tint')),
		},
		autoWB: {
			name: 'Balanço de branco automático',
			options: [camOpt('selecionada')],
			callback: async ({ options: o }) => send(o.cam, 'autoWB'),
		},
		focus: {
			name: 'Foco',
			options: [camOpt('selecionada'), opOpt('Definir posição'), numOpt('passo', 'Passo (%)', 2, 0.1, 50, 0.1, notSet), numOpt('pos', 'Posição (%)', 50, 0, 100, 1, isSet)],
			callback: async ({ options: o }) => send(o.cam, 'focus', ...stepOrSet(o, 'passo', 'pos', 0.01)),
		},
		autoFocus: {
			name: 'Foco automático (uma vez)',
			options: [camOpt('selecionada')],
			callback: async ({ options: o }) => send(o.cam, 'autoFocus'),
		},
		zoom: {
			name: 'Zoom (lentes motorizadas)',
			options: [camOpt('selecionada'), opOpt('Definir posição'), numOpt('passo', 'Passo (%)', 5, 0.1, 50, 0.1, notSet), numOpt('pos', 'Posição (%)', 0, 0, 100, 1, isSet)],
			callback: async ({ options: o }) => send(o.cam, 'zoom', ...stepOrSet(o, 'passo', 'pos', 0.01)),
		},
		preset: {
			name: 'Aplicar preset do VMSLink',
			options: [
				camOpt('todas'),
				{ type: 'textinput', id: 'nome', label: 'Nome do preset (ou número na lista)', default: '1', useVariables: true },
			],
			callback: async ({ options: o }) => send(o.cam, 'preset', o.nome),
		},
		marcar: {
			name: 'Marcação para o DaVinci (timecode agora)',
			options: [
				camOpt('todas'),
				{ type: 'dropdown', id: 'cor', label: 'Cor do marcador', default: 'Blue', choices: [{ id: 'Blue', label: 'Azul' }, { id: 'Red', label: 'Vermelho' }, { id: 'Green', label: 'Verde' }, { id: 'Yellow', label: 'Amarelo' }, { id: 'Purple', label: 'Roxo' }, { id: 'Cyan', label: 'Ciano' }] },
				{ type: 'textinput', id: 'nota', label: 'Observação (opcional)', default: '', useVariables: true },
			],
			callback: async ({ options: o }) => send(o.cam, 'marcar', o.nota || '', '', { tipo: o.cor }),
		},
		colorBars: {
			name: 'Barras de cor',
			options: [camOpt('selecionada'), onOffOpt('Barras')],
			callback: async ({ options: o }) => send(o.cam, 'colorBars', o.modo),
		},
		resetColor: {
			name: 'Zerar correção de cor',
			options: [camOpt('selecionada')],
			callback: async ({ options: o }) => send(o.cam, 'resetColor'),
		},
		scene: {
			name: 'Claquete: cena',
			options: [camOpt('todas'), { type: 'textinput', id: 'cena', label: 'Cena', default: '1', useVariables: true }],
			callback: async ({ options: o }) => send(o.cam, 'scene', o.cena),
		},
		take: {
			name: 'Claquete: take',
			options: [camOpt('todas'), opOpt('Definir take'), numOpt('passos', 'Passos', 1, 1, 10, 1, notSet), numOpt('take', 'Take', 1, 1, 99, 1, isSet)],
			callback: async ({ options: o }) => send(o.cam, 'take', ...stepOrSet(o, 'passos', 'take')),
		},
		goodTake: {
			name: 'Claquete: bom take (clip atual / próximo)',
			options: [camOpt('todas'), onOffOpt('Bom take')],
			callback: async ({ options: o }) => send(o.cam, 'goodTake', o.modo),
		},
		markLast: {
			name: 'Registro: marcar o último REC como bom take',
			options: [camOpt('todas'), onOffOpt('Bom take')],
			callback: async ({ options: o }) => send(o.cam, 'markLast', o.modo),
		},
		project: {
			name: 'Projeto ativo (aba da planilha)',
			options: [{ type: 'textinput', id: 'nome', label: 'Projeto', default: '', useVariables: true }],
			callback: async ({ options: o }) => send('todas', 'projeto', o.nome),
		},
		select: {
			name: 'Selecionar câmera no app',
			options: [camOpt('1')],
			callback: async ({ options: o }) => send(o.cam, 'selecionar'),
		},

		// ---------- Descarga ----------
		descStart: {
			name: 'Descarga: descarregar cartões conectados',
			description: 'Usa os destinos e o projeto da última descarga. Pula HDs de destino e cartões já descarregados hoje.',
			options: [{ type: 'checkbox', id: 'again', label: 'Descarregar de novo cartões já feitos hoje', default: false }],
			callback: async ({ options: o }) => descStart(self, !!o.again),
		},
		descCancel: {
			name: 'Descarga: cancelar a fila',
			options: [],
			callback: async () => self.desca('/api/cancelar', {}),
		},
		descEject: {
			name: 'Descarga: ejetar cartões já descarregados',
			options: [],
			callback: async () => descEject(self),
		},
	}
}

// Descarregar com um botão: cartões conectados → destinos da última descarga
async function descStart(self, again) {
	try {
		const [info, vols, hist] = await Promise.all([
			getJson(self.descUrl + '/api/info'),
			getJson(self.descUrl + '/api/volumes', 8000),
			getJson(self.descUrl + '/api/descargas'),
		])
		const last = hist.offloads?.find((o) => o.dests?.length)
		const dests = info.config?.dests?.length ? info.config.dests : (last?.dests || []).map((d) => d.root || d).filter(Boolean)
		if (!dests.length) return self.log('warn', 'Descarga: faça a primeira descarga pelo app para eu saber os destinos.')
		const today = info.today
		const done = new Set(hist.offloads.filter((o) => o.date === today && o.status === 'ok').map((o) => o.volume))
		const cards = vols.volumes
			.filter((v) => v.isCard && !dests.some((d) => d === v.path || d.startsWith(v.path + '/')))
			.filter((v) => again || !done.has(v.name))
			.map((v) => ({ path: v.path, camLetter: v.camLetter || '', card: v.reel || v.name }))
		if (!cards.length) return self.log('info', 'Descarga: nenhum cartão novo conectado.')
		await self.desca('/api/descarregar', { cards, dests, project: info.config?.project || last?.project || '', date: today, operator: info.config?.operator || '' })
		self.log('info', `Descarga: ${cards.length} cartão(ões) na fila → ${dests.join(', ')}`)
	} catch (e) {
		self.log('error', 'Descarga: ' + e.message)
	}
}

async function descEject(self) {
	try {
		const [vols, hist, est] = await Promise.all([
			getJson(self.descUrl + '/api/volumes', 8000),
			getJson(self.descUrl + '/api/descargas'),
			getJson(self.descUrl + '/api/estado'),
		])
		const busy = new Set([est.current?.card, ...(est.queue || [])].filter(Boolean))
		const ok = new Set(hist.offloads.filter((o) => o.status === 'ok').map((o) => o.volume))
		const list = vols.volumes.filter((v) => v.isCard && ok.has(v.name) && !busy.has(v.reel || v.name))
		const ok2 = []
		for (const v of list) if (await self.desca('/api/ejetar', { path: v.path })) ok2.push(v.name)
		if (!list.length) self.log('info', 'Descarga: nenhum cartão descarregado para ejetar.')
		else if (ok2.length) self.log('info', `Descarga: ejetei ${ok2.join(', ')}`)
	} catch (e) {
		self.log('error', 'Descarga: ' + e.message)
	}
}

// ---------- Feedbacks ----------
export function feedbackDefs(self) {
	const cam = (o) => self.findCam(o.cam)
	const all = (o) => String(o.cam) === 'todas'
	return {
		rec: {
			type: 'boolean',
			name: 'Câmera gravando',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [camOpt('1')],
			callback: ({ options: o }) => (all(o) ? (self.cine?.cams || []).some((c) => c.rec) : !!cam(o)?.rec),
		},
		tally: {
			type: 'boolean',
			name: 'Tally da ATEM (no ar / preview)',
			defaultStyle: { bgcolor: RED, color: WHITE },
			options: [
				camOpt('1'),
				{
					type: 'dropdown',
					id: 'tipo',
					label: 'Quando',
					default: 'pgm',
					choices: [
						{ id: 'pgm', label: 'No ar (programa)' },
						{ id: 'pvw', label: 'Preview' },
					],
				},
			],
			callback: ({ options: o }) => cam(o)?.tally === o.tipo,
		},
		goodTake: {
			type: 'boolean',
			name: 'Bom take marcado na claquete',
			defaultStyle: { bgcolor: GREEN, color: WHITE },
			options: [camOpt('1')],
			callback: ({ options: o }) => !!cam(o)?.good,
		},
		selected: {
			type: 'boolean',
			name: 'Câmera selecionada no app',
			defaultStyle: { bgcolor: TEAL, color: BLACK },
			options: [camOpt('1')],
			callback: ({ options: o }) => !!cam(o)?.selected,
		},
		camConnected: {
			type: 'boolean',
			name: 'Câmera conectada',
			defaultStyle: { bgcolor: NAVY, color: WHITE },
			options: [camOpt('1')],
			callback: ({ options: o }) => !!cam(o) && cam(o).link === 'ok',
		},
		appOk: {
			type: 'boolean',
			name: 'VMSLink aberto e ligado à ponte',
			defaultStyle: { bgcolor: NAVY, color: WHITE },
			options: [],
			callback: () => !!self.cine?.appOk,
		},
		descBusy: {
			type: 'boolean',
			name: 'Descarga: copiando ou conferindo',
			defaultStyle: { bgcolor: AMBER, color: BLACK },
			options: [],
			callback: () => !!self.desc && self.desc.progress?.phase !== 'parado',
		},
		descStatus: {
			type: 'boolean',
			name: 'Descarga: resultado da última',
			defaultStyle: { bgcolor: GREEN, color: WHITE },
			options: [
				{
					type: 'dropdown',
					id: 'status',
					label: 'Resultado',
					default: 'ok',
					choices: [
						{ id: 'ok', label: 'Tudo copiado e conferido' },
						{ id: 'incompleto', label: 'Incompleto (falta refazer)' },
						{ id: 'erro', label: 'Parou com erro' },
					],
				},
			],
			callback: ({ options: o }) => !!self.desc && self.desc.progress?.phase === 'parado' && self.desc.progress?.lastStatus === o.status,
		},
	}
}

// ---------- Variáveis ----------
const CAM_FIELDS = {
	nome: 'nome',
	letra: 'letra da claquete',
	rec: 'gravando (REC / —)',
	iris: 'íris (f/2.8)',
	iso: 'ISO ou ganho',
	obturador: 'obturador',
	wb: 'balanço de branco',
	tint: 'tint',
	fps: 'FPS',
	tc: 'timecode',
	foco: 'foco (%)',
	zoom: 'zoom (%)',
	cena: 'cena',
	take: 'take',
	bom: 'bom take (★)',
	tally: 'tally (NO AR / PVW)',
	clip: 'clip atual',
	conexao: 'conexão (Bluetooth / Rede / ATEM)',
}
export function variableDefs() {
	const v = {
		ponte: { name: 'Ponte: ok / offline' },
		app: { name: 'VMSLink aberto: sim / não' },
		cameras: { name: 'Quantas câmeras conectadas' },
		projeto: { name: 'Projeto ativo' },
		atem: { name: 'ATEM: modelo ou offline' },
		gravando: { name: 'Quantas câmeras gravando' },
		desc_fase: { name: 'Descarga: fase (parado, copiando, conferindo…)' },
		desc_cartao: { name: 'Descarga: cartão atual' },
		desc_pct: { name: 'Descarga: progresso (%)' },
		desc_arquivos: { name: 'Descarga: arquivos (feitos/total)' },
		desc_velocidade: { name: 'Descarga: velocidade (MB/s)' },
		desc_restante: { name: 'Descarga: tempo restante' },
		desc_fila: { name: 'Descarga: cartões na fila' },
		desc_erros: { name: 'Descarga: erros' },
		desc_msg: { name: 'Descarga: última mensagem' },
		desc_status: { name: 'Descarga: resultado da última (ok / incompleto / erro)' },
	}
	for (const [k, label] of Object.entries(CAM_FIELDS)) v[`sel_${k}`] = { name: `Câmera selecionada: ${label}` }
	for (let i = 1; i <= MAX_CAMS; i++) for (const [k, label] of Object.entries(CAM_FIELDS)) v[`cam${i}_${k}`] = { name: `Câmera ${i}: ${label}` }
	return v
}

const fTxt = (f) => (f ? 'f/' + (f >= 10 ? Math.round(f) : Number(f).toFixed(1)) : '—')
const pct = (x) => (x == null ? '—' : Math.round(x * 100) + '%')
function camFields(c) {
	if (!c) return Object.fromEntries(Object.keys(CAM_FIELDS).map((k) => [k, k === 'nome' ? '—' : '']))
	return {
		nome: c.label || c.name,
		letra: c.label || '',
		rec: c.rec ? 'REC' : '—',
		iris: fTxt(c.fstop),
		iso: c.iso != null ? String(c.iso) : c.gainDb != null ? `${c.gainDb > 0 ? '+' : ''}${c.gainDb} dB` : '—',
		obturador: c.shutter || '—',
		wb: c.wb ? c.wb + 'K' : '—',
		tint: c.tint != null ? (c.tint > 0 ? '+' : '') + c.tint : '—',
		fps: c.fps || '—',
		tc: c.tc || '--:--:--:--',
		foco: pct(c.focus),
		zoom: pct(c.zoom),
		cena: String(c.scene ?? ''),
		take: String(c.take ?? ''),
		bom: c.good ? '★' : '',
		tally: c.tally === 'pgm' ? 'NO AR' : c.tally === 'pvw' ? 'PVW' : '',
		clip: c.clip || '',
		conexao: c.kind || '',
	}
}
export function camVariables(st) {
	const cams = st?.cams || []
	const out = {
		ponte: st ? 'ok' : 'offline',
		app: st?.appOk ? 'sim' : 'não',
		cameras: cams.length,
		projeto: st?.project || '',
		atem: st?.atem?.connected ? st.atem.model || 'ATEM' : 'offline',
		gravando: cams.filter((c) => c.rec).length,
	}
	const sel = cams.find((c) => c.selected) || cams[0]
	for (const [k, v] of Object.entries(camFields(sel))) out[`sel_${k}`] = v
	for (let i = 1; i <= MAX_CAMS; i++) for (const [k, v] of Object.entries(camFields(cams[i - 1]))) out[`cam${i}_${k}`] = v
	return out
}

const hms = (s) => {
	s = Math.max(0, Math.round(s || 0))
	const h = Math.floor(s / 3600),
		m = Math.floor(s / 60) % 60
	return h ? `${h}h${String(m).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`
}
export function descVariables(st, ok) {
	const p = st?.progress || {}
	const busy = ok && p.phase && p.phase !== 'parado'
	return {
		desc_fase: ok ? p.phase || 'parado' : 'offline',
		desc_cartao: st?.current?.card || p.card || '',
		desc_pct: busy && p.total ? Math.floor((p.done / p.total) * 100) + '%' : busy ? '…' : '',
		desc_arquivos: p.filesTotal ? `${p.filesDone}/${p.filesTotal}` : '',
		desc_velocidade: busy && p.speed ? Math.round(p.speed / 1e6) + ' MB/s' : '',
		desc_restante: busy && p.eta ? hms(p.eta) : '',
		desc_fila: (st?.queue || []).length,
		desc_erros: (p.errors || []).length,
		desc_msg: p.msg || '',
		desc_status: p.lastStatus || '',
	}
}

// ---------- Botões prontos ----------
export function presetDefs() {
	const presets = {}
	const sections = []
	const btn = (id, name, text, down, opts = {}) => {
		presets[id] = {
			type: 'simple',
			name,
			style: { text, size: opts.size || 'auto', color: opts.color ?? WHITE, bgcolor: opts.bg ?? NAVY, show_topbar: false },
			steps: [{ down, up: [], ...(opts.rotate || {}) }],
			feedbacks: opts.feedbacks || [],
		}
		return id
	}
	const a = (actionId, options) => ({ actionId, options })

	// Gravação
	const rec = [
		btn('rec_all', 'REC todas', '● REC\\nTODAS\\n$(vmslink:gravando) gravando', [a('rec', { cam: 'todas', modo: 'toggle' })], {
			size: '14',
			feedbacks: [{ feedbackId: 'rec', options: { cam: 'todas' }, style: { bgcolor: RED, color: WHITE } }],
		}),
	]
	for (let i = 1; i <= 4; i++) {
		rec.push(
			btn(`rec_${i}`, `REC câmera ${i}`, `● $(vmslink:cam${i}_nome)\\n$(vmslink:cam${i}_tc)`, [a('rec', { cam: String(i), modo: 'toggle' })], {
				size: '14',
				feedbacks: [
					{ feedbackId: 'tally', options: { cam: String(i), tipo: 'pvw' }, style: { bgcolor: GREEN, color: WHITE } },
					{ feedbackId: 'tally', options: { cam: String(i), tipo: 'pgm' }, style: { bgcolor: 0x7a0000, color: WHITE } },
					{ feedbackId: 'rec', options: { cam: String(i) }, style: { bgcolor: RED, color: WHITE } },
				],
			}),
		)
	}
	rec.push(btn('mark_blue', 'Marcar (DaVinci)', '⚑\\nMARCAR\\n$(vmslink:cam1_tc)', [a('marcar', { cam: 'todas', cor: 'Blue', nota: '' })], { size: '14', bg: 0x1f4fd1 }))
	rec.push(btn('mark_red', 'Marcar vermelho (DaVinci)', '⚑\\nMARCAR\\nVERMELHO', [a('marcar', { cam: 'todas', cor: 'Red', nota: '' })], { size: '14', bg: 0x9a1020 }))
	sections.push({ id: 'rec', name: 'Gravação', definitions: rec })

	// Câmeras: selecionar
	const sel = []
	for (let i = 1; i <= MAX_CAMS; i++)
		sel.push(
			btn(`sel_${i}`, `Selecionar câmera ${i}`, `CAM ${i}\\n$(vmslink:cam${i}_nome)\\n$(vmslink:cam${i}_iris)`, [a('select', { cam: String(i) })], {
				size: '14',
				feedbacks: [
					{ feedbackId: 'selected', options: { cam: String(i) }, style: { bgcolor: TEAL, color: BLACK } },
					{ feedbackId: 'rec', options: { cam: String(i) }, style: { color: 0xff5050 } },
				],
			}),
		)
	sel.push(btn('sel_all', 'Selecionar todas', 'TODAS', [a('select', { cam: 'todas' })]))
	sections.push({ id: 'select', name: 'Câmeras', description: 'Escolhe a câmera que os botões de exposição controlam', definitions: sel })

	// Exposição na câmera selecionada (+ / − e giro do Stream Deck+)
	const pair = (key, label, varName, action, stepOpts, extraSet = []) => [
		btn(`${key}_minus`, `${label} −`, `${label} −\\n$(vmslink:sel_${varName})`, [a(action, { cam: 'selecionada', op: '-', ...stepOpts })], { size: '14' }),
		btn(`${key}_plus`, `${label} +`, `${label} +\\n$(vmslink:sel_${varName})`, [a(action, { cam: 'selecionada', op: '+', ...stepOpts })], { size: '14' }),
		btn(`${key}_knob`, `${label} (botão giratório)`, `${label}\\n$(vmslink:sel_${varName})`, extraSet, {
			size: '14',
			rotate: { rotate_left: [a(action, { cam: 'selecionada', op: '-', ...stepOpts })], rotate_right: [a(action, { cam: 'selecionada', op: '+', ...stepOpts })] },
		}),
	]
	const expo = [
		...pair('iris', 'ÍRIS', 'iris', 'iris', { passos: 1, f: 2.8 }, [a('autoIris', { cam: 'selecionada' })]),
		...pair('iso', 'ISO', 'iso', 'iso', { passos: 1, iso: 800 }),
		...pair('shutter', 'OBT', 'obturador', 'shutter', { tipo: '', passos: 1, valor: 180 }),
		...pair('wb', 'WB', 'wb', 'wb', { passoK: 100, k: 5600 }, [a('autoWB', { cam: 'selecionada' })]),
		...pair('tint', 'TINT', 'tint', 'tint', { passos: 1, tint: 0 }),
		...pair('focus', 'FOCO', 'foco', 'focus', { passo: 2, pos: 50 }, [a('autoFocus', { cam: 'selecionada' })]),
		...pair('zoom', 'ZOOM', 'zoom', 'zoom', { passo: 5, pos: 0 }),
		btn('awb', 'WB automático', 'AWB', [a('autoWB', { cam: 'selecionada' })]),
		btn('airis', 'Íris automática', 'ÍRIS\\nAUTO', [a('autoIris', { cam: 'selecionada' })]),
		btn('af', 'Foco automático', 'FOCO\\nAUTO', [a('autoFocus', { cam: 'selecionada' })]),
		btn('bars', 'Barras de cor', 'BARRAS', [a('colorBars', { cam: 'selecionada', modo: 'toggle' })]),
	]
	sections.push({ id: 'expo', name: 'Exposição (câmera selecionada)', definitions: expo })

	// Claquete e registro
	const slate = [
		btn('scene_show', 'Cena / take', 'CENA $(vmslink:sel_cena)\\nTAKE $(vmslink:sel_take) $(vmslink:sel_bom)', [], { size: '14' }),
		btn('take_minus', 'Take −', 'TAKE −', [a('take', { cam: 'todas', op: '-', passos: 1, take: 1 })]),
		btn('take_plus', 'Take +', 'TAKE +', [a('take', { cam: 'todas', op: '+', passos: 1, take: 1 })]),
		btn('take_reset', 'Take 1', 'TAKE 1', [a('take', { cam: 'todas', op: 'set', passos: 1, take: 1 })]),
		btn('good', 'Bom take (claquete)', '★ BOM\\nTAKE', [a('goodTake', { cam: 'todas', modo: 'toggle' })], {
			feedbacks: [{ feedbackId: 'goodTake', options: { cam: 'selecionada' }, style: { bgcolor: GREEN, color: WHITE } }],
		}),
		btn('mark_last', 'Último REC foi bom', '★ ÚLTIMO\\nREC BOM', [a('markLast', { cam: 'todas', modo: 'on' })], { size: '14' }),
	]
	sections.push({ id: 'slate', name: 'Claquete e registro', definitions: slate })

	// Presets do app
	const ps = []
	for (let i = 1; i <= 4; i++) ps.push(btn(`preset_${i}`, `Preset ${i}`, `PRESET\\n${i}`, [a('preset', { cam: 'todas', nome: String(i) })]))
	sections.push({ id: 'presets', name: 'Presets do VMSLink', description: 'Aplica o preset salvo no app (pela ordem da lista ou pelo nome)', definitions: ps })

	// Descarga
	const desc = [
		btn('desc_status', 'Descarga: andamento', 'DESCARGA\\n$(vmslink:desc_cartao)\\n$(vmslink:desc_pct) $(vmslink:desc_restante)', [], {
			size: '14',
			feedbacks: [
				{ feedbackId: 'descStatus', options: { status: 'ok' }, style: { bgcolor: GREEN, color: WHITE } },
				{ feedbackId: 'descStatus', options: { status: 'incompleto' }, style: { bgcolor: AMBER, color: BLACK } },
				{ feedbackId: 'descStatus', options: { status: 'erro' }, style: { bgcolor: RED, color: WHITE } },
				{ feedbackId: 'descBusy', options: {}, style: { bgcolor: AMBER, color: BLACK } },
			],
		}),
		btn('desc_start', 'Descarregar cartões conectados', '⇩ DESCAR-\\nREGAR', [a('descStart', { again: false })], { size: '14' }),
		btn('desc_queue', 'Fila e erros', 'FILA $(vmslink:desc_fila)\\nERROS $(vmslink:desc_erros)', [], { size: '14' }),
		btn('desc_eject', 'Ejetar cartões prontos', '⏏ EJETAR\\nPRONTOS', [a('descEject', {})], { size: '14' }),
		btn('desc_cancel', 'Cancelar descarga', '✕ CANCELAR\\nDESCARGA', [a('descCancel', {})], { size: '14', bg: 0x5a0000 }),
	]
	sections.push({ id: 'desc', name: 'Descarga', definitions: desc })

	return [sections, presets]
}
