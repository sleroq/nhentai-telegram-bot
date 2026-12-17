import { Composer, InlineKeyboard } from 'grammy'
import type { Provider } from '../../sources/index.js'

const donation = 'Monero: 85DLifC32dN3cYSBjF8ShgSYn6KD7WPAoSXEATyEVnQZW5mFxJDnMNacBvJ1qLHgVxjKQUXikb7cU4WXzp1Zc4gwMWDgMB8'

export default function help(source: Provider) {
	const composer = new Composer()
	composer.command(['start', 'help'], ctx => ctx.reply([
		'Gallery search · ' + source,
		'Send up to 20 IDs or gallery links, separated by spaces or commas.',
		'/id <id or link> — gallery details',
		'/rand — random gallery',
		'/favorites — galleries you saved with 🤍 (private chat)',
		'/zip <id or link> — download pages (max 49 MB)',
		'/settings — search, clear history and random preferences',
		'/help — show commands',
		'',
		'Inline search: @' + ctx.me.username + ' <query>',
		'Leave it empty for favorites and recent results, or use /f for favorites and /h for search history.',
		...(ctx.match === '' && ctx.msg.text.startsWith('/help') ? ['', 'Donations', donation] : []),
	].join('\n'), {
		reply_markup: new InlineKeyboard().switchInlineCurrent('Search', '').url('GitHub', 'https://github.com/sleroq/nhentai-telegram-bot'),
	}))
	return composer
}
