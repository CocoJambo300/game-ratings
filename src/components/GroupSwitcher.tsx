import { useState } from 'react';
import { useStore } from '../app/store';
import { errorMessage } from '../data/errors';
import { groupLabel, type GroupInfo } from '../domain/access';
import { alertDialog, haptic } from '../telegram/webapp';

/** Shown only to people who are in several groups. */
export function GroupSwitcher({ groups, current }: { groups: readonly GroupInfo[]; current: number }) {
  const { openGroup } = useStore();
  const [busy, setBusy] = useState(false);
  if (groups.length < 2) return null;

  async function open(id: number) {
    setBusy(true);
    haptic.select();
    try {
      await openGroup(id);
    } catch (e) {
      haptic.error();
      setBusy(false);
      await alertDialog(errorMessage(e));
    }
  }

  return (
    <select
      className="select group-switcher"
      aria-label="Группа"
      value={current}
      disabled={busy}
      onChange={(e) => void open(Number(e.target.value))}
    >
      {groups.map((g) => (
        <option key={g.id} value={g.id}>
          👥 {groupLabel(g)}
        </option>
      ))}
    </select>
  );
}
