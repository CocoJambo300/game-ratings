import { formatAverage } from '../domain/format';
import { haptic } from '../telegram/webapp';

function tone(score: number | null): string {
  if (score === null) return 'none';
  if (score >= 8) return 'high';
  if (score >= 5) return 'mid';
  return 'low';
}

/** Compact score chip: "8", "7,5" or "—". */
export function ScoreBadge({
  score,
  average = false,
  size = 'md',
}: {
  score: number | null;
  average?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const text = score === null ? '—' : average ? formatAverage(score) : String(score);
  return <span className={`score score-${tone(score)} score-${size}`}>{text}</span>;
}

/** 1–10 picker. Tapping the selected value again clears it. */
export function ScoreInput({
  value,
  onChange,
  disabled,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
}) {
  return (
    <div className="score-input" role="radiogroup" aria-label="Оценка от 1 до 10">
      {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          disabled={disabled}
          className={`score-option score-${tone(n)}${value === n ? ' selected' : ''}`}
          onClick={() => {
            haptic.select();
            onChange(value === n ? null : n);
          }}
        >
          {n}
        </button>
      ))}
    </div>
  );
}
