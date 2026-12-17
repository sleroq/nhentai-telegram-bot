import { Composer } from 'grammy'
import type { Galleries } from '../../services/galleries.js'
import { SourceError } from '../../sources/index.js'
import { problem, type Render } from '../render.js'

export default function open(galleries: Galleries, render: Render) {
	const composer = new Composer()
	composer.callbackQuery(/^open_(?:(nhentai|ehentai)_)?([1-9]\d{0,9})$/, async ctx => {
		await ctx.answerCallbackQuery('Loading…')
		// Unqualified buttons were issued by the old ehentai-only handler.
		const source = ctx.match[1] === 'nhentai' ? 'nhentai' : 'ehentai'
		try {
			const gallery = await galleries.lookup({ source, id: ctx.match[2]! })
			const { text, options } = render(gallery, ctx.chat)
			await ctx.editMessageText(text, options)
		} catch (error) {
			if (!(error instanceof SourceError)) throw error
			const retry = render({ source, id: ctx.match[2]!, title: 'Retry', thumbnail: '' })
			await ctx.editMessageText(problem(error), retry.options)
		}
	})
	return composer
}
