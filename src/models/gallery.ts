import type { GalleryRef, Provider } from '../sources/index.js'

const domains = { nhentai: 'nhentai.net', ehentai: 'ehentai.to' }

export function galleryKey(ref: GalleryRef) {
	return domains[ref.source] + '_' + ref.id
}

export function galleryURL(ref: GalleryRef) {
	return 'https://' + domains[ref.source] + '/g/' + ref.id + '/'
}

export function parseRef(input: string, defaultSource: Provider): GalleryRef | undefined {
	const match = /^(?:(?:https?:\/\/)?(?:www\.)?(nhentai\.net|ehentai\.to|ehentai\.io)\/g\/)?([1-9]\d{0,9})(?:\/\d+)?\/?(?:[?#]\S*)?$/i.exec(input)
	if (!match?.[2]) return
	const domain = match[1]?.toLowerCase()
	const source = domain ? (domain === 'nhentai.net' ? 'nhentai' : 'ehentai') : defaultSource
	return { source, id: match[2] }
}
