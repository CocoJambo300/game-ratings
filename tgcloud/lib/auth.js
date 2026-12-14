// lib/auth.js — every endpoint starts with requireMember(ctx).

import { EndpointError } from 'sdk';
import { MEMBERS } from './config.js';
import { isConfigured, sessionFor } from './members.js';

/**
 * Checks that the caller (from the platform-verified init data) is one of the
 * two members. Returns { me, partner }; throws EndpointError otherwise.
 */
export function requireMember(ctx) {
  if (!isConfigured(MEMBERS)) {
    throw new EndpointError('Сервер не настроен: заполните MEMBERS в tgcloud/lib/config.js', {
      code: 'NOT_CONFIGURED',
    });
  }
  const userId = ctx && ctx.initData && ctx.initData.user ? ctx.initData.user.id : undefined;
  const session = sessionFor(MEMBERS, userId);
  if (!session) throw new EndpointError('Нет доступа', { code: 'FORBIDDEN' });
  return session;
}

/** Turns a validation result into an EndpointError. */
export function rejectInvalid(errors) {
  const messages = Object.values(errors);
  if (messages.length > 0) {
    throw new EndpointError(messages.join('; '), { code: 'VALIDATION', fields: errors });
  }
}
