import { Zip, ZipPassThrough } from 'fflate'
import { isEhentaiImage } from '../sources/ehentai.to.js'
import { SourceError, type Gallery } from '../sources/index.js'
import { isNhentaiImage } from '../sources/nhentai.js'
import { request } from '../sources/http.js'

const limit = 49_000_000
const types = new Map([
	['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/gif', 'gif'],
	['image/webp', 'webp'], ['image/avif', 'avif'],
])

export class ArchiveError extends Error {}

export async function buildZip(gallery: Gallery) {
	if (!gallery.pages || gallery.images.length !== gallery.pages) {
		throw new ArchiveError('Not all pages are available. No ZIP was sent.')
	}
	const allowed = gallery.source === 'nhentai' ? isNhentaiImage : isEhentaiImage
	const chunks: Uint8Array[] = []
	let size = 0
	const zip = new Zip((error, chunk) => {
		if (error) throw error
		size += chunk.length
		if (size > limit) throw new ArchiveError('This ZIP exceeds the 49 MB limit.')
		chunks.push(chunk)
	})
	const deadline = Date.now() + 120000
	for (const [index, url] of gallery.images.entries()) {
		if (!allowed(url)) throw new SourceError('invalid')
		const remaining = deadline - Date.now()
		if (remaining <= 0) throw new ArchiveError('ZIP download timed out.')
		const response = await request(url, { redirect: 'error' }, Math.min(15000, remaining))
		const ext = types.get(response.headers.get('content-type')?.split(';')[0] ?? '')
		if (!ext || !response.body) {
			await response.body?.cancel()
			throw new SourceError('invalid')
		}
		const file = new ZipPassThrough(String(index + 1).padStart(4, '0') + '.' + ext)
		zip.add(file)
		let bytes = 0
		for await (const chunk of response.body) {
			bytes += chunk.length
			file.push(chunk)
		}
		if (!bytes) throw new SourceError('invalid')
		file.push(new Uint8Array(), true)
	}
	zip.end()
	return Buffer.concat(chunks, size)
}
