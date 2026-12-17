import { SourceError } from './index.js'

export async function request(url: string, options: RequestInit = {}, timeoutMs = 8000): Promise<Response> {
	const signal = AbortSignal.timeout(timeoutMs)
	for (let attempt = 0; ; attempt++) {
		const response = await fetch(url, { ...options, signal }).catch(() => undefined)
		if (response?.ok) return response
		await response?.body?.cancel()
		const status = response?.status ?? 0
		if (status === 404) throw new SourceError('missing')
		if (status === 401 || status === 403) throw new SourceError('auth')
		if (status === 429) throw new SourceError('limited')
		if (attempt || signal.aborted || (status > 0 && status < 500) || options.method === 'POST') {
			throw new SourceError('unavailable')
		}
		await Bun.sleep(300)
	}
}
