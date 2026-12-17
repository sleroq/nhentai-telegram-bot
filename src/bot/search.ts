import { Composer } from 'grammy'
import type { InlineQueryResult } from 'grammy/types'
import type { Store } from '../db/store.js'
import { galleryKey, parseRef } from '../models/gallery.js'
import type { Galleries } from '../services/galleries.js'
import type { Gallery, Summary } from '../sources/index.js'
import type { Render } from './render.js'

function inlineResult(gallery: Gallery | Summary, render: Render, photo: boolean): InlineQueryResult {
	const { text, options } = render(gallery)
	const result = {
		id: 'pages' in gallery ? galleryKey(gallery) : 'summary:' + gallery.source + ':' + gallery.id,
		title: gallery.title,
		input_message_content: { message_text: text, parse_mode: options.parse_mode },
		reply_markup: options.reply_markup,
	}
	// Telegram requires a JPEG for InlineQueryResultPhoto.
	if (photo && /\.jpe?g(?:\?|$)/i.test(gallery.thumbnail)) {
		return { ...result, type: 'photo', photo_url: gallery.thumbnail, thumbnail_url: gallery.thumbnail }
	}
	return { ...result, type: 'article', thumbnail_url: gallery.thumbnail || undefined }
}

export default function search(galleries: Galleries, store: Store, render: Render) {
	const composer = new Composer()
	composer.chosenInlineResult(/^summary:(nhentai|ehentai):([1-9]\d{0,9})$/, async ctx => {
		if (!ctx.inlineMessageId) return
		const source = ctx.match[1] === 'nhentai' ? 'nhentai' : 'ehentai'
		const gallery = await galleries.lookup({ source, id: ctx.match[2]! })
		const { text, options } = render(gallery)
		await ctx.editMessageText(text, options)
	})
	composer.on('inline_query', async ctx => {
		const { query, offset } = ctx.inlineQuery
		const ref = parseRef(query.trim(), galleries.source)
		const settings = store.settings(String(ctx.from.id))
		const options = { is_personal: true, cache_time: 5 }
		if (ref) {
			const gallery = await galleries.lookup(ref)
			return ctx.answerInlineQuery([inlineResult(gallery, render, false)], options)
		}
		const term = query.replace(/\s+\/p(\d+)\s*$/, '').trim()
		const page = Number(offset || /\s+\/p(\d+)\s*$/.exec(query)?.[1] || 1)
		if (term.length < 3 || !Number.isSafeInteger(page) || page < 1) return ctx.answerInlineQuery([], options)
		const { results, hasNext } = await galleries.search(term, page, settings.search_sorting)
		return ctx.answerInlineQuery(results.slice(0, 50).map(item => inlineResult(item, render, settings.search_type === 'photo')), {
			...options, next_offset: hasNext ? String(page + 1) : '',
		})
	})
	return composer
}
