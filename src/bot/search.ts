import { Composer, InlineKeyboard } from 'grammy'
import type { InlineQueryResult } from 'grammy/types'
import type { Store } from '../db/store.js'
import { parseRef } from '../models/gallery.js'
import type { Galleries } from '../services/galleries.js'
import type { Gallery, Summary } from '../sources/index.js'
import type { Render } from './render.js'

function inlineResult(gallery: Gallery | Summary, render: Render, photo: boolean, kind = 'pages' in gallery ? 'gallery' : 'summary'): InlineQueryResult {
	const { text, options } = render(gallery)
	const result = {
		id: kind + ':' + gallery.source + ':' + gallery.id,
		title: gallery.title || gallery.id,
		input_message_content: { message_text: text, parse_mode: options.parse_mode },
		reply_markup: options.reply_markup,
	}
	// Telegram requires a JPEG for InlineQueryResultPhoto.
	if (photo && /\.jpe?g(?:\?|$)/i.test(gallery.thumbnail)) {
		return { ...result, type: 'photo', photo_url: gallery.thumbnail, thumbnail_url: gallery.thumbnail }
	}
	return { ...result, type: 'article', thumbnail_url: gallery.thumbnail || undefined }
}

const sections = {
	f: { title: '❤️ Your Favorites', icon: '2764' },
	h: { title: 'Search History', icon: '1f552' },
}

function heading(section: keyof typeof sections): InlineQueryResult {
	const { title, icon } = sections[section]
	// Telegram headings are selectable. Share a shortcut, never the sender's list.
	return {
		type: 'article', id: 'section:' + section, title,
		thumbnail_url: 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/' + icon + '.png',
		description: 'Use /' + section + ' to show only this section',
		input_message_content: { message_text: 'Browse your own favorites and search history.' },
		reply_markup: new InlineKeyboard().switchInlineCurrent(title, '/' + section),
	}
}

function personalResults(store: Store, render: Render, userId: string, filter: string, offset: string) {
	const results: InlineQueryResult[] = []
	const cursor = /^([fh]):(\d{1,9})$/.exec(offset)
	if (offset && !cursor) return { results, next_offset: '' }
	for (const section of ['f', 'h'] as const) {
		if (filter && filter !== '/' + section) continue
		if (cursor?.[1] === 'h' && section === 'f') continue
		const start = cursor?.[1] === section ? Number(cursor[2]) : 0
		const showHeading = !filter && start === 0
		const available = Math.max(0, 50 - results.length - (showHeading ? 1 : 0))
		const list = section === 'f' ? store.favorites : store.searchHistory
		const items = list(userId, start, available + 1)
		if (!items.length) continue
		if (!available) return { results, next_offset: section + ':0' }
		if (showHeading) results.push(heading(section))
		for (const item of items.slice(0, available)) results.push(inlineResult(item, render, false, section))
		if (items.length > available) return { results, next_offset: section + ':' + (start + available) }
	}
	return { results, next_offset: '' }
}

export default function search(galleries: Galleries, store: Store, render: Render) {
	const composer = new Composer()
	composer.chosenInlineResult(/^(summary|gallery|f|h):(nhentai|ehentai):([1-9]\d{0,9})$/, async ctx => {
		const source = ctx.match[2] === 'nhentai' ? 'nhentai' : 'ehentai'
		const gallery = await galleries.lookup({ source, id: ctx.match[3]! })
		store.recordSearchOpen(String(ctx.from.id), gallery)
		if (!ctx.inlineMessageId || ctx.match[1] === 'gallery') return
		const { text, options } = render(gallery)
		await ctx.editMessageText(text, options)
	})
	composer.on('inline_query', async ctx => {
		const { query, offset } = ctx.inlineQuery
		const userId = String(ctx.from.id)
		const input = query.trim()
		if (!input || input === '/f' || input === '/h') {
			const { results, next_offset } = personalResults(store, render, userId, input, offset)
			return ctx.answerInlineQuery(results, { is_personal: true, cache_time: 0, next_offset })
		}
		const ref = parseRef(input, galleries.source)
		const options = { is_personal: true, cache_time: 5 }
		if (ref) {
			const gallery = await galleries.lookup(ref)
			return ctx.answerInlineQuery([inlineResult(gallery, render, false)], options)
		}
		const term = query.replace(/\s+\/p(\d+)\s*$/, '').trim()
		const page = Number(offset || /\s+\/p(\d+)\s*$/.exec(query)?.[1] || 1)
		if (term.length < 3 || !Number.isSafeInteger(page) || page < 1) return ctx.answerInlineQuery([], options)
		const settings = store.settings(userId)
		const { results, hasNext } = await galleries.search(term, page, settings.search_sorting)
		return ctx.answerInlineQuery(results.slice(0, 50).map(item => inlineResult(item, render, settings.search_type === 'photo')), {
			...options, next_offset: hasNext ? String(page + 1) : '',
		})
	})
	return composer
}
