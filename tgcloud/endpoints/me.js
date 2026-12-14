// endpoints/me.js — who is calling and who the partner is.
// → { me: { id, name }, partner: { id, name } }

import { requireMember } from '../lib/auth.js';

export default async function (_input, ctx) {
  return requireMember(ctx);
}
