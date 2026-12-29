import { useState } from 'react';
import { useStore } from '../app/store';
import { errorMessage } from '../data/errors';
import { MAX_GROUP_NAME, type GroupInfo } from '../domain/access';
import { SECTION_TEXT } from '../domain/sections';
import { alertDialog, haptic } from '../telegram/webapp';
import { FieldError, Section } from './common';

function Contents({ group }: { group: GroupInfo }) {
  return (
    <>
      <span className="hint">{group.sections.map((s) => `${SECTION_TEXT[s].icon} ${SECTION_TEXT[s].tab}`).join(' · ')}</span>
      <span className="hint">👥 {['Вы', ...group.others].join(', ')}</span>
    </>
  );
}

/** The person's groups: names, what is in them, renaming the open one, switching to another. */
export function GroupCards({ groups, current }: { groups: readonly GroupInfo[]; current: number }) {
  const { openGroup, renameGroup } = useStore();
  /** The name being typed; null — not renaming. */
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open(id: number) {
    setBusy(true);
    haptic.select();
    try {
      await openGroup(id);
    } catch (e) {
      haptic.error();
      await alertDialog(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function rename(name: string) {
    setBusy(true);
    setError(null);
    try {
      await renameGroup(name);
      haptic.success();
      setDraft(null);
    } catch (e) {
      haptic.error();
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={groups.length > 1 ? 'Мои группы' : 'Моя группа'}>
      <div className="group-cards">
        {groups.map((g) =>
          g.id !== current ? (
            <button key={g.id} type="button" className="group-card" disabled={busy} onClick={() => void open(g.id)}>
              <span className="group-card-name">{g.name}</span>
              <Contents group={g} />
            </button>
          ) : (
            <div key={g.id} className="group-card current">
              {draft === null ? (
                <div className="group-card-head">
                  <span className="group-card-name">{g.name}</span>
                  <button type="button" className="group-rename" onClick={() => setDraft(g.name)}>
                    Переименовать
                  </button>
                </div>
              ) : (
                <form
                  className="group-card-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void rename(draft);
                  }}
                >
                  <input
                    className="input"
                    aria-label="Название группы"
                    autoFocus
                    maxLength={MAX_GROUP_NAME}
                    value={draft}
                    disabled={busy}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <div className="group-card-actions">
                    <button type="submit" className="btn btn-primary" disabled={busy || draft.trim() === ''}>
                      Сохранить
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busy}
                      onClick={() => {
                        setDraft(null);
                        setError(null);
                      }}
                    >
                      Отмена
                    </button>
                  </div>
                  <FieldError message={error ?? undefined} />
                </form>
              )}
              <Contents group={g} />
            </div>
          ),
        )}
      </div>
    </Section>
  );
}
