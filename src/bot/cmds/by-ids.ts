import type { Context } from 'grammy'
import { parseRef } from '../../models/gallery.js'
import type { Galleries } from '../../services/galleries.js'
import { SourceError } from '../../sources/index.js'
import { problem, type Render } from '../render.js'

export async function byIds(ctx: Context, input: string, galleries: Galleries, render: Render, explicit = false) {
	const tokens = input.trim().split(/[\s,;]+/).filter(Boolean)
	const refs = tokens.map(token => parseRef(token, galleries.source)).filter(ref => ref !== undefined)
	if (!refs.length || (!explicit && refs.length !== tokens.length)) {
		if (explicit) await ctx.reply('Usage: /id <id or gallery link>')
		return
	}
	if (refs.length > 20) return ctx.reply('Send up to 20 IDs or gallery links at once.')
	for (const ref of refs) {
		try {
			const { text, options } = render(await galleries.lookup(ref), ctx.chat)
			await ctx.reply(text, options)
		} catch (error) {
			if (!(error instanceof SourceError)) throw error
			await ctx.reply(ref.id + ': ' + problem(error))
		}
	}
}
