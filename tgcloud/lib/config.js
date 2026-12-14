// lib/config.js — the ONLY place with the people and ids this app depends on.
// None of these values are secret (the bot token never appears in code: the
// platform's `api` uses it for us).

/**
 * The two members of the shared list: Telegram user ids and display names.
 * How to find a user id: send any message to the bot — it replies with your id
 * (see handlers/message.js) — or open the Mini App: the "no access" screen shows it.
 */
export const MEMBERS = [
  { id: 0, name: 'Игрок 1' }, // TODO: your Telegram user id and name
  { id: 0, name: 'Игрок 2' }, // TODO: partner's Telegram user id and name
];

/**
 * Private service channel where uploaded covers are stored (the bot must be an
 * admin there). Channel ids look like -1001234567890. Used from stage 3.
 */
export const COVER_CHANNEL_ID = 0; // TODO
