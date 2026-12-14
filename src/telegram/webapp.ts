// Thin, safe wrappers around Telegram.WebApp. Outside Telegram (plain browser)
// every helper degrades to a browser equivalent or a no-op.

export const tg: TgWebApp | undefined = window.Telegram?.WebApp;

/** True only when really opened as a Mini App (init data is present). */
export const inTelegram = Boolean(tg && tg.initData);

export function versionAtLeast(version: string): boolean {
  return inTelegram && !!tg?.isVersionAtLeast(version);
}

/** Native BackButton appeared in Bot API 6.1. */
export const hasNativeBackButton = versionAtLeast('6.1');
/** MainButton exists from the first Mini App version. */
export const hasNativeMainButton = inTelegram;

export function initTelegram(): void {
  if (!tg || !inTelegram) return;
  document.documentElement.dataset.telegram = 'true';
  tg.ready();
  tg.expand();
  // Lists are scrolled a lot: don't let a swipe down collapse the app.
  if (versionAtLeast('7.7')) tg.disableVerticalSwipes();
  syncColors();
  tg.onEvent('themeChanged', syncColors);
}

/** Matches Telegram's header/background to the app's background. */
function syncColors(): void {
  if (!tg) return;
  const bg = tg.themeParams.secondary_bg_color ?? tg.themeParams.bg_color;
  if (!bg) return;
  if (versionAtLeast('6.1')) {
    tg.setHeaderColor(bg);
    tg.setBackgroundColor(bg);
  }
  if (versionAtLeast('7.10')) tg.setBottomBarColor(bg);
}

const hapticOk = () => versionAtLeast('6.1');

export const haptic = {
  /** Light tap on buttons/chips. */
  tap(): void {
    if (hapticOk()) tg!.HapticFeedback.impactOccurred('light');
  },
  /** Selection changed (score picker, segmented controls). */
  select(): void {
    if (hapticOk()) tg!.HapticFeedback.selectionChanged();
  },
  success(): void {
    if (hapticOk()) tg!.HapticFeedback.notificationOccurred('success');
  },
  warning(): void {
    if (hapticOk()) tg!.HapticFeedback.notificationOccurred('warning');
  },
  error(): void {
    if (hapticOk()) tg!.HapticFeedback.notificationOccurred('error');
  },
};

/** Native confirm dialog in Telegram (6.2+), window.confirm in a browser. */
export function confirmDialog(message: string): Promise<boolean> {
  if (versionAtLeast('6.2')) {
    return new Promise((resolve) => tg!.showConfirm(message, (ok) => resolve(Boolean(ok))));
  }
  return Promise.resolve(window.confirm(message));
}

export function alertDialog(message: string): Promise<void> {
  if (versionAtLeast('6.2')) {
    return new Promise((resolve) => tg!.showAlert(message, () => resolve()));
  }
  window.alert(message);
  return Promise.resolve();
}

/** Opens an external link outside the Mini App. */
export function openExternal(url: string): void {
  if (inTelegram) tg!.openLink(url);
  else window.open(url, '_blank', 'noopener');
}
