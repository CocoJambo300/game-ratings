// Minimal typings for the parts of telegram-web-app.js this app uses.
// Source: https://core.telegram.org/bots/webapps

export {};

declare global {
  interface TgBottomButtonParams {
    text?: string;
    color?: string;
    text_color?: string;
    is_active?: boolean;
    is_visible?: boolean;
    has_shine_effect?: boolean;
  }

  interface TgBottomButton {
    text: string;
    isVisible: boolean;
    isActive: boolean;
    isProgressVisible: boolean;
    setText(text: string): TgBottomButton;
    setParams(params: TgBottomButtonParams): TgBottomButton;
    onClick(cb: () => void): TgBottomButton;
    offClick(cb: () => void): TgBottomButton;
    show(): TgBottomButton;
    hide(): TgBottomButton;
    enable(): TgBottomButton;
    disable(): TgBottomButton;
    showProgress(leaveActive?: boolean): TgBottomButton;
    hideProgress(): TgBottomButton;
  }

  interface TgBackButton {
    isVisible: boolean;
    onClick(cb: () => void): TgBackButton;
    offClick(cb: () => void): TgBackButton;
    show(): TgBackButton;
    hide(): TgBackButton;
  }

  interface TgHapticFeedback {
    impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): TgHapticFeedback;
    notificationOccurred(type: 'error' | 'success' | 'warning'): TgHapticFeedback;
    selectionChanged(): TgHapticFeedback;
  }

  interface TgThemeParams {
    bg_color?: string;
    text_color?: string;
    hint_color?: string;
    link_color?: string;
    button_color?: string;
    button_text_color?: string;
    secondary_bg_color?: string;
    header_bg_color?: string;
    bottom_bar_bg_color?: string;
    accent_text_color?: string;
    section_bg_color?: string;
    section_header_text_color?: string;
    section_separator_color?: string;
    subtitle_text_color?: string;
    destructive_text_color?: string;
  }

  /** Error passed to the Serverless.call callback. */
  interface TgServerlessError {
    message: string;
    /** 'ENDPOINT_ERROR' for EndpointError, 'UNAUTHORIZED' for bad init data, or other platform values. */
    type: string;
    /** HTTP status, or 0 if the request did not complete. */
    status: number;
    parameters?: Record<string, unknown>;
  }

  interface TgServerless {
    call(
      name: string,
      input: Record<string, unknown>,
      callback: (err: TgServerlessError | null, result: unknown) => void,
    ): void;
    call(name: string, callback: (err: TgServerlessError | null, result: unknown) => void): void;
  }

  interface TgWebApp {
    initData: string;
    initDataUnsafe: { user?: { id: number; first_name: string; last_name?: string } };
    version: string;
    platform: string;
    colorScheme: 'light' | 'dark';
    themeParams: TgThemeParams;
    isVersionAtLeast(version: string): boolean;
    ready(): void;
    expand(): void;
    close(): void;
    disableVerticalSwipes(): void;
    setHeaderColor(color: string): void;
    setBackgroundColor(color: string): void;
    setBottomBarColor(color: string): void;
    showAlert(message: string, callback?: () => void): void;
    showConfirm(message: string, callback?: (ok: boolean) => void): void;
    openLink(url: string): void;
    openTelegramLink(url: string): void;
    openInvoice(url: string, callback?: (status: string) => void): void;
    onEvent(event: string, handler: () => void): void;
    offEvent(event: string, handler: () => void): void;
    BackButton: TgBackButton;
    MainButton: TgBottomButton;
    HapticFeedback: TgHapticFeedback;
    Serverless?: TgServerless;
  }

  interface Window {
    Telegram?: { WebApp: TgWebApp };
  }
}
