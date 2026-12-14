import { useRouter } from '../app/router';
import { Segmented } from '../components/Segmented';

type Tab = 'list' | 'stats';

const TABS = [
  { value: 'list', label: 'Игры' },
  { value: 'stats', label: 'Статистика' },
] as const;

export function RootTabs({ current }: { current: Tab }) {
  const { setRoot } = useRouter();
  return (
    <Segmented<Tab>
      ariaLabel="Разделы"
      options={TABS}
      value={current}
      onChange={(tab) => setRoot({ name: tab })}
    />
  );
}
