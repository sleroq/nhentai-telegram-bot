import { load, type CheerioAPI } from 'cheerio'
import { z } from 'zod'
import { request } from './http.js'
import { SourceError, type Gallery, type SearchResult, type Sort, type Source } from './index.js'
import type { SourceRequestOptions } from './request-options.js'

const origin = 'https://ehentai.to'
const mediaHosts = new Set(['ehentai.to', 'i.ehentai.to', 't.ehentai.to', 'cdn.ehentai.to'])

export function isEhentaiImage(url: string): boolean {
	const parsed = URL.parse(url)
	return !!parsed && parsed.protocol === 'https:' && !parsed.username && !parsed.password
		&& !parsed.port && mediaHosts.has(parsed.hostname)
}

const solutionSchema = z.object({
	status: z.literal('ok'),
	solution: z.object({ status: z.number().int(), response: z.string(), url: z.string() }),
})

export default class EHentai implements Source {
	constructor(private readonly options: SourceRequestOptions) {}

	async doujin(id: string): Promise<Gallery> {
		if (!validId(id)) throw new SourceError('invalid')
		const { html, url } = await this.get(`${origin}/g/${id}/`)
		if (galleryId(url) !== id) throw new SourceError('invalid')
		return parseGallery(html, id)
	}

	async random(): Promise<Gallery> {
		const { html, url } = await this.get(`${origin}/random/`)
		return parseGallery(html, galleryId(url))
	}

	async search(query: string, page: number, sort: Sort): Promise<SearchResult> {
		if (!Number.isSafeInteger(page) || page < 1) throw new SourceError('invalid')
		const target = new URL('/search/', origin)
		target.searchParams.set('q', query)
		if (page > 1) target.searchParams.set('page', String(page))
		if (sort === 'popular') target.searchParams.set('sort', 'popular')
		const { html, url } = await this.get(target.href)
		if (!/^\/search\/?$/.test(url.pathname)) throw new SourceError('invalid')
		return parseSearch(html, url, page)
	}

	private async get(target: string) {
		const { flaresolverrUrl, flaresolverrProxyUrl, flaresolverrMaxTimeout } = this.options
		try {
			if (!flaresolverrUrl) {
				const response = await request(target)
				return { url: siteUrl(response.url || target), html: await response.text() }
			}
			const response = await request(flaresolverrUrl, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					cmd: 'request.get', url: target, maxTimeout: flaresolverrMaxTimeout,
					proxy: flaresolverrProxyUrl ? { url: flaresolverrProxyUrl } : undefined,
				}),
			}, flaresolverrMaxTimeout + 5000)
			const result = solutionSchema.safeParse(await response.json())
			if (!result.success) throw new SourceError('unavailable')
			const { status, url, response: html } = result.data.solution
			if (status === 404) throw new SourceError('missing')
			if (status === 429) throw new SourceError('limited')
			if (status === 401 || status === 403) throw new SourceError('auth')
			if (status !== 200) throw new SourceError('unavailable')
			return { url: siteUrl(url), html }
		} catch (error) {
			if (error instanceof SourceError) throw error
			throw new SourceError('unavailable')
		}
	}
}

function siteUrl(value: string, base?: URL): URL {
	const url = URL.parse(value, base?.href)
	if (!url || url.origin !== origin || url.protocol !== 'https:' || url.username || url.password) {
		throw new SourceError('invalid')
	}
	return url
}

function validId(id: string | undefined): id is string {
	return typeof id === 'string' && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id))
}

function galleryId(url: URL): string {
	const id = /^\/g\/(\d+)\/?$/.exec(url.pathname)?.[1]
	if (!validId(id)) throw new SourceError('invalid')
	return id
}

function imageUrl(attrs?: Record<string, string>): string {
	const value = [attrs?.['data-src'], attrs?.src].find(src => src?.trim() && !src.startsWith('data:'))
	if (!value) return ''
	const url = URL.parse(value, origin)
	return url && isEhentaiImage(url.href) ? url.href : ''
}

function parseGallery(html: string, id: string): Gallery {
	const $ = load(html)
	const title = $('.gm-title-en').first().text().trim() || $('#info h1').first().text().trim()
		|| $('.gm-title-jp, #info h2').first().text().trim()
	if (!title) throw new SourceError('invalid')

	const images: string[] = []
	let firstThumb = ''
	for (const node of $('.gm-thumb-grid img, #thumbnail-container a.gallerythumb img')) {
		const thumb = imageUrl(node.attribs)
		if (!thumb) throw new SourceError('invalid')
		firstThumb ||= thumb
		const url = new URL(thumb)
		const match = /\/(\d+)t?\.(jpe?g|png|gif|webp|avif)$/i.exec(url.pathname)
		if (!match || Number(match[1]) !== images.length + 1) throw new SourceError('invalid')
		url.pathname = url.pathname.replace(/t(?=\.[^.]+$)/i, '')
		images.push(url.href)
	}
	if (!images.length) throw new SourceError('invalid')
	validateLength($, images.length)
	const thumbnail = imageUrl($('.gm-cover-img, #cover img').first()[0]?.attribs) || firstThumb
	return { source: 'ehentai', id, title, thumbnail, pages: images.length, images, ...parseTags($) }
}

function validateLength($: CheerioAPI, pages: number) {
	for (const row of $('.gm-meta-table tr, #info > div, #tags .tag-container')) {
		const text = $(row).text().trim()
		const match = /^(?:length|pages?)\s*:\s*([\d,]+)(?:\s*pages?)?$/i.exec(text)
			|| /^([\d,]+)\s*pages?$/i.exec(text)
		if (match && Number(match[1]?.replaceAll(',', '')) !== pages) throw new SourceError('invalid')
	}
}

function parseTags($: CheerioAPI) {
	const fields: Pick<Gallery, 'tags' | 'artists' | 'characters' | 'categories'> = {
		tags: [], artists: [], characters: [], categories: [],
	}
	for (const node of $('.gm-tags-table tr, #tags .tag-container')) {
		const row = $(node)
		const label = row.find('.gm-tag-category').text() || row.contents().first().text()
		const key = label.trim().toLowerCase().replace(/\s*:$/, '').replace(/^category$/, 'categories')
			.replace(/^(tag|artist|character)$/, '$1s')
		if (key !== 'tags' && key !== 'artists' && key !== 'characters' && key !== 'categories') continue
		for (const tag of row.find('a.gm-tag, .tags > a')) {
			$(tag).find('.gm-tag-count, .count').remove()
			const name = $(tag).text().replace(/\s+/g, ' ').trim()
			if (name) fields[key].push(name)
		}
	}
	return fields
}

function parseSearch(html: string, url: URL, page: number): SearchResult {
	const $ = load(html)
	const results: SearchResult['results'] = []
	for (const node of $('.gallery')) {
		const card = $(node)
		const link = card.is('a') ? card : card.find('a.cover, a[href*="/g/"]').first()
		const id = galleryId(siteUrl(link.attr('href') || '', url))
		const img = card.find('img').first()
		const title = card.find('.caption').text().trim() || img.attr('alt')?.trim()
		if (!title) throw new SourceError('invalid')
		results.push({ source: 'ehentai', id, title, thumbnail: imageUrl(img[0]?.attribs) })
	}
	if (!results.length && !/\b(?:0 results|no (?:results|galleries)|nothing found)\b/i.test($('body').text())) {
		throw new SourceError('invalid')
	}
	const hasNext = $('a.next[href], a[rel="next"], .pagination a[href]').toArray().some(node => {
		const next = URL.parse(node.attribs.href || '', url.href)
		return next?.origin === origin && Number(next.searchParams.get('page')) === page + 1
	})
	return { results, hasNext }
}
