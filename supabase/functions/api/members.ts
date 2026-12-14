export interface Member {
  id: number;
  name: string;
}

export interface Session {
  me: Member;
  partner: Member;
}

/**
 * Parses the ALLOWED_USERS secret: "123456789:Имя,987654321:Имя".
 * Returns null unless it holds exactly two distinct members.
 */
export function parseAllowedUsers(raw: string | undefined | null): [Member, Member] | null {
  if (!raw) return null;
  const members: Member[] = [];
  for (const part of raw.split(',')) {
    const i = part.indexOf(':');
    if (i === -1) return null;
    const id = Number(part.slice(0, i).trim());
    const name = part.slice(i + 1).trim();
    if (!Number.isSafeInteger(id) || id <= 0 || !name) return null;
    members.push({ id, name });
  }
  if (members.length !== 2 || members[0].id === members[1].id) return null;
  return [members[0], members[1]];
}

export function sessionFor(members: [Member, Member], userId: number): Session | null {
  const me = members.find((m) => m.id === userId);
  if (!me) return null;
  const partner = members.find((m) => m.id !== userId)!;
  return { me: { ...me }, partner: { ...partner } };
}
