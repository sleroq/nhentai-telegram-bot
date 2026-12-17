import { Composer, InputFile } from 'grammy'
import { parseRef } from '../../models/gallery.js'
import { ArchiveError, buildZip } from '../../services/archive.js'
import type { Galleries } from '../../services/galleries.js'

export default function zip(galleries: Galleries) {
	const composer = new Composer()
	let busy = false
	composer.command('zip', async ctx => {
		const ref = parseRef(ctx.match.trim(), galleries.source)
		if (!ref) return ctx.reply('Usage: /zip <id or gallery link>')
		if (busy) return ctx.reply('Another ZIP is in progress. Try again shortly.')
		busy = true
		try {
			await ctx.replyWithChatAction('upload_document')
			const gallery = await galleries.lookup(ref, true)
			const bytes = await buildZip(gallery)
			await ctx.replyWithDocument(new InputFile(bytes, ref.source + '-' + ref.id + '.zip'))
		} catch (error) {
			if (error instanceof ArchiveError) return ctx.reply(error.message)
			throw error
		} finally {
			busy = false
		}
	})
	return composer
}
