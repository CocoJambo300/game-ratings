import { useState } from 'react';
import { useRouter } from '../app/router';
import { useSession, useStore } from '../app/store';
import { AddMember } from '../components/AddMember';
import { FieldError, Section } from '../components/common';
import { GroupCards } from '../components/GroupCards';
import { NewGroup } from '../components/NewGroup';
import { Privacy } from '../components/Privacy';
import { Terms } from '../components/Terms';
import { SectionPicker } from '../components/SectionPicker';
import { Screen } from '../components/Screen';
import { errorMessage } from '../data/errors';
import { MAX_MEMBERS, PLUS_LIMITS, PLUS_STARS, SUPPORT_STARS, uploadedCovers } from '../domain/access';
import type { Section as SectionKey } from '../domain/sections';
import type { Member } from '../domain/types';
import { alertDialog, confirmDialog, haptic, payInvoice } from '../telegram/webapp';
import { RootTabs } from './RootTabs';

/** Behind the gear: the group and its members, the app itself, the owner's panel. */
export function Settings() {
  const { push } = useRouter();
  const { access, games, refreshAccess, setSections, leaveGroup, removeMember, createSupportLink } = useStore();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function support(stars: number) {
    setBusy(true);
    setError(null);
    try {
      const before = access?.stars ?? 0;
      if ((await payInvoice(await createSupportLink(stars))) !== 'paid') return;
      haptic.success();
      // The bot learns about the payment on its own, usually within a second or two.
      for (let i = 0; i < 5; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const fresh = await refreshAccess().catch(() => null);
        if (fresh && fresh.stars > before) return;
      }
    } catch (e) {
      haptic.error();
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function changeSections(sections: SectionKey[]) {
    setBusy(true);
    try {
      await setSections(sections);
    } catch (e) {
      haptic.error();
      await alertDialog(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(member: Member) {
    haptic.warning();
    const alone = session.others.length === 1;
    const ok = await confirmDialog(
      `Удалить ${member.name} из группы? Оценки, комментарии и реакции этого участника удалятся, записи останутся. Это нельзя отменить.${
        alone ? ' Вы останетесь в группе одни, и список откроется снова, только когда кто-нибудь присоединится.' : ''
      }`,
    );
    if (!ok) return;
    setBusy(true);
    try {
      await removeMember(member.id);
      haptic.success();
    } catch (e) {
      haptic.error();
      await alertDialog(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    haptic.warning();
    const ok = await confirmDialog(
      `Выйти из общего списка? Ваши оценки и комментарии удалятся, записи останутся остальным (${session.others.map((m) => m.name).join(', ')}).${access !== null && access.stars > 0 ? ' Оплаченные звёздами лимиты останутся группе.' : ''} Это нельзя отменить.`,
    );
    if (!ok) return;
    setBusy(true);
    try {
      await leaveGroup();
    } catch (e) {
      haptic.error();
      setBusy(false);
      await alertDialog(errorMessage(e));
    }
  }

  return (
    <Screen title={<RootTabs current="settings" />}>
      {access && <GroupCards groups={access.groups} current={access.groupId} />}
      {access && (
        <Section title={`Участники: ${session.others.length + 1} из ${MAX_MEMBERS}`}>
          <ul className="rank-list">
            {[session.me, ...session.others].map((m) => (
              <li key={m.id} className="member">
                <span>
                  {m.name}
                  {m.id === session.me.id && <span className="hint"> (вы)</span>}
                </span>
                {access.removable.includes(m.id) && (
                  <button
                    type="button"
                    className="member-remove"
                    aria-label={`Удалить ${m.name}`}
                    disabled={busy}
                    onClick={() => void remove(m)}
                  >
                    Удалить
                  </button>
                )}
              </li>
            ))}
          </ul>
          <AddMember />
        </Section>
      )}
      {access?.admin && (
        <button
          type="button"
          className="btn btn-secondary btn-block admin-link"
          onClick={() => push({ name: 'admin' })}
        >
          Админ-панель
        </button>
      )}
      {access && <NewGroup access={access} />}
      {access && (
        <Section title="Что ведём">
          <SectionPicker value={access.sections} onChange={(s) => void changeSections(s)} disabled={busy} />
          <p className="hint footnote">
            Меняется для всех участников. Записи выключенного раздела не удаляются, а только скрываются.
          </p>
        </Section>
      )}
      {access && (
        <Section title="Место в списке">
          <div className="fact">
            <span>Записи</span>
            <span className="fact-value">
              {games.length} из {access.limits.games}
            </span>
          </div>
          <div className="fact">
            <span>Загруженные обложки</span>
            <span className="fact-value">
              {uploadedCovers(games)} из {access.limits.covers}
            </span>
          </div>
          <div className="fact">
            <span>Обложки ссылкой</span>
            <span className="fact-value">без лимита</span>
          </div>
        </Section>
      )}
      <Section title="Поддержать автора">
        <p className="hint about-text">
          {access?.plus
            ? 'Лимиты вашего списка уже увеличены. Поддержать автора звёздами Telegram можно и просто так.'
            : `Когда вы вместе наберёте ${PLUS_STARS} звёзд, лимиты вырастут до ${PLUS_LIMITS.games} записей и ${PLUS_LIMITS.covers} загруженных обложек. Можно частями.`}
          {access !== null && access.stars > 0 && <> Уже отправлено: {access.stars} ⭐</>}
        </p>
        <div className="support-options">
          {SUPPORT_STARS.map((n) => (
            <button key={n} type="button" className="btn btn-secondary" disabled={busy} onClick={() => void support(n)}>
              ⭐ {n}
            </button>
          ))}
        </div>
        <FieldError message={error ?? undefined} />
        <Terms />
      </Section>
      <Section title="Данные">
        <Privacy />
      </Section>
      {access?.canLeave && (
        <button type="button" className="btn btn-destructive btn-block" disabled={busy} onClick={() => void leave()}>
          Выйти из общего списка
        </button>
      )}
    </Screen>
  );
}
