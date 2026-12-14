// lib/members.js — pure allow-list logic (no SDK imports, so it is unit-tested locally).

/** True when the member list is filled in: exactly two distinct non-zero ids and names. */
export function isConfigured(members) {
  return (
    Array.isArray(members) &&
    members.length === 2 &&
    members.every((m) => Number.isSafeInteger(m.id) && m.id !== 0 && typeof m.name === 'string' && m.name.trim() !== '') &&
    members[0].id !== members[1].id
  );
}

/**
 * Returns { me, partner } for an allowed user id, or null for anyone else.
 * Assumes isConfigured(members).
 */
export function sessionFor(members, userId) {
  const me = members.find((m) => m.id === userId);
  if (!me) return null;
  const partner = members.find((m) => m.id !== userId);
  return { me: { id: me.id, name: me.name }, partner: { id: partner.id, name: partner.name } };
}
