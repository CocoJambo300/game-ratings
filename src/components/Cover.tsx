import { useEffect, useState } from 'react';
import type { Game } from '../domain/types';
import { useCoverFile } from '../images/coverCache';

/** Stable hue from the title, so a game's placeholder always has the same colour. */
function hueOf(title: string): number {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.codePointAt(0)!) % 360;
  return h;
}

function Placeholder({ title }: { title: string }) {
  const hue = hueOf(title);
  const letter = [...title.trim()][0]?.toUpperCase() ?? '?';
  return (
    <div
      className="cover-placeholder"
      style={{ background: `linear-gradient(135deg, hsl(${hue} 55% 55%), hsl(${(hue + 40) % 360} 60% 40%))` }}
      aria-hidden="true"
    >
      {letter}
    </div>
  );
}

interface CoverProps {
  game: Pick<Game, 'title' | 'coverUrl' | 'coverFileId' | 'coverThumbFileId'>;
  variant: 'thumb' | 'full';
  className?: string;
}

export function Cover({ game, variant, className = '' }: CoverProps) {
  const fileId =
    variant === 'thumb' ? (game.coverThumbFileId ?? game.coverFileId) : game.coverFileId;
  const file = useCoverFile(game.coverUrl ? null : fileId);
  const [urlFailed, setUrlFailed] = useState(false);
  useEffect(() => setUrlFailed(false), [game.coverUrl]);

  let content;
  if (game.coverUrl && !urlFailed) {
    content = (
      <img
        src={game.coverUrl}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setUrlFailed(true)}
      />
    );
  } else if (file.status === 'ready') {
    content = <img src={file.src} alt="" />;
  } else if (file.status === 'loading') {
    content = <div className="cover-loading" />;
  } else {
    content = <Placeholder title={game.title} />;
  }

  return <div className={`cover cover-${variant} ${className}`}>{content}</div>;
}
