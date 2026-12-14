import type { ReactNode } from 'react';
import { useBackButton, useMainButton, type MainButtonSpec } from '../telegram/buttons';

interface ScreenProps {
  title?: ReactNode;
  /** Shows Telegram's BackButton (or an in-page one in a browser). */
  onBack?: () => void;
  /** Shows Telegram's MainButton (or a fixed in-page button in a browser). */
  mainButton?: MainButtonSpec | null;
  headerRight?: ReactNode;
  children: ReactNode;
}

export function Screen({ title, onBack, mainButton = null, headerRight, children }: ScreenProps) {
  const nativeBack = useBackButton(onBack ?? null);
  const nativeMain = useMainButton(mainButton);
  const showBack = Boolean(onBack) && !nativeBack;
  const showFallbackMain = mainButton !== null && !nativeMain;

  return (
    <div className={`screen${showFallbackMain ? ' has-fallback-main' : ''}`}>
      {(title || showBack || headerRight) && (
        <header className="screen-header">
          {showBack && (
            <button type="button" className="header-back" onClick={onBack}>
              ‹ Назад
            </button>
          )}
          {title && <h1 className="screen-title">{title}</h1>}
          {headerRight && <div className="header-right">{headerRight}</div>}
        </header>
      )}
      <main className="screen-body">{children}</main>
      {showFallbackMain && mainButton && (
        <div className="fallback-main">
          <button
            type="button"
            className="btn btn-primary btn-block"
            disabled={mainButton.disabled || mainButton.loading}
            onClick={mainButton.onClick}
          >
            {mainButton.loading ? <span className="spinner spinner-inline" /> : mainButton.text}
          </button>
        </div>
      )}
    </div>
  );
}
