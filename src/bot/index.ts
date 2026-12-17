import { autoRetry } from '@grammyjs/auto-retry'
import { Bot, GrammyError } from 'grammy'
import type { Logger } from 'pino'
import type { Store } from '../db/store.js'
import type { Galleries } from '../services/galleries.js'
import { SourceError } from '../sources/index.js'
import open from './buttons/open.js'
import { byIds } from './cmds/by-ids.js'
import favorites from './cmds/favorites.js'
import help from './cmds/help.js'
import rand from './cmds/rand.js'
import settings from './cmds/settings.js'
import zip from './cmds/zip.js'
import { problem, type Render } from './render.js'
import search from './search.js'

export function makeBot(token: string, logger: Logger, galleries: Galleries, store: Store, render: Render) {
	const bot = new Bot(token)
	bot.api.config.use(autoRetry({
		maxRetryAttempts: 2, maxDelaySeconds: 30,
		rethrowHttpErrors: true, rethrowInternalServerErrors: true,
	}))

	bot.catch(async ({ ctx, error }) => {
		const failure = error instanceof SourceError ? error.kind : error instanceof GrammyError ? error.error_code : 'internal'
		logger.warn({ failure, update: ctx.update.update_id }, 'Update failed')
		const text = problem(error instanceof SourceError ? error : undefined)
		if (ctx.inlineQuery) {
			await ctx.answerInlineQuery([{
				type: 'article', id: 'error', title: text, input_message_content: { message_text: text },
			}], { cache_time: 0, is_personal: true }).catch(() => undefined)
		} else if (ctx.callbackQuery) {
			await ctx.answerCallbackQuery(text).catch(() => undefined)
		} else if (ctx.chat && !(error instanceof GrammyError)) {
			await ctx.reply(text).catch(() => undefined)
		}
	})

	bot.use(help(galleries.source), settings(store), favorites(galleries, store, render))
	const cooldown = new Set<number>()
	bot.on('message:text', async (ctx, next) => {
		if (ctx.msg.via_bot?.id === ctx.me.id) return
		if (!ctx.msg.text.trim().match(/^\/(zip|rand|id)\b|^\d|^(?:https?:\/\/)?(?:www\.)?[ne]hentai\./i)) return
		const id = ctx.from?.id ?? ctx.chat.id
		if (cooldown.has(id)) return ctx.reply('Please wait a moment before requesting another gallery.')
		cooldown.add(id)
		try {
			await next()
		} finally {
			setTimeout(() => cooldown.delete(id), 1000).unref()
		}
	})
	bot.use(search(galleries, store, render), open(galleries, render), rand(galleries, render), zip(galleries))
	bot.command('id', ctx => byIds(ctx, ctx.match, galleries, render, true))
	bot.on('message:text', ctx => byIds(ctx, ctx.msg.text, galleries, render))
	bot.on('callback_query:data', ctx => ctx.answerCallbackQuery('This button is no longer available.'))
	return bot
}
