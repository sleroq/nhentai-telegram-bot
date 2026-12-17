import { Composer, InlineKeyboard } from 'grammy'
import { defaults, type Settings, type Store } from '../../db/store.js'

function menu(settings: Settings) {
	function check(active: boolean) {
		return active ? '✅ ' : ''
	}
	const keyboard = new InlineKeyboard()
	for (const sort of ['date', 'popular']) {
		keyboard.text(check(settings.search_sorting === sort) + sort, 'settings:sort_' + sort)
	}
	keyboard.row()
	for (const view of ['article', 'photo']) {
		keyboard.text(check(settings.search_type === view) + view, 'settings:type_' + view)
	}
	keyboard.row().text(check(settings.random_locally) + 'Random from cache only', 'settings:toggle_random_local')
		.row().text(check(settings.can_repeat_in_random) + 'Allow random repeats', 'settings:toggle_random_repeat')
		.row().text('Clear search history', 'settings:clear_history')
		.row().text('Reset defaults', 'settings:reset')
	return { reply_markup: keyboard }
}

const title = 'Settings · search, history and /rand'

export default function settings(store: Store) {
	const composer = new Composer()
	composer.command('settings', async ctx => {
		if (!ctx.from || ctx.chat.type !== 'private') return ctx.reply('Open /settings in private chat.')
		return ctx.reply(title, menu(store.settings(String(ctx.from.id))))
	})
	composer.callbackQuery(/^settings:(.+)$/, async ctx => {
		if (ctx.chat?.type !== 'private' || ctx.chat.id !== ctx.from.id) return ctx.answerCallbackQuery('Open /settings in private chat.')
		const id = String(ctx.from.id)
		const next = store.settings(id)
		const before = JSON.stringify(next)
		switch (ctx.match[1]) {
		case 'clear_history':
			await ctx.answerCallbackQuery()
			return ctx.editMessageText('Clear your search history? Favorites and /rand history will stay unchanged.', {
				reply_markup: new InlineKeyboard().text('Cancel', 'settings:cancel_clear').text('Yes, clear history', 'settings:confirm_clear'),
			})
		case 'confirm_clear':
			store.clearSearchHistory(id)
			await ctx.answerCallbackQuery('Search history cleared')
			return ctx.editMessageText(title, menu(next))
		case 'cancel_clear':
			await ctx.answerCallbackQuery()
			return ctx.editMessageText(title, menu(next))
		case 'sort_date': next.search_sorting = 'date'; break
		case 'sort_popular': next.search_sorting = 'popular'; break
		case 'type_article': next.search_type = 'article'; break
		case 'type_photo': next.search_type = 'photo'; break
		case 'toggle_random_local': next.random_locally = !next.random_locally; break
		case 'toggle_random_repeat': next.can_repeat_in_random = !next.can_repeat_in_random; break
		case 'reset': Object.assign(next, defaults); break
		default: return ctx.answerCallbackQuery('Unknown setting')
		}
		if (JSON.stringify(next) === before) return ctx.answerCallbackQuery('Already selected')
		store.saveSettings(id, next)
		await ctx.answerCallbackQuery('Saved')
		return ctx.editMessageText(title, menu(next))
	})
	return composer
}
