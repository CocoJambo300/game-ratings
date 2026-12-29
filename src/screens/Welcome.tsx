import { useState } from 'react';
import { useStore } from '../app/store';
import { FieldError } from '../components/common';
import { Privacy } from '../components/Privacy';
import { SectionPicker } from '../components/SectionPicker';
import { errorMessage } from '../data/errors';
import { shareUrl, type Access } from '../domain/access';
import { SECTIONS, type Section } from '../domain/sections';
import { haptic, openTelegram } from '../telegram/webapp';

type Waiting = Exclude<Access, { status: 'ready' }>;

/** Everything a person sees before they have a shared list. */
export function Welcome({ access }: { access: Waiting }) {
  const { requestAccess, reload } = useStore();
  const [sections, setSections] = useState<Section[]>([...SECTIONS]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function request() {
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

  const check = (
    <button type="button" className="btn btn-secondary btn-block" onClick={reload}>
      Проверить
    </button>
  );

  return (
    <div className="center-state full-height welcome">
      {access.status === 'none' && (
        <>
          <div className="state-icon">🎮🎬</div>
          <p className="state-title">Общий список игр и кино на двоих</p>
          <p className="hint">
            Добавляйте пройденное и просмотренное, ставьте оценки и сравнивайте. Новые списки открывает автор приложения:
            отправьте заявку, ответ придёт от бота.
          </p>
          <p className="state-title">Что будете вести?</p>
          <SectionPicker value={sections} onChange={setSections} disabled={busy} />
          <p className="hint">Это можно поменять потом.</p>
          <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={() => void request()}>
            {busy ? 'Отправляем…' : 'Отправить заявку'}
          </button>
          <p className="hint">Партнёр уже прислал ссылку? Откройте её, заявка не нужна.</p>
          <FieldError message={error ?? undefined} />
          <Privacy />
        </>
      )}
      {access.status === 'pending' && (
        <>
          <div className="state-icon">⏳</div>
          <p className="state-title">Заявка отправлена</p>
          <p className="hint">Когда автор её рассмотрит, бот пришлёт сообщение.</p>
          {check}
        </>
      )}
      {access.status === 'rejected' && (
        <>
          <div className="state-icon">🔒</div>
          <p className="state-title">Заявка отклонена</p>
          <p className="hint">Присоединиться к чужому списку по ссылке от партнёра всё ещё можно.</p>
        </>
      )}
      {access.status === 'invite' && (
        <>
          <div className="state-icon">💌</div>
          <p className="state-title">Пригласите партнёра</p>
          <p className="hint">Список откроется, когда партнёр перейдёт по ссылке. Она сработает один раз.</p>
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => {
              haptic.tap();
              openTelegram(shareUrl(access.link));
            }}
          >
            Отправить приглашение
          </button>
          <p className="hint">
            <code className="invite-link">{access.link}</code>
          </p>
          {check}
        </>
      )}
    </div>
  );
}
