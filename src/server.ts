import { run } from '@grammyjs/runner'
import { pino } from 'pino'
import { readConfig } from '../config.js'
import { makeBot } from './bot/index.js'
import { makeRenderer } from './bot/render.js'
import { openDatabase } from './db/client.js'
import { makeStore } from './db/store.js'
import { makeGalleries } from './services/galleries.js'
import EHentai from './sources/ehentai.to.js'
import NHentai from './sources/nhentai.js'

const logger = pino()
const config = readConfig()
const db = openDatabase(config.sqlitePath)
const store = makeStore(db)
const galleries = makeGalleries(store, {
	nhentai: new NHentai(config.apiKey),
	ehentai: new EHentai(config.requests),
}, config.source)
const bot = makeBot(config.token, logger, galleries, store, makeRenderer(config.iv))

try {
	await bot.init()
	const runner = run(bot, {
		sink: { concurrency: 12 },
		runner: { silent: true, maxRetryTime: 60000, fetch: { allowed_updates: ['message', 'callback_query', 'inline_query', 'chosen_inline_result'] } },
	})
	function stop() {
		void runner.stop()
	}
	process.once('SIGINT', stop)
	process.once('SIGTERM', stop)
	logger.info({ source: config.source, instantView: !!config.iv[config.source] }, 'Polling Telegram')
	await runner.task()
} catch {
	logger.error('Bot stopped unexpectedly. Check BOT_TOKEN, connectivity and other polling instances.')
	process.exitCode = 1
} finally {
	db.$client.close()
}
