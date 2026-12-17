import { expect, test } from 'bun:test'
import NHentai from './nhentai.js'

test('v2 random resolves an ID to a gallery, preserving page order and CDN roles', async () => {
	const source = new NHentai('fixture', async (url, options) => {
		expect(new Headers(options?.headers).get('authorization')).toBe('Key fixture')
		if (url.endsWith('/random')) return Response.json({ id: 7 })
		expect(url).toBe('https://nhentai.net/api/v2/galleries/7')
		return Response.json({
			id: 7, title: { pretty: 'Example', english: 'Example' },
			thumbnail: { path: '/galleries/71/thumb.webp' }, tags: [], num_pages: 2,
			pages: [2, 1].map(number => ({ number, path: '/galleries/71/' + number + '.jpg' })),
		})
	})
	const gallery = await source.random()
	expect(gallery.images[0]).toBe('https://i1.nhentai.net/galleries/71/1.jpg')
	expect(gallery.thumbnail).toBe('https://t1.nhentai.net/galleries/71/thumb.webp')
})

test('v2 search uses list fields and page count, not detail fields', async () => {
	const source = new NHentai('fixture', async url => {
		expect(url).toEndWith('/search?query=a%26b&page=2&sort=popular')
		return Response.json({ num_pages: 3, result: [
			{ id: 42, english_title: 'Demo', thumbnail: '/galleries/13/thumb.jpg' },
		] })
	})
	const page = await source.search('a&b', 2, 'popular')
	expect(page.hasNext).toBe(true)
	expect(page.results[0]?.id).toBe('42')
})
