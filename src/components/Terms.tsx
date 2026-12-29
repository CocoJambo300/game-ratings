import { PLUS_LIMITS, PLUS_STARS } from '../domain/access';

/** Same terms as in the bot's /terms (supabase/functions/bot/logic.ts). */
export function Terms() {
  return (
    <details className="privacy terms">
      <summary>Условия покупок</summary>
      <p>
        Звёздами Telegram можно поддержать автора или создать ещё одну группу. Платёж разовый: подписки и автоматических
        списаний нет.
      </p>
      <p>
        Когда группа наберёт {PLUS_STARS} звёзд, её лимиты вырастут до {PLUS_LIMITS.games} записей и {PLUS_LIMITS.covers}{' '}
        загруженных обложек. У новой платной группы они такие сразу.
      </p>
      <p>
        Лимиты принадлежат группе, а не человеку, и действуют, пока работает приложение. Если удалить группу, они пропадут
        вместе с ней. После возврата звёзд лимиты снова станут обычными, записи останутся.
      </p>
      <p>Вопрос об оплате или возврате: команда /paysupport в чате с ботом.</p>
    </details>
  );
}
