import { beforeEach, describe, expect, it } from 'vitest';
import { limitsOf, MAX_MEMBERS, type Group, type Groups } from '../../supabase/functions/_shared/groups.ts';
import { dispatch, type AccessDeps } from '../../supabase/functions/api/access.ts';
import type { Member } from '../../supabase/functions/api/members.ts';
import { createSupabaseRepo } from '../../supabase/functions/api/supabaseRepo.ts';
import { handleUpdate, type Update } from '../../supabase/functions/bot/logic.ts';

// ---------- fakes ----------

type Row = Record<string, any>;

/** The few supabase-js calls that supabaseRepo.ts makes, over plain arrays. */
class FakeDb {
  games: Row[] = [];
  ratings: Row[] = [];
  reactions: Row[] = [];
  files = new Set<string>();
  fileAge = 0;
  private nextId = 1;

  from(table: 'games' | 'ratings' | 'reactions') {
    const db = this;
    const filters: [string, unknown][] = [];
    const notNull: string[] = [];
    let op: 'select' | 'update' | 'delete' = 'select';
    let patch: Row = {};
    let head = false;
    const run = () => {
      const hit = db[table].filter((r) => filters.every(([k, v]) => r[k] === v) && notNull.every((k) => r[k] != null));
      if (op === 'update') hit.forEach((r) => Object.assign(r, patch));
      if (op === 'delete') db[table] = db[table].filter((r) => !hit.includes(r));
      const data = structuredClone(hit);
      if (table === 'games') data.forEach((g) => (g.ratings = structuredClone(
        db.ratings
          .filter((r) => r.game_id === g.id)
          .map((r) => ({ ...r, reactions: db.reactions.filter((x) => x.rating_id === r.id) })),
      )));
      return { data: head ? null : data, count: data.length, error: null };
    };
    const q: any = {
      select: (_c: string, o?: { head?: boolean }) => ((head = o?.head ?? false), q),
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      not: (k: string) => (notNull.push(k), q),
      update: (p: Row) => ((op = 'update'), (patch = p), q),
      delete: () => ((op = 'delete'), q),
      insert: (r: Row) => {
        const now = new Date().toISOString();
        const row = { ...r, id: db.nextId++, created_at: now, updated_at: now };
        db[table].push(row);
        filters.push(['id', row.id]);
        return q;
      },
      upsert: (r: Row) => {
        const parent = table === 'reactions' ? 'rating_id' : 'game_id';
        const old = db[table].find((x) => x[parent] === r[parent] && x.user_id === r.user_id);
        if (old) Object.assign(old, r);
        else db[table].push({ id: db.nextId++, ...r });
        return Promise.resolve({ error: null });
      },
      maybeSingle: async () => ({ data: run().data?.[0] ?? null, error: null }),
      single: async () => ({ data: run().data![0], error: null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
    };
    return q;
  }

  storage = {
    from: () => ({
      upload: async (p: string) => (this.files.add(p), { error: null }),
      list: async (dir: string) => ({
        data: [...this.files]
          .filter((f) => (dir ? f.startsWith(`${dir}/`) : !f.includes('/')))
          .map((f) => ({ id: f, name: f.split('/').pop()!, created_at: new Date(Date.now() - this.fileAge).toISOString() })),
        error: null,
      }),
      createSignedUrl: async (p: string) =>
        this.files.has(p) ? { data: { signedUrl: `signed:${p}` }, error: null } : { data: null, error: { message: 'Object not found' } },
      remove: async (ps: string[]) => (ps.forEach((p) => this.files.delete(p)), { data: ps, error: null }),
    }),
  };
}

/** Same rules as the SQL functions in the migration (those are checked on a real Postgres separately). */
class FakeGroups implements Groups {
  groups: Group[] = [{ id: 1, status: 'approved', home: true, inviteCode: 'c'.repeat(32), members: [], creatorId: 1, stars: 0, sections: ['games', 'cinema'] }];
  private next = 2;
  private codes = 0;
  private newCode() {
    return (++this.codes).toString(16).padStart(32, 'd');
  }
  async find(id: number) {
    return structuredClone(this.groups.find((g) => g.members.some((m) => m.id === id)) ?? null);
  }
  async ensureHome(members: [Member, Member]) {
    this.groups[0].members = structuredClone(members);
  }
  async setSections(id: number, sections: string[]) {
    this.groups.find((g) => g.id === id)!.sections = sections;
  }
  async create(user: Member, sections: string[]) {
    if (await this.find(user.id)) return null;
    const id = this.next++;
    this.groups.push({ id, status: 'approved', home: false, inviteCode: String(id).padStart(32, 'a'), members: [user], creatorId: user.id, stars: 0, sections });
    return id;
  }
  async rename(id: number, name: string) {
    this.groups.flatMap((g) => g.members).find((m) => m.id === id)!.name = name;
  }
  async stats() {
    return [];
  }
  async findByInvite(code: string) {
    return structuredClone(this.groups.find((g) => g.inviteCode === code) ?? null);
  }
  async join(code: string, user: Member) {
    const g = this.groups.find((x) => x.inviteCode === code);
    if (!g) return 'invalid' as const;
    if (g.members.some((m) => m.id === user.id)) return 'already' as const;
    if (await this.find(user.id)) return 'busy' as const;
    g.members.push(user);
    if (g.members.length === MAX_MEMBERS) g.inviteCode = null;
    return 'ok' as const;
  }
  async leave(id: number) {
    const g = this.groups.find((x) => x.members.some((m, i) => m.id === id && (!x.home || i > 1)));
    if (!g) return null;
    g.members = g.members.filter((m) => m.id !== id);
    if (g.members.length === 0) this.groups = this.groups.filter((x) => x !== g);
    else {
      g.inviteCode = this.newCode();
      g.creatorId = g.members[0].id; // they are kept in the order of joining
    }
    return { groupId: g.id, deleted: g.members.length === 0 };
  }
  async remove(creatorId: number, userId: number) {
    const g = this.groups.find((x) => x.creatorId === creatorId && creatorId !== userId && x.members.some((m) => m.id === userId));
    return g !== undefined && (await this.leave(userId)) !== null;
  }
  private charges = new Set<string>();
  async recordPayment(charge: string, userId: number, stars: number) {
    if (this.charges.has(charge)) return false;
    this.charges.add(charge);
    const g = this.groups.find((x) => x.members.some((m) => m.id === userId));
    if (g) g.stars += stars;
    return true;
  }
  async ping() {}
}

// ---------- a small world with the bot and the API ----------

const OWNERS: [Member, Member] = [
  { id: 1, name: 'Глеб' },
  { id: 2, name: 'Эвелина' },
];
const UUID_RE = /^[0-9a-f-]{36}\.jpg$/;
const game = { title: 'Hades', platform: 'PC', finishedAt: null, status: 'completed', hours: 5, coverUrl: null, coverFileId: null };

let db: FakeDb;
let groups: FakeGroups;
let sent: { method: string; body: Row }[];
let removed: number[];

const telegram = async (method: string, body: Row) => {
  sent.push({ method, body });
  return method === 'createInvoiceLink' ? 'https://t.me/$invoice' : {};
};
const api = (userId: number, action: string, input: Row = {}, username?: string) => {
  const deps: AccessDeps = {
    groups,
    repoFor: (g) => createSupabaseRepo(db as never, g, limitsOf(g)),
    owners: OWNERS,
    telegram,
    notify: (chat_id, text) => void sent.push({ method: 'notify', body: { chat_id, text } }),
    removeCovers: async (id) => void removed.push(id),
  };
  return dispatch(action, input, { id: userId, first_name: `Имя${userId}`, username }, deps) as Promise<any>;
};
const bot = (update: Update) => handleUpdate(update, { groups, telegram, webAppUrl: 'https://app.test', owners: OWNERS });
const say = (id: number, text: string) =>
  bot({ message: { message_id: 1, chat: { id, type: 'private' }, from: { id, first_name: `Имя${id}` }, text } });
const press = (id: number, data: string) =>
  bot({ callback_query: { id: 'q', from: { id, first_name: `Имя${id}` }, data, message: { message_id: 7, chat: { id, type: 'private' }, text: 'Заявка' } } });

/** Somebody opens the current invitation of `from`'s list. */
async function join(from: number, id: number): Promise<void> {
  const access = await api(from, 'access');
  const code = (access.link ?? access.invite).split('start=')[1];
  await say(id, `/start ${code}`);
  await press(id, `join:${code}`);
}

/** New list → invitation → partner joins. */
async function makeCouple(a: number, b: number): Promise<void> {
  await api(a, 'requestAccess');
  await join(a, b);
}

beforeEach(() => {
  db = new FakeDb();
  groups = new FakeGroups();
  sent = [];
  removed = [];
});

describe('access', () => {
  it('lets the original couple in without a request', async () => {
    expect(await api(2, 'access')).toEqual({
      status: 'ready',
      canLeave: false,
      removable: [],
      plus: true,
      stars: 0,
      limits: { games: 1000, covers: 500 },
      sections: ['games', 'cinema'],
      admin: false,
      invite: `https://t.me/ratings_GE_bot?start=${'c'.repeat(32)}`,
      session: { me: OWNERS[1], others: [OWNERS[0]], partner: OWNERS[0] },
    });
    await expect(api(2, 'leaveGroup')).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('new list → invitation → shared list, without anybody’s approval', async () => {
    expect(await api(10, 'access')).toEqual({ status: 'none' });
    const access = await api(10, 'requestAccess');
    expect(access.status).toBe('invite');
    // A second tap does not create another list.
    expect(await api(10, 'requestAccess')).toEqual(access);
    expect(groups.groups).toHaveLength(2);
    expect(sent).toEqual([]);

    const code = access.link.split('start=')[1];
    await say(11, `/start ${code}`);
    expect(sent.at(-1)!.body.reply_markup.inline_keyboard[0][0].callback_data).toBe(`join:${code}`);
    await press(11, `join:${code}`);
    expect(await api(11, 'access')).toMatchObject({ status: 'ready', canLeave: true, session: { me: { id: 11 }, others: [{ id: 10 }] } });
  });

  it('keeps the chosen categories for both and lets either change them', async () => {
    await expect(api(10, 'requestAccess', { sections: [] })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(api(10, 'requestAccess', { sections: ['books'] })).rejects.toMatchObject({ code: 'VALIDATION' });
    await api(10, 'requestAccess', { sections: ['cinema'] });
    await makeCouple(10, 11);
    expect(sent.some((s) => s.body.chat_id === 11 && s.body.text?.includes('с оценками: кино.'))).toBe(true);
    expect(await api(11, 'access')).toMatchObject({ sections: ['cinema'] });

    expect(await api(11, 'setSections', { sections: ['cinema', 'games', 'games'] })).toMatchObject({ sections: ['games', 'cinema'] });
    expect(await api(10, 'access')).toMatchObject({ sections: ['games', 'cinema'] });
    await expect(api(10, 'setSections', { sections: [] })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(api(12, 'setSections', { sections: ['games'] })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('calls people by username, follows its changes and keeps the names of the original couple', async () => {
    await makeCouple(10, 11);
    expect((await api(11, 'access')).session.others[0].name).toBe('Имя10'); // no username
    await api(10, 'access', {}, 'oleg');
    expect((await api(11, 'access')).session.others[0].name).toBe('@oleg');
    expect((await api(10, 'access', {}, 'oleg_new')).session.me.name).toBe('@oleg_new');

    await api(1, 'access', {}, 'someone');
    expect((await api(2, 'access', {}, 'other')).session).toMatchObject({ me: OWNERS[1], others: [OWNERS[0]] });
  });

  it('shows the statistics only to the owner of the app', async () => {
    expect(await api(1, 'adminStats')).toEqual([]);
    expect(await api(1, 'access')).toMatchObject({ admin: true });
    await makeCouple(10, 11);
    for (const id of [2, 10, 11, 99]) await expect(api(id, 'adminStats')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await api(10, 'access')).toMatchObject({ admin: false });
  });

  it('closes every list action until the couple is complete', async () => {
    const actions = ['me', 'listGames', 'createGame', 'updateGame', 'deleteGame', 'setMyRating', 'setReaction', 'uploadCover', 'getCoverUrl', 'supportLink'];
    const allClosed = async () => {
      for (const a of actions) await expect(api(10, a, { id: 1, gameId: 1, game })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    };
    await allClosed();
    await api(10, 'requestAccess');
    await allClosed();
  });
});

describe('groups of up to five', () => {
  it('lets in five people by the same link, and nobody else', async () => {
    await makeCouple(10, 11);
    const links = new Set<string>();
    for (const [from, id] of [[10, 12], [12, 13], [11, 14]]) {
      links.add((await api(from, 'access')).invite);
      sent.length = 0;
      await join(from, id);
    }
    expect(links.size).toBe(1);
    // Everyone who was already there hears about the fifth one.
    expect(sent.filter((s) => s.body.text?.startsWith('🎉')).map((s) => s.body.chat_id)).toEqual([10, 11, 12, 13]);

    const access = await api(14, 'access');
    expect(access.invite).toBeNull();
    expect(access.session.others.map((m: Member) => m.id)).toEqual([10, 11, 12, 13]);
    for (const link of links) await press(15, `join:${link.split('start=')[1]}`);
    expect(await api(15, 'access')).toEqual({ status: 'none' });

    // A free place brings a new link; the rest keep their list and are told.
    sent.length = 0;
    await api(12, 'leaveGroup');
    expect(sent.map((s) => s.body.chat_id)).toEqual([10, 11, 13, 14]);
    const { invite, session } = await api(10, 'access');
    expect(session.others).toHaveLength(3);
    expect(links.has(invite)).toBe(false);
    await join(10, 15);
    expect((await api(15, 'access')).status).toBe('ready');
  });

  it('gives the invitation in the chat with the bot, with a warning', async () => {
    const buttons = () => sent.at(-1)!.body.reply_markup.inline_keyboard.flat().map((b: Row) => b.callback_data ?? b.url ?? 'app');
    await say(10, 'привет');
    expect(buttons()).toEqual(['app']); // no list yet
    await press(10, 'invite');
    expect(sent.at(-1)).toMatchObject({ method: 'answerCallbackQuery', body: { text: expect.stringContaining('создайте список') } });

    await makeCouple(10, 11);
    await say(11, 'привет');
    expect(buttons()).toEqual(['app', 'invite']);
    await press(11, 'invite');
    const { invite } = await api(11, 'access');
    expect(sent.at(-1)!.body).toMatchObject({ chat_id: 11, text: expect.stringContaining(invite) });
    expect(sent.at(-1)!.body.text).toContain('Все, кто перейдёт по этой ссылке, станут участниками вашей группы. Будьте аккуратны.');
    expect(buttons()[0]).toContain(encodeURIComponent(invite));

    for (const id of [12, 13, 14]) await join(10, id);
    await say(10, 'привет');
    expect(buttons()).toEqual(['app']);
    await press(10, 'invite'); // an old button
    expect(sent.at(-1)).toMatchObject({ method: 'answerCallbackQuery', body: { text: expect.stringContaining('уже 5') } });
  });

  it('people invited by the original couple go by username and may leave, the couple may not', async () => {
    await api(1, 'access');
    await join(1, 30);
    expect(await api(30, 'access', {}, 'guest')).toMatchObject({ canLeave: true, admin: false, session: { me: { name: '@guest' }, others: OWNERS } });
    expect(await api(1, 'access', {}, 'someone')).toMatchObject({ canLeave: false, session: { me: OWNERS[0] } });
    await expect(api(1, 'leaveGroup')).rejects.toMatchObject({ code: 'VALIDATION' });
    expect(await api(30, 'leaveGroup')).toEqual({ status: 'none' });
    expect((await api(2, 'access')).session.others).toEqual([OWNERS[0]]);
  });

  it('only the creator removes members; the right passes on when they leave', async () => {
    await makeCouple(10, 11);
    await makeCouple(20, 21);
    for (const id of [12, 13]) await join(10, id);
    const { invite } = await api(10, 'access');
    expect((await api(10, 'access')).removable).toEqual([11, 12, 13]);
    expect((await api(11, 'access')).removable).toEqual([]);

    // Not the creator, a creator of another group, a stranger, oneself, nobody.
    for (const [who, whom] of [[11, 12], [11, 10], [20, 11], [99, 11], [10, 10], [10, 21], [10, undefined], [10, '11']])
      await expect(api(who as number, 'removeMember', { userId: whom })).rejects.toMatchObject({ code: 'VALIDATION' });

    sent.length = 0;
    const access = await api(10, 'removeMember', { userId: 12 });
    expect(access.session.others.map((m: Member) => m.id)).toEqual([11, 13]);
    expect(sent.map((s) => s.body.chat_id)).toEqual([12, 11, 13]);
    expect(await api(12, 'access')).toEqual({ status: 'none' });
    await expect(api(12, 'listGames')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    // The old link does not let them back in.
    await press(12, `join:${invite.split('start=')[1]}`);
    expect(await api(12, 'access')).toEqual({ status: 'none' });

    await api(10, 'leaveGroup');
    expect((await api(11, 'access')).removable).toEqual([13]);
    expect((await api(11, 'removeMember', { userId: 13 })).status).toBe('invite');
  });

  it('in the original list guests can be removed, the couple cannot', async () => {
    await api(1, 'access');
    await join(2, 30);
    expect((await api(1, 'access')).removable).toEqual([30]);
    expect((await api(2, 'access')).removable).toEqual([]);
    await expect(api(1, 'removeMember', { userId: 2 })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(api(2, 'removeMember', { userId: 30 })).rejects.toMatchObject({ code: 'VALIDATION' });
    expect((await api(1, 'removeMember', { userId: 30 })).session.others).toEqual([OWNERS[1]]);
  });

  it('stores reactions of several people', async () => {
    await makeCouple(10, 11);
    await join(10, 12);
    const { id } = await api(10, 'createGame', { game, myRating: { score: 9, comment: null } });
    await api(11, 'setReaction', { gameId: id, userId: 10, reaction: '🔥' });
    await api(12, 'setReaction', { gameId: id, userId: 10, reaction: '👍' });
    await api(11, 'setReaction', { gameId: id, userId: 10, reaction: null });
    expect((await api(10, 'listGames'))[0].ratings[0].reactions).toEqual([{ userId: 12, emoji: '👍' }]);
    await api(10, 'setMyRating', { gameId: id, rating: { score: null, comment: null } });
    expect(db.reactions).toEqual([]);
  });
});

describe('isolation between couples', () => {
  beforeEach(async () => {
    await api(1, 'access');
    await makeCouple(10, 11);
    await makeCouple(20, 21);
  });

  it('shows each couple only its own list', async () => {
    await api(1, 'createGame', { game: { ...game, title: 'Дом' } });
    await api(10, 'createGame', { game: { ...game, title: 'A' } });
    await api(20, 'createGame', { game: { ...game, title: 'B' } });
    const titles = async (id: number) => (await api(id, 'listGames')).map((g: Row) => g.title);
    expect(await titles(2)).toEqual(['Дом']);
    expect(await titles(11)).toEqual(['A']);
    expect(await titles(21)).toEqual(['B']);
  });

  it("cannot read or change another couple's record", async () => {
    const { id } = await api(10, 'createGame', { game, myRating: { score: 9, comment: 'секрет' } });
    const before = structuredClone([db.games, db.ratings]);
    for (const stranger of [1, 20]) {
      for (const [action, input] of [
        ['updateGame', { id, game: { ...game, title: 'взлом' } }],
        ['deleteGame', { id }],
        ['setMyRating', { gameId: id, rating: { score: 1, comment: null } }],
        ['setReaction', { gameId: id, reaction: '🔥' }],
      ] as const)
        await expect(api(stranger, action, input)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    expect([db.games, db.ratings]).toEqual(before);
  });

  it("cannot open or delete another couple's cover", async () => {
    const { fileId } = await api(10, 'uploadCover', { data: btoa('x'), mime: 'image/jpeg' });
    expect(fileId).toMatch(UUID_RE);
    expect([...db.files]).toEqual([`2/${fileId}`]);
    expect((await api(11, 'getCoverUrl', { fileId })).url).toBe(`signed:2/${fileId}`);
    await expect(api(20, 'getCoverUrl', { fileId })).rejects.toThrow();
    await expect(api(1, 'getCoverUrl', { fileId })).rejects.toThrow();
    await expect(api(1, 'getCoverUrl', { fileId: `2/${fileId}` })).rejects.toMatchObject({ code: 'VALIDATION' });

    // Attaching a foreign id and dropping it again must not remove the file.
    const { id } = await api(20, 'createGame', { game: { ...game, coverFileId: fileId } });
    await api(20, 'deleteGame', { id });
    expect(db.files.has(`2/${fileId}`)).toBe(true);
  });

  it('keeps the covers of the original couple where they were', async () => {
    const { fileId } = await api(1, 'uploadCover', { data: btoa('x'), mime: 'image/jpeg' });
    expect(db.files.has(fileId)).toBe(true);
  });

  it('notifies only the own partner', async () => {
    sent.length = 0;
    await api(10, 'createGame', { game });
    expect(sent.map((s) => s.body.chat_id)).toEqual([11]);
  });
});

describe('limits, leaving, support', () => {
  beforeEach(() => makeCouple(10, 11));

  const pay = (id: number, stars: number, charge: string) =>
    bot({
      message: {
        message_id: 1,
        chat: { id, type: 'private' },
        successful_payment: { total_amount: stars, telegram_payment_charge_id: charge },
      },
    });
  const fill = (games: number, covers: number) => {
    db.games = Array.from({ length: games }, (_, i) => ({ id: i + 1000, group_id: 2, cover_file_id: i < covers ? `${i}.jpg` : null }));
  };
  const cover = '0b6f2b5e-6f0a-4c38-9a55-2f1d2f1c0a11.jpg';
  const tooMany = { code: 'VALIDATION', message: expect.stringContaining('О приложении') };

  it('200 records for free, 1000 after 250 stars from the two of them', async () => {
    fill(199, 0);
    await api(10, 'createGame', { game });
    await expect(api(10, 'createGame', { game })).rejects.toMatchObject(tooMany);

    await pay(10, 100, 'a');
    await pay(10, 100, 'a'); // delivered twice, counted once
    await pay(11, 100, 'b');
    await expect(api(10, 'createGame', { game })).rejects.toMatchObject(tooMany);
    expect(await api(10, 'access')).toMatchObject({ plus: false, stars: 200 });
    await pay(11, 50, 'c');
    expect(sent.at(-2)!.body.text).toContain('Лимиты вашего списка выросли');
    expect(await api(10, 'access')).toMatchObject({ plus: true, stars: 250, limits: { games: 1000, covers: 500 } });
    await api(10, 'createGame', { game });

    fill(1000, 0);
    await expect(api(10, 'createGame', { game })).rejects.toMatchObject({ code: 'VALIDATION' });
  });

  it('100 uploaded covers for free, links are not limited', async () => {
    fill(150, 100);
    await expect(api(10, 'createGame', { game: { ...game, coverFileId: cover } })).rejects.toMatchObject(tooMany);
    await expect(api(10, 'updateGame', { id: 1120, game: { ...game, coverFileId: cover } })).rejects.toMatchObject(tooMany);
    await api(10, 'createGame', { game: { ...game, coverUrl: 'https://x.test/a.jpg' } });
    // Replacing an uploaded cover is allowed at the limit.
    db.games.forEach((g) => Object.assign(g, { kind: 'game', title: 'x', platform: 'PC', status: 'completed', created_at: 0, updated_at: 0 }));
    await api(10, 'updateGame', { id: 1000, game: { ...game, coverFileId: cover } });
  });

  it('files that were never saved do not eat up the room', async () => {
    fill(1, 1);
    for (let i = 0; i < 150; i++) db.files.add(`2/${i}.jpg`);
    db.files.add('3/other.jpg');
    const upload = () => api(10, 'uploadCover', { data: btoa('x'), mime: 'image/jpeg' });
    await expect(upload()).rejects.toMatchObject({ code: 'VALIDATION' });
    db.fileAge = 2 * 60 * 60 * 1000;
    await upload();
    // The used file and the other group's one are still there.
    expect(db.files.size).toBe(3);
    expect(db.files.has('2/0.jpg') && db.files.has('3/other.jpg')).toBe(true);
  });

  it('leaves the list to the partner, then deletes it with the last one', async () => {
    expect(await api(10, 'leaveGroup')).toEqual({ status: 'none' });
    expect(sent.at(-1)!.body.chat_id).toBe(11);
    expect(removed).toEqual([]);
    expect((await api(11, 'access')).status).toBe('invite');
    await api(11, 'leaveGroup');
    expect(removed).toEqual([2]);
    expect(await api(11, 'access')).toEqual({ status: 'none' });
  });

  it('takes support in Stars and only in the offered amounts', async () => {
    expect(await api(10, 'supportLink', { stars: 100 })).toEqual({ url: 'https://t.me/$invoice' });
    expect(sent.at(-1)!.body).toMatchObject({ currency: 'XTR', prices: [{ amount: 100 }] });
    await expect(api(10, 'supportLink', { stars: 1 })).rejects.toMatchObject({ code: 'VALIDATION' });

    await bot({ pre_checkout_query: { id: 'p', invoice_payload: 'support' } });
    expect(sent.at(-1)).toMatchObject({ method: 'answerPreCheckoutQuery', body: { ok: true } });
    await bot({
      message: {
        message_id: 1,
        chat: { id: 10, type: 'private' },
        successful_payment: { total_amount: 100, telegram_payment_charge_id: 'c' },
      },
    });
    expect(sent.slice(-2).map((s) => s.body.chat_id)).toEqual([10, 1]);
  });

  it('passes a payment question to the owner and greets everyone else', async () => {
    await say(10, '/paysupport верните звёзды');
    expect(sent.at(-2)!.body).toMatchObject({ chat_id: 1, text: expect.stringContaining('верните звёзды') });
    await say(10, 'привет');
    expect(sent.at(-1)!.body.reply_markup.inline_keyboard[0][0].web_app.url).toBe('https://app.test');
  });
});
