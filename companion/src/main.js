import { InstanceBase, InstanceStatus, Regex } from '@companion-module/base'
import { getJson, postJson, baseUrl } from './client.js'
import { actionDefs, feedbackDefs, variableDefs, presetDefs, camVariables, descVariables } from './defs.js'

export const UpgradeScripts = []

export default class CineLinkInstance extends InstanceBase {
	cine = undefined // último /api/estado da ponte (undefined = ainda não consultou)
	desc = undefined // último /api/estado da descarga
	cineErr = ''
	descErr = ''
	timers = []

	async init(config) {
		this.config = config
		this.setActionDefinitions(actionDefs(this))
		this.setFeedbackDefinitions(feedbackDefs(this))
		this.setVariableDefinitions(variableDefs())
		const [structure, presets] = presetDefs()
		this.setPresetDefinitions(structure, presets)
		this.updateStatus(InstanceStatus.Connecting, 'procurando a ponte do CineLink…')
		this.start()
	}

	async destroy() {
		this.stop()
	}

	async configUpdated(config) {
		this.config = config
		this.stop()
		this.start()
	}

	getConfigFields() {
		return [
			{
				type: 'static-text',
				id: 'info',
				width: 12,
				label: 'Como funciona',
				value:
					'Abra a ponte do CineLink (Iniciar Ponte) e o app em http://localhost:9911 com as câmeras conectadas. ' +
					'Os botões do Stream Deck vão para o app, que manda para a câmera por Bluetooth, rede ou ATEM.',
			},
			{ type: 'textinput', id: 'host', label: 'Computador da ponte', width: 8, default: '127.0.0.1', regex: Regex.HOSTNAME },
			{ type: 'number', id: 'port', label: 'Porta da ponte', width: 4, default: 9911, min: 1, max: 65535 },
			{ type: 'checkbox', id: 'descOn', label: 'Acompanhar o app de descarga', width: 4, default: true },
			{ type: 'textinput', id: 'descHost', label: 'Computador da descarga', width: 5, default: '127.0.0.1', regex: Regex.HOSTNAME },
			{ type: 'number', id: 'descPort', label: 'Porta da descarga', width: 3, default: 9922, min: 1, max: 65535 },
			{ type: 'number', id: 'poll', label: 'Atualizar a cada (ms)', width: 4, default: 250, min: 100, max: 5000 },
		]
	}

	get cineUrl() {
		return baseUrl(this.config.host, this.config.port || 9911)
	}
	get descUrl() {
		return baseUrl(this.config.descHost, this.config.descPort || 9922)
	}

	start() {
		const loop = (fn, ms) => {
			let alive = true
			const tick = async () => {
				if (!alive) return
				await fn().catch(() => {})
				if (alive) t.h = setTimeout(tick, ms())
			}
			const t = { h: setTimeout(tick, 10), stop: () => ((alive = false), clearTimeout(t.h)) }
			this.timers.push(t)
		}
		loop(() => this.pollCine(), () => Math.max(100, Number(this.config.poll) || 250))
		if (this.config.descOn !== false) loop(() => this.pollDesc(), () => 1000)
	}

	stop() {
		for (const t of this.timers) t.stop()
		this.timers = []
	}

	async pollCine() {
		let st = null
		try {
			st = await getJson(this.cineUrl + '/api/estado')
			this.cineErr = ''
		} catch (e) {
			this.cineErr = e.message
		}
		const before = JSON.stringify(this.cine)
		this.cine = st
		this.refreshStatus()
		if (JSON.stringify(st) !== before) {
			this.setVariableValues(camVariables(st))
			this.checkFeedbacks('rec', 'tally', 'goodTake', 'appOk', 'camConnected', 'selected')
		}
	}

	async pollDesc() {
		let st = null
		try {
			st = await getJson(this.descUrl + '/api/estado')
			this.descErr = ''
		} catch (e) {
			this.descErr = e.message
		}
		const before = JSON.stringify(this.desc)
		this.desc = st
		if (JSON.stringify(st) !== before) {
			this.setVariableValues(descVariables(st, !this.descErr))
			this.checkFeedbacks('descBusy', 'descStatus')
		}
	}

	refreshStatus() {
		let s, msg
		if (!this.cine) [s, msg] = [InstanceStatus.ConnectionFailure, `ponte não encontrada em ${this.cineUrl} (${this.cineErr})`]
		else if (!this.cine.appOk) [s, msg] = [InstanceStatus.UnknownWarning, 'ponte ok, mas o CineLink não está aberto nela']
		else if (!this.cine.cams?.length) [s, msg] = [InstanceStatus.UnknownWarning, 'CineLink aberto, nenhuma câmera conectada']
		else [s, msg] = [InstanceStatus.Ok, `${this.cine.cams.length} câmera(s)`]
		if (s !== this.lastStatus || msg !== this.lastMsg) {
			this.lastStatus = s
			this.lastMsg = msg
			this.updateStatus(s, msg)
		}
	}

	// Câmera escolhida num botão: "todas", "selecionada", 1..8, nome ou letra da claquete
	findCam(sel) {
		const cams = this.cine?.cams || []
		const v = String(sel ?? '').trim().toLowerCase()
		if (v === 'selecionada') return cams.find((c) => c.selected) || (this.cine?.selected === 'all' ? cams[0] : null)
		if (!v || v === 'todas') return cams[0] || null
		if (/^\d+$/.test(v)) return cams[+v - 1] || null
		return cams.find((c) => c.name.toLowerCase() === v || String(c.label).toLowerCase() === v) || null
	}

	async send(cam, acao, valor, modo, extra = {}) {
		try {
			const r = await postJson(this.cineUrl + '/api/comando', { cam, acao, valor, modo, ...extra })
			if (r.ok === false) throw new Error(r.erro || r.msg)
			if (r.aviso) this.log('warn', `CineLink: ${r.aviso}`)
			setTimeout(() => this.pollCine().catch(() => {}), 80)
		} catch (e) {
			this.log('error', `CineLink: ${acao} falhou: ${e.message}`)
		}
	}

	async desca(path, body) {
		try {
			return await postJson(this.descUrl + path, body, 15000)
		} catch (e) {
			this.log('error', `Descarga: ${e.message}`)
			return null
		}
	}
}

