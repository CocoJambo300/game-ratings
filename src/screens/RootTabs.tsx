import { useRouter } from '../app/router';
import { useSections } from '../app/store';
import { routeOf, type Tab } from '../app/tabs';
import { GearIcon } from '../components/GearIcon';
import { Segmented } from '../components/Segmented';
import { SECTION_TEXT } from '../domain/sections';
import { haptic } from '../telegram/webapp';

export function RootTabs({ current }: { current: Tab }) {
  const { route, setRoot } = useRouter();
  const sections = useSections();
  const tabs: { value: Tab; label: string }[] = [
    ...sections.map((s) => ({ value: s, label: SECTION_TEXT[s].tab })),
    { value: 'stats', label: 'Статистика' },
  ];
  const open = (tab: Tab) => setRoot(routeOf(tab, route, sections));
  return (
    <div className="root-tabs">
      <Segmented<Tab>
        ariaLabel="Разделы"
        options={tabs}
        value={current}
        onChange={open}
      />
      <button
        type="button"
        className={`gear${current === 'settings' ? ' active' : ''}`}
        aria-label="Настройки"
        aria-pressed={current === 'settings'}
        onClick={() => {
          if (current === 'settings') return;
          haptic.select();
          open('settings');
        }}
      >
        <GearIcon />
      </button>
    </div>
  );
}
