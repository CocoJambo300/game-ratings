import { useEffect, useRef, useState } from 'react';
import { useStore } from '../app/store';
import { InviteButton } from '../components/AddMember';
import { GroupCards } from '../components/GroupCards';
import { GroupSwitcher } from '../components/GroupSwitcher';
import { FieldError } from '../components/common';
import { Privacy } from '../components/Privacy';
import { Terms } from '../components/Terms';
import { SectionPicker } from '../components/SectionPicker';
import { errorMessage } from '../data/errors';
import { MAX_MEMBERS, type Access } from '../domain/access';
import { SECTIONS, type Section } from '../domain/sections';
import { alertDialog, confirmDialog, haptic, payInvoice } from '../telegram/webapp';

type Waiting = Exclude<Access, { status: 'ready' }>;

/** Everything a person sees before they have a shared list. */
export function Welcome({ access }: { access: Waiting }) {
  const { requestAccess, createGroupLink, refreshAccess, leaveGroup, reload } = useStore();
  const [sections, setSections] = useState<Section[]>([...SECTIONS]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [paid, setPaid] = useState(false);
  const price = access.status === 'none' ? access.newGroupStars : 0;
  // Once the group appears, this screen is replaced by the one with the invitation.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      if (price > 0) {
        if ((await payInvoice(await createGroupLink(sections))) === 'paid') {
          haptic.success();
          setPaid(true);
          for (let i = 0; i < 6 && !gone.current; i++) {
            await new Promise((r) => setTimeout(r, 1500));
            if (!gone.current) await refreshAccess().catch(() => null);
          }
        }
        setBusy(false);
        return;
      }
      await requestAccess(sections);
      haptic.success();
    } catch (e) {
      haptic.error();
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  async function remove() {
    haptic.warning();
    const stars = access.status === 'none' ? 0 : access.stars;
    const warning = stars > 0 ? ` Оплаченные лимиты (${stars} ⭐) тоже пропадут, звёзды за них не вернутся автоматически.` : '';
    if (!(await confirmDialog(`Удалить эту группу вместе с её записями?${warning} Это нельзя отменить.`))) return;
    setBusy(true);
    try {
      await leaveGroup();
    } catch (e) {
      haptic.error();
      setBusy(false);
      await alertDialog(errorMessage(e));
    }
  }

  const check = (
    <button type="button" className="btn btn-secondary btn-block" onClick={reload}>
      Проверить
    </button>
  );

  return (
    <div className="center-state full-height welcome">
      {access.status === 'invite' && <GroupCards groups={access.groups} current={access.groupId} />}
      {access.status === 'rejected' && <GroupSwitcher groups={access.groups} current={access.groupId} />}
      {access.status === 'none' && (
        <>
          <div className="state-icon">🎮🎬</div>
          <p className="state-title">Общий список игр и кино для своих</p>
          <p className="hint">
            Добавляйте пройденное и просмотренное, ставьте оценки и сравнивайте. Создайте список и пригласите
            своих: всего до {MAX_MEMBERS} человек.
          </p>
          <p className="state-title">Что будете вести?</p>
          <SectionPicker value={sections} onChange={setSections} disabled={busy} />
          <p className="hint">Это можно поменять потом.</p>
          <button type="button" className="btn btn-primary btn-block" disabled={busy || paid} onClick={() => void create()}>
            {busy ? 'Создаём…' : price > 0 ? `Создать список за ${price} ⭐` : 'Создать список'}
          </button>
          {price > 0 && (
            <p className="hint">Бесплатная группа у вас уже была, и она ещё существует. Вернуться в неё или вступить в другую по приглашению можно бесплатно.</p>
          )}
          {paid && !busy && <p className="hint">Оплата прошла. Группа вот-вот появится: закройте приложение и откройте снова.</p>}
          {price > 0 && <Terms />}
          <p className="hint">Вам уже прислали ссылку? Откройте её, создавать список не нужно.</p>
          <FieldError message={error ?? undefined} />
          <Privacy />
        </>
      )}
      {access.status === 'rejected' && (
        <>
          <div className="state-icon">🔒</div>
          <p className="state-title">Список закрыт</p>
          <p className="hint">Присоединиться к чужому списку по приглашению всё ещё можно.</p>
        </>
      )}
      {access.status === 'invite' && (
        <>
          <div className="state-icon">💌</div>
          <p className="state-title">Пригласите первого участника</p>
          <p className="hint">Список откроется, когда человек перейдёт по ссылке. Остальных можно добавить сразу или потом, по
            той же ссылке.</p>
          <InviteButton link={access.link} />
          <p className="hint">
            <code className="invite-link">{access.link}</code>
          </p>
          {check}
          {access.groups.length > 1 && (
            <button type="button" className="btn btn-destructive btn-block" disabled={busy} onClick={() => void remove()}>
              Удалить группу
            </button>
          )}
        </>
      )}
    </div>
  );
}
