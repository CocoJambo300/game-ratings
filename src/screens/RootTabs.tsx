import { useRouter } from '../app/router';
import { useSections } from '../app/store';
import { Segmented } from '../components/Segmented';
import { SECTION_TEXT, type Section } from '../domain/sections';

type Tab = Section | 'stats';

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
    <Segmented<Tab>
      ariaLabel="Разделы"
      options={tabs}
      value={current}
      onChange={(tab) => setRoot(tab === 'stats' ? { name: 'stats', section } : { name: 'list', section: tab })}
    />
  );
}
