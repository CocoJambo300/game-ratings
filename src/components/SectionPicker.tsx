import { SECTION_TEXT, SECTIONS, type Section } from '../domain/sections';
import { haptic } from '../telegram/webapp';

/** Categories the couple keeps track of; at least one always stays selected. */
export function SectionPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: readonly Section[];
  onChange: (value: Section[]) => void;
  disabled?: boolean;
}) {
  return (
    <div className="section-picker" role="group" aria-label="Что будем вести">
      {SECTIONS.map((s) => {
        const selected = value.includes(s);
        return (
          <button
            key={s}
            type="button"
            className={`section-option${selected ? ' selected' : ''}`}
            aria-pressed={selected}
            disabled={disabled || (selected && value.length === 1)}
            onClick={() => {
              haptic.select();
              onChange(SECTIONS.filter((x) => (x === s ? !selected : value.includes(x))));
            }}
          >
            <span aria-hidden="true">{SECTION_TEXT[s].icon}</span>
            {SECTION_TEXT[s].tab}
            <span className="section-check" aria-hidden="true">
              {selected ? '✓' : ''}
            </span>
          </button>
        );
      })}
    </div>
  );
}
