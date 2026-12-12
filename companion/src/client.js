// Conversa com a ponte do CineLink (porta 9911) e com o app de descarga (porta 9922) por HTTP local.
export async function getJson(url, ms = 1500) {
	const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'Cache-Control': 'no-store' } })
	const j = await r.json().catch(() => ({}))
	if (!r.ok) throw new Error(j.erro || j.error || `HTTP ${r.status}`)
	return j
}

export async function postJson(url, body, ms = 4000) {
	const r = await fetch(url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body ?? {}),
		signal: AbortSignal.timeout(ms),
	})
	const j = await r.json().catch(() => ({}))
	if (!r.ok || j.ok === false) throw new Error(j.erro || j.error || `HTTP ${r.status}`)
	return j
}

export const baseUrl = (host, port) => `http://${String(host || '127.0.0.1').trim()}:${Number(port) || 80}`
