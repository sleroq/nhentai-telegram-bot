import { Composer } from 'grammy'
import type { Galleries } from '../../services/galleries.js'
import type { Render } from '../render.js'

export default function rand(galleries: Galleries, render: Render) {
	const composer = new Composer()
	composer.command('rand', async ctx => {
		if (!ctx.from) return
		const { text, options } = render(await galleries.random(String(ctx.from.id)), ctx.chat)
		await ctx.reply(text, options)
	})
	return composer
}
