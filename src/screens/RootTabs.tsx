import { useRouter } from '../app/router';
import { Segmented } from '../components/Segmented';
import { SECTION_TEXT, type Section } from '../domain/sections';

type Tab = Section | 'stats';

const TABS: readonly { value: Tab; label: string }[] = [
  { value: 'games', label: SECTION_TEXT.games.tab },
  { value: 'cinema', label: SECTION_TEXT.cinema.tab },
  { value: 'stats', label: 'Статистика' },
];

export function RootTabs({ current }: { current: Tab }) {
  const { route, setRoot } = useRouter();
  // Statistics open for the section you came from.
  const section: Section = 'section' in route ? route.section : 'games';
  return (
    <Segmented<Tab>
      ariaLabel="Разделы"
      options={TABS}
      value={current}
      onChange={(tab) => setRoot(tab === 'stats' ? { name: 'stats', section } : { name: 'list', section: tab })}
    />
  );
}
