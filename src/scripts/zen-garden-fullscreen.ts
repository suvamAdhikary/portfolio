// Full screen for the garden. Loaded on demand (the first time someone presses the expand button
// or taps the gravel), so nothing here is on the page's first load or in the garden's own chunk.
//
// The Fullscreen API is used where it exists (also the WebKit-prefixed one on older iPad Safari);
// otherwise, and as the base layer either way, the figure becomes a fixed full-viewport overlay,
// which is what iPhone Safari gets. The engine's resize observer re-lays the scene out for the new
// aspect (portrait recomposes top to bottom), and a spacer keeps the inline box reserved.
import type { GardenText } from './zen-garden';

export interface FullscreenCtl {
  open: () => void;
  close: () => void;
  isOpen: () => boolean;
  destroy: () => void;
}

interface Opts {
  root: HTMLElement;
  html: HTMLElement;
  /** only the full-screen strings are used (the world page passes its own) */
  T: Pick<GardenText, 'expand' | 'collapse' | 'fullTitle' | 'fullOn' | 'fullOff'>;
  say: (t: string) => void;
  /** the expand button that already sits in the garden (becomes the close button) */
  btn: HTMLButtonElement;
  ready: () => boolean;
}

type FsDoc = Document & {
  webkitFullscreenElement?: Element | null;
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

const CSS = `
.zg-garden.zg-full,.zg-garden:fullscreen{position:fixed!important;inset:0!important;z-index:10000;width:100vw!important;height:100vh!important;height:100dvh!important;max-height:none!important;min-height:0!important;aspect-ratio:auto!important;border-radius:0!important;box-shadow:none!important;margin:0!important}
.zg-garden:-webkit-full-screen{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-height:none!important;aspect-ratio:auto!important;border-radius:0!important}
.zg-spacer{display:block;width:100%;pointer-events:none}
html.zg-lock{overflow:hidden;overscroll-behavior:none}
.zg-full .zg-fs{top:max(14px,env(safe-area-inset-top));right:max(14px,env(safe-area-inset-right))}
`;

const ICON_SHUT =
  '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

export function createFullscreen(o: Opts): FullscreenCtl {
  const { root, html, T, say, btn } = o;
  const doc = document as FsDoc;
  const el = root as FsEl;
  const openIcon = btn.innerHTML;
  if (!document.head.querySelector('style[data-zg-full]')) {
    const st = document.createElement('style');
    st.dataset.zgFull = '';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  const fsEl = () => doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
  // the standard flag wins where it exists (false = blocked by policy); the prefixed one is only
  // for old WebKit, which has no standard flag
  const canNative = () =>
    !!(doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled) &&
    !!(el.requestFullscreen || el.webkitRequestFullscreen);
  const canvas = () => root.querySelector('canvas');
  let inerted: HTMLElement[] = [];
  /**
   * Make the rest of the page inert while the garden is a modal dialog, so neither Tab nor a
   * screen reader's virtual cursor can leave it (aria-modal alone is only a hint, and the Tab trap
   * below only sees keyboard users). Live regions stay reachable so the status is still announced.
   * Browsers without `inert` simply keep the Tab trap.
   */
  const lockPage = () => {
    for (let n: HTMLElement = root; n.parentElement && n !== document.body; n = n.parentElement) {
      for (const s of Array.from(n.parentElement.children)) {
        if (s === n || !(s instanceof HTMLElement) || s.inert) continue;
        if (/^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(s.tagName)) continue;
        if (s.matches('[aria-live]') || s.querySelector('[aria-live]')) continue;
        s.inert = true;
        inerted.push(s);
      }
    }
  };
  const unlockPage = () => {
    for (const s of inerted) s.inert = false;
    inerted = [];
  };
  let full = false,
    pushed = false,
    nativeOn = false,
    spacer: HTMLElement | null = null,
    scrollY0 = 0;

  const label = () => {
    const t = full ? T.collapse : T.expand;
    btn.setAttribute('aria-label', t);
    btn.title = t;
    btn.innerHTML = full ? ICON_SHUT : openIcon;
  };
  const onKey = (e: KeyboardEvent) => {
    if (!full) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    const els = Array.from(root.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
    if (!els.length) return;
    const first = els[0],
      last = els[els.length - 1],
      a = document.activeElement;
    if (!root.contains(a) || (e.shiftKey && a === first)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (!e.shiftKey && a === last) {
      e.preventDefault();
      first.focus();
    }
  };
  const onFsChange = () => {
    // Esc (or the browser's own control) left native full screen: leave ours too
    if (full && nativeOn && fsEl() !== root) close();
  };
  const onPop = () => {
    if (full) {
      pushed = false;
      close();
    }
  };
  function open() {
    if (full || !o.ready()) return;
    full = true;
    scrollY0 = window.scrollY;
    spacer = document.createElement('div');
    spacer.className = 'zg-spacer';
    spacer.setAttribute('aria-hidden', 'true');
    spacer.style.height = root.getBoundingClientRect().height + 'px';
    root.before(spacer);
    root.classList.add('zg-full');
    root.dataset.fullscreen = 'true';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', T.fullTitle);
    html.classList.add('zg-lock');
    lockPage();
    const c = canvas();
    if (c) c.style.touchAction = 'none';
    label();
    try {
      history.pushState({ zgFull: 1 }, '');
      pushed = true;
    } catch {
      pushed = false;
    }
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    window.addEventListener('popstate', onPop);
    if (canNative()) {
      try {
        const r = el.requestFullscreen
          ? el.requestFullscreen({ navigationUI: 'hide' })
          : el.webkitRequestFullscreen!();
        const done = () => {
          nativeOn = full && fsEl() === root;
          if (!full && fsEl() === root) exitNative();
        };
        if (r && typeof r.then === 'function') r.then(done, () => (nativeOn = false));
        else setTimeout(done, 50);
      } catch {
        nativeOn = false;
      }
    }
    say(T.fullOn);
    btn.focus({ preventScroll: true });
  }
  function exitNative() {
    try {
      const r = doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.();
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch {
      /* already out */
    }
  }
  function close() {
    if (!full) return;
    full = false;
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('fullscreenchange', onFsChange);
    document.removeEventListener('webkitfullscreenchange', onFsChange);
    window.removeEventListener('popstate', onPop);
    if (fsEl() === root) exitNative();
    nativeOn = false;
    root.classList.remove('zg-full');
    delete root.dataset.fullscreen;
    root.removeAttribute('role');
    root.removeAttribute('aria-modal');
    root.removeAttribute('aria-label');
    html.classList.remove('zg-lock');
    unlockPage();
    const c = canvas();
    if (c) c.style.touchAction = 'pan-y';
    spacer?.remove();
    spacer = null;
    label();
    if (pushed) {
      pushed = false;
      history.back();
    }
    window.scrollTo(0, scrollY0);
    say(T.fullOff);
    btn.focus({ preventScroll: true });
  }
  return {
    open,
    close,
    isOpen: () => full,
    destroy: close,
  };
}
