import { tg } from '../telegram/webapp';

/** Shown when Telegram's data is missing or too old (new people see Welcome). */
export function NoAccess() {
  // initDataUnsafe is fine here: it is only displayed, never trusted.
  const userId = tg?.initDataUnsafe.user?.id;
  return (
    <div className="center-state full-height">
      <div className="state-icon">🔒</div>
      <p className="state-title">Нет доступа</p>
      <p className="hint">Закройте приложение и откройте его заново из бота.</p>
      {userId !== undefined && (
        <p className="hint">
          Ваш Telegram ID: <code>{userId}</code>
        </p>
      )}
    </div>
  );
}
