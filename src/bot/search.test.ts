import { expect, test } from 'bun:test'
import { Api, Composer, Context } from 'grammy'
import type { InlineQueryResult, Update } from 'grammy/types'
import { openDatabase } from '../db/client.js'
import { makeStore } from '../db/store.js'
import { makeGalleries } from '../services/galleries.js'
import type { Gallery, Source } from '../sources/index.js'
import settings from './cmds/settings.js'
import { makeRenderer } from './render.js'
import search from './search.js'

test('inline selections populate personal history, cleared only after confirmation', async () => {
	const db = openDatabase(':memory:')
	try {
		const store = makeStore(db)
		const provider: Source = {
			async doujin(id): Promise<Gallery> {
				return {
					source: 'nhentai', id, title: 'Result ' + id, thumbnail: 'https://example.org/cover.jpg',
					pages: 1, images: [], artists: [], categories: [], characters: [], tags: [],
				}
			},
			async search() { return { results: [{ source: 'nhentai', id: '1', title: 'Result 1', thumbnail: '' }], hasNext: false } },
			async random() { throw new Error('Unexpected random') },
		}
		const galleries = makeGalleries(store, { nhentai: provider, ehentai: provider }, 'nhentai')
		const bot = new Composer(search(galleries, store, makeRenderer({ nhentai: '', ehentai: '' }, store)), settings(store))
		const api = new Api('test')
		const from = { id: 1, first_name: 'Test', is_bot: false }
		const me: Context['me'] = {
			id: 99, first_name: 'Bot', is_bot: true, username: 'testbot', supports_inline_queries: true,
			can_join_groups: true, can_read_all_group_messages: false, supports_guest_queries: false, supports_join_request_queries: false,
			needs_inline_query_location: false, can_connect_to_business: false, has_main_web_app: false,
			has_topics_enabled: false, allows_users_to_create_topics: false, has_topic_sidebar: false, can_manage_bots: false,
		}
		let answer: { results: readonly InlineQueryResult[], next_offset?: string }
		let lastEdit = ''
		api.answerInlineQuery = async (_, results, options) => {
			expect(options?.is_personal).toBe(true)
			answer = { results, next_offset: options?.next_offset }
			return true
		}
		api.answerCallbackQuery = async () => true
		api.editMessageText = async (_, __, text) => {
			lastEdit = String(text)
			return true
		}
		function send(update: Update) {
			return bot.middleware()(new Context(update, api, me), async () => {})
		}
		async function query(query: string, offset = '', id = 1) {
			await send({ update_id: 1, inline_query: { id: 'a', query, offset, from: { ...from, id } } })
			return answer
		}
		function choose(result_id: string, id = 1) {
			return send({ update_id: 2, chosen_inline_result: { result_id, query: '', from: { ...from, id } } })
		}
		function click(action: string) {
			return send({ update_id: 3, callback_query: {
				id: 'b', from, chat_instance: 'private', data: 'settings:' + action,
				message: { chat: { ...from, type: 'private' }, message_id: 1, date: 1 },
			} })
		}

		const first = (await query('test')).results[0]!
		const second = (await query('2')).results[0]!
		expect((await query('')).results).toEqual([])
		await choose(first.id)
		await choose(second.id)
		await choose(first.id)
		expect((await query('/h')).results).toMatchObject([{ title: 'Result 1' }, { title: 'Result 2' }])
		expect((await query('', '', 2)).results).toEqual([])
		await choose(second.id, 2)
		const favorite = await provider.doujin('2')
		store.setFavorite('1', favorite, true)
		store.remember('1', favorite, false)
		expect((await query('/f')).results).toMatchObject([{ title: 'Result 2' }])
		const mixed = (await query('')).results
		expect(mixed).toMatchObject([
			{ title: '❤️ Your Favorites' }, { title: 'Result 2' },
			{ title: 'Search History' }, { title: 'Result 1' }, { title: 'Result 2' },
		])
		expect(new Set(mixed.map(item => item.id)).size).toBe(mixed.length)
		for (let i = 3; i <= 50; i++) {
			const gallery = await provider.doujin(String(i))
			store.save(gallery)
			store.setFavorite('1', gallery, true)
		}
		const page = await query('')
		expect(page.results).toHaveLength(50)
		expect((await query('', page.next_offset)).results).toEqual(mixed.slice(2))

		await click('clear_history')
		expect(lastEdit).toContain('Clear your search history?')
		await click('cancel_clear')
		expect(lastEdit).toContain('Settings')
		expect((await query('/h')).results).toHaveLength(2)
		await click('clear_history')
		await click('confirm_clear')
		expect(lastEdit).toContain('Settings')
		expect((await query('/h')).results).toEqual([])
		expect((await query('/h', '', 2)).results).toHaveLength(1)
		expect(store.isFavorite('1', favorite)).toBe(true)
		expect(store.remember('1', favorite, false)).toBeFalsy()
	} finally {
		db.$client.close()
	}
})
