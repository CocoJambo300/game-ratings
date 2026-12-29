import { useState } from 'react';
import { useStore } from '../app/store';
import { InviteButton } from '../components/AddMember';
import { GroupCards } from '../components/GroupCards';
import { GroupSwitcher } from '../components/GroupSwitcher';
import { FieldError } from '../components/common';
import { Privacy } from '../components/Privacy';
import { SectionPicker } from '../components/SectionPicker';
import { errorMessage } from '../data/errors';
import { MAX_MEMBERS, type Access } from '../domain/access';
import { SECTIONS, type Section } from '../domain/sections';
import { alertDialog, confirmDialog, haptic } from '../telegram/webapp';

type Waiting = Exclude<Access, { status: 'ready' }>;

/** Everything a person sees before they have a shared list. */
export function Welcome({ access }: { access: Waiting }) {
  const { requestAccess, leaveGroup, reload } = useStore();
  const [sections, setSections] = useState<Section[]>([...SECTIONS]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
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
    if (!(await confirmDialog('Удалить эту группу вместе с её записями? Это нельзя отменить.'))) return;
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
          <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={() => void create()}>
            {busy ? 'Создаём…' : 'Создать список'}
          </button>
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
