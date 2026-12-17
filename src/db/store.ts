import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { galleryKey } from '../models/gallery.js'
import type { Gallery, GalleryRef, Provider } from '../sources/index.js'
import type { BotDatabase } from './client.js'
import { mangaTable, userHistoryTable, usersTable } from './schema.js'

const settingsSchema = z.object({
	search_sorting: z.enum(['date', 'popular']).catch('date'),
	search_type: z.enum(['article', 'photo']).catch('article'),
	random_locally: z.boolean().catch(false),
	can_repeat_in_random: z.boolean().catch(true),
})
export type Settings = z.infer<typeof settingsSchema>
export const defaults = settingsSchema.parse({})
const list = z.array(z.string()).catch([])
const metadata = z.object({ images: list, artists: list, categories: list, characters: list })
function now() {
	return Math.floor(Date.now() / 1000)
}

function decode<T>(raw: string | null, schema: z.ZodType<T>): T {
	try {
		return schema.parse(JSON.parse(raw ?? '{}'))
	} catch {
		return schema.parse({})
	}
}

function fromRow(row: typeof mangaTable.$inferSelect, source: Provider): Gallery {
	return {
		source, id: row.id.split('_')[1]!, title: row.title, thumbnail: row.thumbnail,
		pages: row.pages, tags: decode(row.tags, list),
		...decode(row.metadata, metadata),
	}
}

export function makeStore(db: BotDatabase) {
	function ensureUser(id: string) {
		db.insert(usersTable).values({ id, createdAt: now(), updatedAt: now() }).onConflictDoNothing().run()
	}

	function rowFor(ref: GalleryRef) {
		function find(key: string) {
			return db.select().from(mangaTable).where(eq(mangaTable.id, key)).get()
		}
		return find(galleryKey(ref)) ?? (ref.source === 'ehentai' ? find('ehentai.io_' + ref.id) : undefined)
	}

	return {
		settings(id: string) {
			const row = db.select({ settings: usersTable.settings }).from(usersTable).where(eq(usersTable.id, id)).get()
			return decode(row?.settings ?? null, settingsSchema)
		},
		saveSettings(id: string, settings: Settings) {
			ensureUser(id)
			db.update(usersTable).set({ settings: JSON.stringify(settings), updatedAt: now() }).where(eq(usersTable.id, id)).run()
		},
		get(ref: GalleryRef) {
			const row = rowFor(ref)
			return row && fromRow(row, ref.source)
		},
		save(gallery: Gallery) {
			const { title, thumbnail, pages, tags, artists, characters, categories, images } = gallery
			const data = {
				title, thumbnail, pages, tags: JSON.stringify(tags), updatedAt: now(),
				metadata: JSON.stringify({ images, artists, categories, characters }),
			}
			// Update legacy keys in place to preserve foreign keys and historical HTML.
			const id = rowFor(gallery)?.id ?? galleryKey(gallery)
			db.insert(mangaTable).values({
				...data, id, description: '', previewTelegraphUrl: '', createdAt: now(),
			}).onConflictDoUpdate({ target: mangaTable.id, set: data }).run()
		},
		local(source: Provider, excludeUser?: string) {
			const eligible = source === 'nhentai'
				? sql`id GLOB 'nhentai.net_[0-9]*'`
				: sql`(id GLOB 'ehentai.to_[0-9]*' OR id GLOB 'ehentai.io_[0-9]*')`
			const unseen = excludeUser ? sql`AND id NOT IN (SELECT manga_id FROM user_history WHERE user_id = ${excludeUser})` : sql``
			const row = db.select().from(mangaTable).where(sql`id = (
				SELECT id FROM manga WHERE ${eligible} ${unseen} ORDER BY random() LIMIT 1
			)`).get()
			return row && fromRow(row, source)
		},
		remember(userId: string, gallery: Gallery, allowRepeat: boolean) {
			ensureUser(userId)
			const mangaId = rowFor(gallery)?.id ?? galleryKey(gallery)
			const inserted = db.insert(userHistoryTable).values({ userId, mangaId, createdAt: now() }).onConflictDoNothing().returning().get()
			return allowRepeat || !!inserted
		},
	}
}

export type Store = ReturnType<typeof makeStore>
