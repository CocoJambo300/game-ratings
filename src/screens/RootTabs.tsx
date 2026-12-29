import { useRouter } from '../app/router';
import { useSections } from '../app/store';
import { Segmented } from '../components/Segmented';
import { SECTION_TEXT, type Section } from '../domain/sections';
import { haptic } from '../telegram/webapp';

type Tab = Section | 'stats' | 'settings';

export function RootTabs({ current }: { current: Tab }) {
  const { route, setRoot } = useRouter();
  const sections = useSections();
  const tabs: { value: Tab; label: string }[] = [
    ...sections.map((s) => ({ value: s, label: SECTION_TEXT[s].tab })),
    { value: 'stats', label: 'Статистика' },
  ];
  // Statistics open for the section you came from.
  const section: Section = 'section' in route ? route.section : sections[0];
  return (
    <div className="root-tabs">
      <Segmented<Tab>
        ariaLabel="Разделы"
        options={tabs}
        value={current}
        onChange={(tab) => {
          if (tab === 'settings') return; // the gear is a separate button
          setRoot(tab === 'stats' ? { name: 'stats', section } : { name: 'list', section: tab });
        }}
      />
      <button
        type="button"
        className={`gear${current === 'settings' ? ' active' : ''}`}
        aria-label="Настройки"
        aria-pressed={current === 'settings'}
        onClick={() => {
          if (current === 'settings') return;
          haptic.select();
          setRoot({ name: 'settings' });
        }}
      >
        ⚙️
      </button>
    </div>
  );
}
