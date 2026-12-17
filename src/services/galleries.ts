import type { Store } from '../db/store.js'
import { galleryKey } from '../models/gallery.js'
import { SourceError, type Gallery, type GalleryRef, type Provider, type Source } from '../sources/index.js'

export function makeGalleries(store: Store, sources: Record<Provider, Source>, source: Provider) {
	const pending = new Map<string, Promise<Gallery>>()

	async function lookup(ref: GalleryRef, requireImages = false) {
		const cached = store.get(ref)
		if (cached && (!requireImages || cached.images.length === cached.pages)) return cached
		const key = galleryKey(ref)
		const existing = pending.get(key)
		if (existing) return existing
		const fetch = sources[ref.source].doujin(ref.id)
		pending.set(key, fetch)
		try {
			const gallery = await fetch
			store.save(gallery)
			return gallery
		} finally {
			pending.delete(key)
		}
	}

	async function random(userId: string) {
		const { random_locally, can_repeat_in_random: repeats } = store.settings(userId)
		if (random_locally) {
			const gallery = store.local(source, repeats ? undefined : userId)
			if (!gallery) throw new SourceError('exhausted')
			store.remember(userId, gallery, repeats)
			return gallery
		}
		for (let attempt = 0; attempt < 3; attempt++) {
			const gallery = await sources[source].random()
			store.save(gallery)
			if (store.remember(userId, gallery, repeats)) return gallery
		}
		throw new SourceError('exhausted')
	}

	return { source, lookup, random, search: sources[source].search.bind(sources[source]) }
}

export type Galleries = ReturnType<typeof makeGalleries>
