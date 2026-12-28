import { useState } from 'react';
import { useRouter } from '../app/router';
import { useStore } from '../app/store';
import { Cover } from '../components/Cover';
import { EmptyState } from '../components/common';
import { Screen } from '../components/Screen';
import { Segmented } from '../components/Segmented';
import { errorMessage } from '../data/errors';
import { pickRandom } from '../domain/pick';
import { itemsOf, KIND_LABELS, SECTION_TEXT, type Section } from '../domain/sections';
import type { ItemKind } from '../domain/types';
import { alertDialog, haptic } from '../telegram/webapp';

type KindChoice = 'all' | ItemKind;

const KIND_CHOICES: readonly { value: KindChoice; label: string }[] = [
  { value: 'all', label: 'Всё' },
  { value: 'movie', label: 'Фильмы' },
  { value: 'series', label: 'Сериалы' },
];

/** Random choice from the planned items: «Во что поиграть?» / «Что посмотреть?». */
export function Pick({ section }: { section: Section }) {
  const { games, updateGame } = useStore();
  const { back, replace } = useRouter();
  const text = SECTION_TEXT[section];
  const items = itemsOf(games, section);
  const ofKind = (kind: KindChoice) => (kind === 'all' ? items : items.filter((g) => g.kind === kind));

  const [kind, setKind] = useState<KindChoice>('all');
  const [pickedId, setPickedId] = useState<number | null>(() => pickRandom(items)?.id ?? null);
  const [starting, setStarting] = useState(false);

  const candidates = ofKind(kind).filter((g) => g.status === 'planned');
  const picked = candidates.find((g) => g.id === pickedId);

  async function start() {
    if (!picked) return;
    setStarting(true);
    try {
      const { kind: itemKind, title, platform, hours, coverUrl, coverFileId, coverThumbFileId } = picked;
      await updateGame(picked.id, {
        kind: itemKind,
        title,
        platform,
        hours,
        coverUrl,
        coverFileId,
        coverThumbFileId,
        finishedAt: null,
        status: 'playing',
      });
      haptic.success();
      replace({ name: 'game', id: picked.id });
    } catch (e) {
      haptic.error();
      setStarting(false);
      await alertDialog(errorMessage(e));
    }
  }

  return (
    <Screen
      title={text.pickTitle}
      onBack={back}
      mainButton={picked ? { text: text.pickStart, onClick: start, loading: starting } : null}
    >
      {section === 'cinema' && (
        <Segmented<KindChoice>
          ariaLabel="Что ищем"
          options={KIND_CHOICES}
          value={kind}
          onChange={(k) => {
            setKind(k);
            setPickedId(pickRandom(ofKind(k))?.id ?? null);
          }}
        />
      )}
      {picked ? (
        <div className="pick">
          <Cover key={picked.id} game={picked} variant="full" />
          <h2 className="pick-title">{picked.title}</h2>
          <p className="hint">
            {[section === 'cinema' ? KIND_LABELS[picked.kind] : '', picked.platform].filter(Boolean).join(' · ')}
          </p>
          <button
            type="button"
            className="btn btn-secondary btn-block"
            disabled={starting || candidates.length < 2}
            onClick={() => {
              haptic.tap();
              setPickedId(pickRandom(candidates, picked.id)?.id ?? null);
            }}
          >
            🎲 Другой вариант
          </button>
          <p className="hint">
            {candidates.length < 2 ? 'Пока это единственный вариант' : `Выбираем из ${candidates.length}`}
          </p>
        </div>
      ) : (
        <EmptyState icon="🎲" title="Выбирать пока не из чего">
          Добавьте что-нибудь со статусом «{text.statusLabels.planned}».
        </EmptyState>
      )}
    </Screen>
  );
}
