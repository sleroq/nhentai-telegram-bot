import fs from 'node:fs'
import path from 'node:path'
import { Database } from 'bun:sqlite'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import * as schema from './schema.js'

export function openDatabase(sqlitePath: string) {
	if (sqlitePath !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(sqlitePath)), { recursive: true })
	const sqlite = new Database(sqlitePath, { create: true })
	sqlite.run('PRAGMA journal_mode = WAL')
	sqlite.run('PRAGMA foreign_keys = ON')
	sqlite.run('PRAGMA busy_timeout = 5000')
	sqlite.transaction(() => migrate(sqlite)).immediate()
	return drizzle({ client: sqlite, schema })
}

export type BotDatabase = ReturnType<typeof openDatabase>

function migrate(sqlite: Database) {
	sqlite.exec(`
		CREATE TABLE IF NOT EXISTS manga (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL,
			description TEXT NOT NULL,
			tags TEXT NOT NULL,
			pages INTEGER NOT NULL,
			thumbnail TEXT NOT NULL,
			preview_telegraph_url TEXT NOT NULL,
			created_at INTEGER NOT NULL,
			updated_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS users (
			id TEXT PRIMARY KEY,
			username TEXT,
			first_name TEXT,
			last_name TEXT,
			language_code TEXT,
			settings TEXT NOT NULL DEFAULT '{}',
			search_history TEXT NOT NULL DEFAULT '[]',
			created_at INTEGER NOT NULL,
			updated_at INTEGER NOT NULL
		);

		CREATE TABLE IF NOT EXISTS messages (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			chat_id TEXT NOT NULL,
			message_id INTEGER NOT NULL,
			current INTEGER,
			created_at INTEGER NOT NULL,
			updated_at INTEGER NOT NULL,
			UNIQUE(chat_id, message_id)
		);

		CREATE TABLE IF NOT EXISTS user_favorites (
			user_id TEXT NOT NULL,
			manga_id TEXT NOT NULL,
			created_at INTEGER NOT NULL,
			PRIMARY KEY (user_id, manga_id),
			FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
			FOREIGN KEY (manga_id) REFERENCES manga(id) ON DELETE CASCADE
		);

		CREATE TABLE IF NOT EXISTS user_history (
			user_id TEXT NOT NULL,
			manga_id TEXT NOT NULL,
			created_at INTEGER NOT NULL,
			PRIMARY KEY (user_id, manga_id),
			FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
			FOREIGN KEY (manga_id) REFERENCES manga(id) ON DELETE CASCADE
		);

		CREATE TABLE IF NOT EXISTS user_search_opens (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			manga_id TEXT NOT NULL REFERENCES manga(id) ON DELETE CASCADE,
			UNIQUE(user_id, manga_id)
		);

		CREATE TABLE IF NOT EXISTS user_search_history (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			user_id TEXT NOT NULL,
			query TEXT NOT NULL,
			created_at INTEGER NOT NULL,
			FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
		);

		CREATE TABLE IF NOT EXISTS message_history (
			chat_id TEXT NOT NULL,
			message_id INTEGER NOT NULL,
			manga_id TEXT NOT NULL,
			created_at INTEGER NOT NULL,
			PRIMARY KEY (chat_id, message_id, manga_id),
			FOREIGN KEY (chat_id, message_id) REFERENCES messages(chat_id, message_id) ON DELETE CASCADE,
			FOREIGN KEY (manga_id) REFERENCES manga(id) ON DELETE CASCADE
		);
	`)
	const version = sqlite.query<{ user_version: number }, []>('PRAGMA user_version').get()?.user_version
	if (version === 0) {
		sqlite.exec('ALTER TABLE manga ADD COLUMN metadata TEXT; PRAGMA user_version = 1;')
	} else if (version !== 1) {
		throw new Error('Unsupported SQLite schema version')
	}
}
