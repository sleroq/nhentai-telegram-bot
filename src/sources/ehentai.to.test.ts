import { afterEach, expect, spyOn, test } from 'bun:test'
import EHentai, { isEhentaiImage } from './ehentai.to.js'

const source = new EHentai({ flaresolverrMaxTimeout: 1000 })
const gallery = `
<div class="gm-title-en">Example &amp; Title</div>
<table class="gm-meta-table"><tr><td>Length:</td><td>2 pages</td></tr></table>
<table class="gm-tags-table"><tr><td class="gm-tag-category">Artist:</td>
<td><a class="gm-tag">A B<span class="gm-tag-count">42</span></a></td></tr></table>
<div class="gm-thumb-grid">
	<img src="data:image/png;base64," data-src="//i.ehentai.to/media/1t.webp?v=2">
	<img src="/media/2t.jpeg">
</div>`

function offline(body: string, url?: string) {
	const response = new Response(body)
	if (url) Object.defineProperty(response, 'url', { value: url })
	return spyOn(globalThis, 'fetch').mockResolvedValue(response)
}

afterEach(() => {
	spyOn(globalThis, 'fetch').mockRestore()
})

test('random uses final URL and falls back to the first thumbnail without a cover', async () => {
	const fetch = offline(gallery, 'https://ehentai.to/g/42/')
	expect(await source.random()).toEqual({
		source: 'ehentai', id: '42', title: 'Example & Title', pages: 2,
		thumbnail: 'https://i.ehentai.to/media/1t.webp?v=2',
		images: ['https://i.ehentai.to/media/1.webp?v=2', 'https://ehentai.to/media/2.jpeg'],
		tags: [], artists: ['A B'], characters: [], categories: [],
	})
	expect(fetch).toHaveBeenCalledTimes(1)
})

test('legacy gallery preserves explicit cover and tag names', async () => {
	offline(`<div id="info"><h1>Title</h1><div>1 page</div></div>
		<div id="cover"><img src="/cover.jpg"></div>
		<div id="tags"><div class="tag-container">Tags: <span class="tags">
		<a><span class="name">summer</span><span class="count">2</span></a></span></div></div>
		<div id="thumbnail-container"><a class="gallerythumb"><img src="/1t.png"></a></div>`)
	expect(await source.doujin('42')).toMatchObject({
		thumbnail: 'https://ehentai.to/cover.jpg', tags: ['summer'], images: ['https://ehentai.to/1.png'],
	})
})

test('validates requested and redirected IDs', async () => {
	const fetch = offline(gallery, 'https://ehentai.to/g/12/')
	await expect(source.doujin('../42')).rejects.toThrow('invalid')
	expect(fetch).not.toHaveBeenCalled()
	await expect(source.doujin('42')).rejects.toThrow('invalid')
})

for (const [name, html] of Object.entries({
	incomplete: gallery.replace('2 pages', '3 pages'),
	duplicate: gallery.replace('2t.jpeg', '1t.jpeg'),
	foreign: gallery.replace('i.ehentai.to', 'i.ehentai.to.example'),
})) {
	test(`rejects ${name} page data`, async () => {
		offline(html)
		await expect(source.doujin('42')).rejects.toThrow('invalid')
	})
}

test('search tolerates missing covers and recognizes pagination', async () => {
	const fetch = offline(`<div class="gallery"><a class="cover" href="/g/42/">
		<div class="caption">Title</div></a></div><a class="next" href="?page=3">Next</a>`)
	expect(await source.search('a & b', 2, 'popular')).toEqual({
		results: [{ id: '42', title: 'Title', thumbnail: '', source: 'ehentai' }], hasNext: true,
	})
	expect(fetch.mock.calls[0]?.[0]).toBe('https://ehentai.to/search/?q=a+%26+b&page=2&sort=popular')
})

test('interstitial is not an empty search', async () => {
	offline('<title>Loading...</title>')
	await expect(source.search('example', 1, 'date')).rejects.toThrow('invalid')
})

test('FlareSolverr uses the solution URL for random', async () => {
	const fetch = offline(JSON.stringify({
		status: 'ok', solution: { status: 200, url: 'https://ehentai.to/g/123/', response: gallery },
	}))
	const solver = new EHentai({ flaresolverrUrl: 'http://localhost:8191/v1', flaresolverrMaxTimeout: 1000 })
	expect((await solver.random()).id).toBe('123')
	expect(fetch.mock.calls[0]?.[0]).toBe('http://localhost:8191/v1')
})

test('ZIP media requires exact HTTPS hosts', () => {
	expect(isEhentaiImage('https://cdn.ehentai.to/1.jpg')).toBe(true)
	for (const url of ['invalid', 'http://ehentai.to/1.jpg', 'https://i.ehentai.to.example/1.jpg',
		'https://other.ehentai.to/1.jpg', 'https://ehentai.to:9000/1.jpg', 'https://user@ehentai.to/1.jpg']) {
		expect(isEhentaiImage(url)).toBe(false)
	}
})
