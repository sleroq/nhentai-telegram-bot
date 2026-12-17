import { z } from 'zod'
import { version } from '../../package.json'
import { request } from './http.js'
import { SourceError, type Gallery, type Source, type Sort } from './index.js'

const idSchema = z.int().positive().transform(String)
const randomSchema = z.object({ id: idSchema })
const searchSchema = z.object({
	num_pages: z.int().nonnegative(),
	result: z.array(z.object({
		id: idSchema,
		english_title: z.string(),
		japanese_title: z.string().nullish(),
		thumbnail: z.string().min(1),
		blacklisted: z.boolean().optional(),
	})),
})
const detailSchema = z.object({
	id: idSchema,
	title: z.object({ pretty: z.string(), english: z.string(), japanese: z.string().nullish() }),
	thumbnail: z.object({ path: z.string().min(1) }),
	num_pages: z.int().positive(),
	pages: z.array(z.object({ number: z.int().positive(), path: z.string().min(1) })).default([]),
	tags: z.array(z.object({ type: z.string(), name: z.string() })),
})

// Numbered origins from /api/v2/cdn. Never send the API key to media hosts.
export function isNhentaiImage(url: string) {
	return /^https:\/\/[it]\d*\.nhentai\.net\/galleries\//.test(url)
}

function media(path: string, kind: 't' | 'i') {
	const url = URL.parse(path, 'https://' + kind + '1.nhentai.net/')
	if (!url || !isNhentaiImage(url.href)) throw new SourceError('invalid')
	url.pathname = url.pathname.replace(/(\.webp){2,}$/i, '.webp')
	return url.href
}

export default class NHentai implements Source {
	constructor(private readonly apiKey: string, private readonly get = request) {}

	private async read<T>(path: string, schema: z.ZodType<T>): Promise<T> {
		if (!this.apiKey) throw new SourceError('auth')
		const response = await this.get('https://nhentai.net/api/v2/' + path, {
			redirect: 'error',
			headers: {
				Authorization: 'Key ' + this.apiKey,
				'User-Agent': 'nhentai-telegram-bot/' + version + ' (https://github.com/sleroq/nhentai-telegram-bot)',
			},
		})
		const result = schema.safeParse(await response.json().catch(() => null))
		if (!result.success) throw new SourceError('invalid')
		return result.data
	}

	async doujin(id: string): Promise<Gallery> {
		if (!/^[1-9]\d*$/.test(id)) throw new SourceError('invalid')
		const data = await this.read('galleries/' + id, detailSchema)
		if (data.id !== id) throw new SourceError('invalid')
		function names(type: string) {
			return data.tags.filter(tag => tag.type === type).map(tag => tag.name)
		}
		const pages = data.pages.sort((a, b) => a.number - b.number)
		const complete = pages.length === data.num_pages && pages.every((page, index) => page.number === index + 1)
		return {
			source: 'nhentai', id,
			title: data.title.pretty || data.title.english || data.title.japanese || id,
			thumbnail: media(data.thumbnail.path, 't'),
			pages: data.num_pages,
			images: complete ? pages.map(page => media(page.path, 'i')) : [],
			tags: names('tag'), artists: names('artist'), characters: names('character'), categories: names('category'),
		}
	}

	async random() {
		const { id } = await this.read('galleries/random', randomSchema)
		return this.doujin(id)
	}

	async search(query: string, page: number, sort: Sort) {
		const params = new URLSearchParams({ query, page: String(page), sort })
		const data = await this.read('search?' + params, searchSchema)
		return {
			hasNext: page < data.num_pages,
			results: data.result.filter(item => !item.blacklisted).map(item => ({
				source: 'nhentai' as const,
				id: item.id,
				title: item.english_title || item.japanese_title || item.id,
				thumbnail: media(item.thumbnail, 't'),
			})),
		}
	}
}
