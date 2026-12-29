import { useState } from 'react';
import { useStore } from '../app/store';
import { errorMessage } from '../data/errors';
import { PLUS_LIMITS, type ReadyAccess } from '../domain/access';
import { SECTIONS, type Section as SectionKey } from '../domain/sections';
import { haptic, payInvoice } from '../telegram/webapp';
import { FieldError, Section } from './common';
import { Terms } from './Terms';
import { SectionPicker } from './SectionPicker';

/** Starts one more group. The server sets the price; 0 means free. */
export function NewGroup({ access }: { access: ReadyAccess }) {
  const { requestAccess, createGroupLink, refreshAccess, openGroup } = useStore();
  const [sections, setSections] = useState<SectionKey[]>([...SECTIONS]);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const price = access.newGroupStars;

  async function create() {
    setBusy(true);
    setError(null);
    try {
      if (price === 0) {
        await requestAccess(sections, true);
        return;
      }
      const known = new Set(access.groups.map((g) => g.id));
      if ((await payInvoice(await createGroupLink(sections))) !== 'paid') return;
      haptic.success();
      setPaid(true);
      // The bot creates the group once it learns about the payment, usually within a second or two.
      for (let i = 0; i < 6; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const fresh = await refreshAccess().catch(() => null);
        const created = fresh?.groups.find((g) => !known.has(g.id));
        if (created) return await openGroup(created.id);
      }
    } catch (e) {
      haptic.error();
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Ещё одна группа">
      <p className="hint about-text">
        Отдельный список со своими участниками. Название можно поменять потом.{' '}
        {price > 0 &&
          `Лимиты сразу повышенные: ${PLUS_LIMITS.games} записей и ${PLUS_LIMITS.covers} загруженных обложек. Вступать в другие группы по приглашению можно бесплатно.`}
      </p>
      <SectionPicker value={sections} onChange={setSections} disabled={busy} />
      <button
        type="button"
        className="btn btn-secondary btn-block new-group"
        disabled={busy || paid}
        onClick={() => void create()}
      >
        {busy ? 'Создаём…' : price === 0 ? 'Создать ещё одну группу' : `Создать ещё одну группу за ${price} ⭐`}
      </button>
      {paid && !busy && !error && (
        <p className="hint footnote">Оплата прошла. Группа вот-вот появится: закройте приложение и откройте снова.</p>
      )}
      <FieldError message={error ?? undefined} />
      {price > 0 && <Terms />}
    </Section>
  );
}
