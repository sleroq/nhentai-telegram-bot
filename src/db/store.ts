import { and, desc, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { galleryKey } from '../models/gallery.js'
import type { Gallery, GalleryRef, Provider } from '../sources/index.js'
import type { BotDatabase } from './client.js'
import { mangaTable, userFavoritesTable, userHistoryTable, userSearchOpensTable, usersTable } from './schema.js'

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

	function userGalleryKey(userId: string, ref: GalleryRef) {
		const mangaId = ref.source === 'ehentai' ? rowFor(ref)?.id ?? galleryKey(ref) : galleryKey(ref)
		return { userId, mangaId }
	}

	function favoriteMatch(key: { userId: string, mangaId: string }) {
		return and(eq(userFavoritesTable.userId, key.userId), eq(userFavoritesTable.mangaId, key.mangaId))
	}

	function galleryList(table: typeof userFavoritesTable | typeof userSearchOpensTable, userId: string, offset: number, limit: number) {
		const order = 'createdAt' in table ? table.createdAt : table.id
		return db.select({ key: mangaTable.id, title: mangaTable.title, thumbnail: mangaTable.thumbnail }).from(table)
			.innerJoin(mangaTable, eq(mangaTable.id, table.mangaId))
			.where(eq(table.userId, userId))
			.orderBy(desc(order), desc(table.mangaId))
			.limit(limit).offset(offset).all()
			.map(({ key, title, thumbnail }) => ({
				source: key.startsWith('nhentai.net_') ? 'nhentai' as const : 'ehentai' as const,
				id: key.split('_')[1]!, title, thumbnail,
			}))
	}

	return {
		isFavorite(userId: string, ref: GalleryRef) {
			return !!db.select().from(userFavoritesTable).where(favoriteMatch(userGalleryKey(userId, ref))).get()
		},
		setFavorite(userId: string, ref: GalleryRef, saved: boolean) {
			const key = userGalleryKey(userId, ref)
			if (saved) {
				ensureUser(userId)
				db.insert(userFavoritesTable).values({ ...key, createdAt: now() }).onConflictDoNothing().run()
			} else {
				db.delete(userFavoritesTable).where(favoriteMatch(key)).run()
			}
		},
		favorites(userId: string, offset: number, limit: number) {
			return galleryList(userFavoritesTable, userId, offset, limit)
		},
		recordSearchOpen(userId: string, ref: GalleryRef) {
			ensureUser(userId)
			// Use the new sequence number on reopens so recent selections sort first.
			db.insert(userSearchOpensTable).values(userGalleryKey(userId, ref)).onConflictDoUpdate({
				target: [userSearchOpensTable.userId, userSearchOpensTable.mangaId], set: { id: sql`excluded.id` },
			}).run()
		},
		searchHistory(userId: string, offset: number, limit: number) {
			return galleryList(userSearchOpensTable, userId, offset, limit)
		},
		clearSearchHistory(userId: string) {
			db.delete(userSearchOpensTable).where(eq(userSearchOpensTable.userId, userId)).run()
		},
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
