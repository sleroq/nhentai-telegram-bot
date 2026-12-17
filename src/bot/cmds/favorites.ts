import { Composer, InlineKeyboard } from 'grammy'
import type { Store } from '../../db/store.js'
import type { Galleries } from '../../services/galleries.js'
import type { Render } from '../render.js'

const pageSize = 8
const privateOnly = 'Open /favorites in private chat.'

function menu(store: Store, userId: string, page: number) {
	const items = store.favorites(userId, page * pageSize, pageSize + 1)
	if (!items.length && page > 0) return menu(store, userId, 0)
	const keyboard = new InlineKeyboard()
	for (const item of items.slice(0, pageSize)) {
		if (keyboard.inline_keyboard[0]?.length) keyboard.row()
		keyboard.text(item.title || item.id, 'fav:open:' + item.source + ':' + item.id)
	}
	if (page > 0 || items.length > pageSize) keyboard.row()
	if (page > 0) keyboard.text('‹ Previous', 'favorites:' + (page - 1))
	if (items.length > pageSize) keyboard.text('Next ›', 'favorites:' + (page + 1))
	const text = items.length ? '❤️ Favorites · Page ' + (page + 1) : 'No favorites yet. Tap 🤍 next to Original to save a gallery.'
	return { text, options: { reply_markup: keyboard } }
}

export default function favorites(galleries: Galleries, store: Store, render: Render) {
	const composer = new Composer()
	composer.command('favorites', ctx => {
		if (ctx.chat.type !== 'private' || ctx.chat.id !== ctx.from?.id) return ctx.reply(privateOnly)
		const { text, options } = menu(store, String(ctx.from.id), 0)
		return ctx.reply(text, options)
	})
	composer.callbackQuery(/^favorites:(\d{1,9})$/, async ctx => {
		if (ctx.chat?.type !== 'private' || ctx.chat.id !== ctx.from.id) return ctx.answerCallbackQuery(privateOnly)
		const { text, options } = menu(store, String(ctx.from.id), Number(ctx.match[1]))
		await ctx.answerCallbackQuery()
		return ctx.editMessageText(text, options)
	})
	composer.callbackQuery(/^fav:(add|remove|toggle|open):(nhentai|ehentai):([1-9]\d{0,9})$/, async ctx => {
		const action = ctx.match[1]
		const privateChat = ctx.chat?.type === 'private' && ctx.chat.id === ctx.from.id
		if (action === 'open' && !privateChat) return ctx.answerCallbackQuery(privateOnly)
		const source = ctx.match[2] === 'nhentai' ? 'nhentai' : 'ehentai'
		// Inline summaries may not have reached the gallery cache yet.
		const gallery = await galleries.lookup({ source, id: ctx.match[3]! })
		if (action === 'open') {
			await ctx.answerCallbackQuery()
			const { text, options } = render(gallery, ctx.chat)
			return ctx.reply(text, options)
		}
		const userId = String(ctx.from.id)
		const saved = action === 'toggle' ? !store.isFavorite(userId, gallery) : action === 'add'
		store.setFavorite(userId, gallery, saved)
		await ctx.answerCallbackQuery(saved ? 'Added to favorites' : 'Removed from favorites')
		if (privateChat && action !== 'toggle') {
			return ctx.editMessageReplyMarkup({ reply_markup: render(gallery, ctx.chat).options.reply_markup })
		}
	})
	return composer
}
