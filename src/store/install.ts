import { create } from 'zustand';
import { isIosSafari } from '../lib/platform';

/** Chromium's install prompt event (not in lib.dom). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallState {
  /** Set once the browser has offered installation (beforeinstallprompt). */
  canInstall: boolean;
  installed: boolean;
  /** iOS Safari, not yet on the home screen: installing is a manual Share-sheet step. */
  iosHint: boolean;
  install: () => Promise<void>;
}

let deferred: BeforeInstallPromptEvent | null = null;

function standalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export const useInstall = create<InstallState>((set) => ({
  canInstall: false,
  installed: false,
  iosHint: typeof window !== 'undefined' && !standalone() && isIosSafari(navigator.userAgent, navigator.platform, navigator.maxTouchPoints),
  async install() {
    const e = deferred;
    if (!e) return;
    deferred = null;
    set({ canInstall: false });
    await e.prompt();
    const { outcome } = await e.userChoice;
    if (outcome === 'accepted') set({ installed: true });
  },
}));

/** Listens for the install events. Call once, early (the event can fire before React mounts). */
export function initInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    useInstall.setState({ canInstall: true });
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    useInstall.setState({ canInstall: false, installed: true, iosHint: false });
  });
}
