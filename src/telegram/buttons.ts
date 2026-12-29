import { useEffect, useRef } from 'react';
import { hasNativeBackButton, hasNativeMainButton, seasonChrome, tg } from './webapp';

/**
 * Shows Telegram's native BackButton while `onBack` is set and `active` is true.
 * Returns whether the native button is used (if not, the screen draws its own).
 */
export function useBackButton(onBack: (() => void) | null, active = true): boolean {
  const handler = useRef(onBack);
  handler.current = onBack;
  const enabled = hasNativeBackButton && active && onBack !== null;

  useEffect(() => {
    if (!enabled || !tg) return;
    const back = tg.BackButton;
    const click = () => handler.current?.();
    back.onClick(click).show();
    return () => {
      back.offClick(click).hide();
    };
  }, [enabled]);

  return hasNativeBackButton;
}

export interface MainButtonSpec {
  text: string;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
}

/**
 * Drives Telegram's MainButton from React state. Returns whether the native
 * button is used (if not, the screen draws a fallback button).
 */
export function useMainButton(spec: MainButtonSpec | null, active = true): boolean {
  const handler = useRef(spec?.onClick);
  handler.current = spec?.onClick;
  const visible = hasNativeMainButton && active && spec !== null;

  // Attach the click handler once per "visible" period.
  useEffect(() => {
    if (!visible || !tg) return;
    const main = tg.MainButton;
    const click = () => {
      if (main.isActive && !main.isProgressVisible) handler.current?.();
    };
    main.onClick(click);
    return () => {
      main.offClick(click);
      main.hideProgress();
      main.hide();
    };
  }, [visible]);

  const text = spec?.text ?? '';
  const disabled = Boolean(spec?.disabled);
  const loading = Boolean(spec?.loading);

  useEffect(() => {
    if (!visible || !tg) return;
    const theme = tg.themeParams;
    const chrome = seasonChrome();
    tg.MainButton.setParams({
      text,
      is_visible: true,
      is_active: !disabled,
      color: disabled ? (theme.hint_color ?? undefined) : (chrome?.button ?? theme.button_color ?? undefined),
      text_color: chrome?.buttonText ?? theme.button_text_color ?? undefined,
    });
    if (loading) tg.MainButton.showProgress(false);
    else tg.MainButton.hideProgress();
  }, [visible, text, disabled, loading]);

  return hasNativeMainButton;
}
