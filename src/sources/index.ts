export type Provider = 'ehentai' | 'nhentai'
export type Sort = 'popular' | 'date'
export interface GalleryRef {
	source: Provider
	id: string
}

export interface Summary extends GalleryRef {
	title: string
	thumbnail: string
}

export interface Gallery extends Summary {
	pages: number
	images: string[]
	tags: string[]
	artists: string[]
	characters: string[]
	categories: string[]
}

export interface SearchResult {
	results: Summary[]
	hasNext: boolean
}

export interface Source {
	doujin(id: string): Promise<Gallery>
	random(): Promise<Gallery>
	search(query: string, page: number, sort: Sort): Promise<SearchResult>
}

export class SourceError extends Error {
	constructor(readonly kind: 'missing' | 'unavailable' | 'invalid' | 'auth' | 'limited' | 'exhausted') {
		super(kind)
	}
}
