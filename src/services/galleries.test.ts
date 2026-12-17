import { expect, test } from 'bun:test'
import { makeRenderer } from '../bot/render.js'
import { openDatabase } from '../db/client.js'
import { mangaTable } from '../db/schema.js'
import { makeStore } from '../db/store.js'
import { parseRef } from '../models/gallery.js'
import type { Gallery, Source } from '../sources/index.js'
import { makeGalleries } from './galleries.js'

test('legacy cache and the default provider never share IDs, history, favorites or preview hashes', async () => {
	const db = openDatabase(':memory:')
	try {
		db.insert(mangaTable).values({
			id: 'ehentai.io_42', title: 'Legacy', description: '<invalid>', previewTelegraphUrl: 'obsolete',
			thumbnail: '', tags: '[]', pages: 1, createdAt: 0, updatedAt: 0,
		}).run()
		const store = makeStore(db)
		let calls = 0
		const provider: Source = {
			async doujin(id): Promise<Gallery> {
				calls++
				return {
					id, source: 'nhentai', title: 'A & B', pages: 1, thumbnail: '', images: [],
					tags: [], artists: [], characters: [], categories: [],
				}
			},
			async random() { throw new Error('Expected local lookup') },
			async search() { throw new Error('Unexpected search') },
		}
		const galleries = makeGalleries(store, { nhentai: provider, ehentai: provider }, 'nhentai')
		const render = makeRenderer({ nhentai: 'nh-hash', ehentai: '' }, store)

		const old = await galleries.lookup(parseRef('https://ehentai.to/g/42/', galleries.source)!)
		expect(render(old).text).toContain('https://ehentai.to/g/42/')
		expect(render(old).text).not.toContain('t.me/iv')
		const ref = parseRef('42', galleries.source)!
		const [fresh] = await Promise.all([galleries.lookup(ref), galleries.lookup(ref)])
		expect(calls).toBe(1)
		expect(render(fresh).text).toContain('rhash=nh-hash')
		expect(render(fresh).text).toContain('A &amp; B')

		const chat = { type: 'private' as const, id: 1, first_name: 'Test' }
		store.setFavorite('1', old, true)
		store.setFavorite('1', old, true)
		expect(store.favorites('1', 0, 8)).toEqual([{ source: 'ehentai', id: '42', title: 'Legacy', thumbnail: '' }])
		expect(store.favorites('2', 0, 8)).toEqual([])
		expect(render(old, chat).options.reply_markup.inline_keyboard.at(-1)).toMatchObject([
			{ text: 'Original' }, { text: '❤️', callback_data: 'fav:remove:ehentai:42' },
		])
		expect(render(old).options.reply_markup.inline_keyboard.at(-1)?.[1]).toEqual({ text: '🤍', callback_data: 'fav:toggle:ehentai:42' })
		expect(render(fresh, chat).options.reply_markup.inline_keyboard.at(-1)?.[1]).toEqual({ text: '🤍', callback_data: 'fav:add:nhentai:42' })
		store.setFavorite('1', fresh, true)
		expect(store.favorites('1', 1, 1)).toHaveLength(1)
		store.setFavorite('1', old, false)
		expect(store.isFavorite('1', old)).toBe(false)
		expect(store.isFavorite('1', fresh)).toBe(true)

		store.saveSettings('1', { ...store.settings('1'), random_locally: true, can_repeat_in_random: false })
		expect(await galleries.random('1')).toEqual(fresh)
		await expect(galleries.random('1')).rejects.toThrow('exhausted')
	} finally {
		db.$client.close()
	}
})
