import { expect, test } from 'bun:test'
import resolveSourceRequestOptions from './request-options.js'

test('direct requests by default, explicit FlareSolverr endpoint wins', () => {
	expect(resolveSourceRequestOptions({}).flaresolverrUrl).toBeUndefined()
	expect(resolveSourceRequestOptions({
		SOURCE_FLARESOLVERR_URL: 'http://localhost:8191',
		FLARESOLVERR_URL: 'http://localhost:9999',
		SOURCE_MAX_TIMEOUT_MS: '45000',
		SOURCE_PROXY_URL: 'http://localhost:8888',
	})).toEqual({
		flaresolverrUrl: 'http://localhost:8191/v1',
		flaresolverrProxyUrl: 'http://localhost:8888',
		flaresolverrMaxTimeout: 45000,
	})
})
