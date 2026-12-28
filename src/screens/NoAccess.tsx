import { tg } from '../telegram/webapp';

/** Shown to anyone who is not on the allow-list. */
export function NoAccess() {
  // initDataUnsafe is fine here: it is only displayed, never trusted.
  const userId = tg?.initDataUnsafe.user?.id;
  return (
    <div className="center-state full-height">
      <div className="state-icon">🔒</div>
      <p className="state-title">Нет доступа</p>
      <p className="hint">Это личный список игр и кино двух человек.</p>
      {userId !== undefined && (
        <p className="hint">
          Ваш Telegram ID: <code>{userId}</code>
        </p>
      )}
    </div>
  );
}
