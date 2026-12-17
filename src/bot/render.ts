import { InlineKeyboard } from 'grammy'
import { galleryURL } from '../models/gallery.js'
import type { SourceError, GalleryRef, Gallery, Summary, Provider } from '../sources/index.js'

export function problem(error?: SourceError) {
	if (!error) return 'Could not complete the request. Please try again later.'
	return {
		missing: 'Gallery not found.',
		unavailable: 'Source temporarily unavailable. Try again later.',
		invalid: 'Unexpected response from the source.',
		auth: 'Source access denied. Please check the provider configuration.',
		limited: 'Too many requests. Please try again later.',
		exhausted: 'No eligible random gallery found. Check local mode and repeats in /settings.',
	}[error.kind]
}

function escape(text: string) {
	return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function previewURL(ref: GalleryRef, hash: string) {
	if (!hash) return
	const url = new URL('https://t.me/iv')
	url.searchParams.set('url', galleryURL(ref))
	url.searchParams.set('rhash', hash)
	return url.href
}

export function makeRenderer(hashes: Record<Provider, string>) {
	return (gallery: Summary | Gallery) => {
		const url = galleryURL(gallery)
		const preview = previewURL(gallery, hashes[gallery.source])
		const title = Array.from(gallery.title).slice(0, 256).join('') || gallery.id
		let text = '<a href="' + escape(preview ?? url) + '">' + escape(title) + '</a>'
		const keyboard = new InlineKeyboard()
		if ('pages' in gallery) {
			text += '\n<b>Pages:</b> ' + gallery.pages
			const fields = { Categories: gallery.categories, Artists: gallery.artists, Characters: gallery.characters, Tags: gallery.tags }
			for (const [label, names] of Object.entries(fields)) {
				if (names.length) text += '\n<b>' + label + ':</b> ' + escape(Array.from(names.join(', ')).slice(0, 350).join(''))
			}
			keyboard.switchInlineCurrent('Search', '').row()
		}
		keyboard.url('Original', url)
		return { text, options: { parse_mode: 'HTML' as const, reply_markup: keyboard } }
	}
}

export type Render = ReturnType<typeof makeRenderer>
