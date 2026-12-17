import { z } from 'zod'
import resolveSourceRequestOptions from './src/sources/request-options.js'

const hash = z.string().regex(/^[a-zA-Z0-9_-]*$/)
const environment = z.object({
	BOT_TOKEN: z.string().trim().min(1),
	SQLITE_PATH: z.string().min(1).default('./data/bot.sqlite'),
	DEFAULT_SOURCE: z.enum(['nhentai', 'ehentai']).default('nhentai'),
	NHENTAI_API_KEY: z.string().trim().default(''),
	NHENTAI_IV_HASH: hash.default('5c803b704c5d86'),
	EHENTAI_IV_HASH: hash.default('cadd02903410b2'),
})

export function readConfig() {
	const result = environment.safeParse(process.env)
	if (!result.success) throw new Error('Missing or invalid: ' + result.error.issues.map(issue => issue.path.join('.')).join(', '))
	const env = result.data
	if (env.DEFAULT_SOURCE === 'nhentai' && !env.NHENTAI_API_KEY) {
		throw new Error('NHENTAI_API_KEY required for nhentai v2. See https://nhentai.net/user/settings#apikeys')
	}
	return {
		token: env.BOT_TOKEN,
		sqlitePath: env.SQLITE_PATH,
		source: env.DEFAULT_SOURCE,
		apiKey: env.NHENTAI_API_KEY,
		iv: { nhentai: env.NHENTAI_IV_HASH, ehentai: env.EHENTAI_IV_HASH },
		requests: resolveSourceRequestOptions(),
	}
}
