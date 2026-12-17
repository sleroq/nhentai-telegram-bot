export interface SourceRequestOptions {
	flaresolverrUrl?: string
	flaresolverrProxyUrl?: string
	flaresolverrMaxTimeout: number
}

export default function resolveSourceRequestOptions(env: Record<string, string | undefined> = process.env): SourceRequestOptions {
	const endpoint = env.SOURCE_FLARESOLVERR_URL || env.FLARESOLVERR_URL
	const url = endpoint ? URL.parse(endpoint) : undefined
	if (endpoint && (!url || !['https:', 'http:'].includes(url.protocol))) {
		throw new Error('Invalid FlareSolverr URL')
	}
	if (url?.pathname === '/') url.pathname = '/v1'
	const timeout = Number(env.SOURCE_MAX_TIMEOUT_MS ?? 60000)
	if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120000) {
		throw new Error('SOURCE_MAX_TIMEOUT_MS must be between 1 and 120000')
	}
	return {
		flaresolverrUrl: url?.href,
		flaresolverrProxyUrl: env.SOURCE_PROXY_URL || undefined,
		flaresolverrMaxTimeout: timeout,
	}
}
