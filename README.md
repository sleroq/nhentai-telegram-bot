# Telegram gallery bot

Bun, grammY long polling and SQLite. Supports inline search, gallery IDs and links, random selection, per-user settings and ZIP downloads. Empty inline searches show personal favorites (/f) and recently selected results (/h). Clear search history in /settings without resetting /rand.

## Local development

Use Bun 1.4.5. Set the following in a local, untracked `.env` (Bun loads it automatically):

| Variable | Description |
|---|---|
| BOT_TOKEN | Required. Get a token from [BotFather](https://t.me/BotFather). Enable inline mode for search and set /setinlinefeedback to 100% for automatic details and search history. |
| NHENTAI_API_KEY | Required for the default [nhentai API v2](https://nhentai.net/api/v2/docs). Generate a key in [account settings](https://nhentai.net/user/settings#apikeys). Use the raw key, without the Key prefix. |
| DEFAULT_SOURCE | nhentai (default) or ehentai. Bare IDs, search and random use this provider; explicit gallery links keep their own provider. |
| SQLITE_PATH | Writable database, default ./data/bot.sqlite. Back up existing databases before first start; startup adds a metadata column. |
| NHENTAI_IV_HASH | Template hash for nhentai.net. Uses the bot’s template by default; set to an empty string to disable. |
| EHENTAI_IV_HASH | Template hash for ehentai.to. Defaults to the legacy hash; set to an empty string to disable. |

```bash
bun install --frozen-lockfile
bun run build    # type check; no compiled output
bun run lint
bun run test     # offline fixtures
bun run start    # run TypeScript directly
```

## Preview and source limitations

Instant View depends on Telegram fetching the original site and images. The files in `src/sources/*.iv` are template sources, not published templates. Validate each in the [Instant View editor](https://instantview.telegram.org/), then use the rhash from its share link. Updating a local file does not update Telegram. Check short and long galleries; bot-side API access does not guarantee crawler access. The Original button remains available independently.
