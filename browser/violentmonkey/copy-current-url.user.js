// ==UserScript==
// @name         Cmd+Shift+C copies current URL (with toast)
// @namespace    local
// @version      1.2
// @description  Cmd/Ctrl+Shift+C copies the current URL and flashes a small confirmation toast
// @match        *://*/*
// @run-at       document-start
// @inject-into  content
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const DWELL_MS = 1600;
  const OFFSET = '24px';
  const SHOW_URL = true;
  const USE_CTRL = true; // Also accept Ctrl+Shift+C (Linux/Windows).

  let host, toast, label, urlEl;
  let hideTimer,
    visible = false;

  function build() {
    host = document.createElement('div');
    Object.assign(host.style, {
      all: 'initial',
      position: 'fixed',
      left: '0',
      right: '0',
      bottom: OFFSET,
      display: 'flex',
      justifyContent: 'center',
      zIndex: '2147483647',
      pointerEvents: 'none',
    });

    const shadow = host.attachShadow({ mode: 'open' });
    toast = document.createElement('div');
    Object.assign(toast.style, {
      all: 'initial',
      boxSizing: 'border-box',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '8px',
      maxWidth: 'min(70vw, 560px)',
      padding: '9px 14px',
      borderRadius: '10px',
      background: 'rgba(24,24,27,.96)',
      color: '#fafafa',
      font: '500 13px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      boxShadow: '0 6px 20px rgba(0,0,0,.28), 0 1px 0 rgba(255,255,255,.08) inset',
      opacity: '0',
      transform: 'translateY(8px)',
      transition: 'opacity .16s ease, transform .16s ease',
      pointerEvents: 'none',
    });

    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      toast.style.transition = 'none';
    }

    label = document.createElement('span');
    Object.assign(label.style, { all: 'initial', font: 'inherit', color: 'inherit', whiteSpace: 'nowrap' });
    toast.appendChild(label);

    if (SHOW_URL) {
      urlEl = document.createElement('span');
      Object.assign(urlEl.style, {
        all: 'initial',
        font: 'inherit',
        color: 'rgba(250,250,250,.62)',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        minWidth: '0', // Let the flex item shrink so the ellipsis can appear.
      });
      toast.appendChild(urlEl);
    }

    shadow.appendChild(toast);
  }

  function mount() {
    // The toast must be inside the fullscreen element to appear above the page.
    const target = document.fullscreenElement || document.documentElement || document.body;
    if (!target) return false;
    if (!host) build();
    if (host.parentNode !== target) target.appendChild(host);
    return true;
  }

  function show(ok, url) {
    if (!mount()) return;

    toast.style.background = ok ? 'rgba(24,24,27,.96)' : 'rgba(150,34,34,.96)';
    label.textContent = ok ? 'Copied' : 'Copy blocked';
    if (urlEl) urlEl.textContent = ok ? url : '';

    if (!visible) {
      toast.getBoundingClientRect(); // Force layout so the first transition runs.
      visible = true;
    }
    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0)';

    clearTimeout(hideTimer);
    hideTimer = setTimeout(hide, DWELL_MS);
  }

  function hide() {
    visible = false;
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
  }

  function legacyCopy(text) {
    const target = document.body || document.documentElement;
    if (!target) return false;

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0';

    const focused = document.activeElement;
    const selection = document.getSelection();
    const savedRange = selection?.rangeCount ? selection.getRangeAt(0) : null;

    try {
      target.appendChild(textarea);
      textarea.select();
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      textarea.remove();
      if (focused instanceof HTMLElement && document.activeElement !== focused) {
        focused.focus({ preventScroll: true });
      }
      if (savedRange) {
        selection.removeAllRanges();
        selection.addRange(savedRange);
      }
    }
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        // Try the selection-based copy if the Clipboard API is blocked.
      }
    }
    return legacyCopy(text);
  }

  function isCombo(event) {
    if (!event.shiftKey || event.altKey) return false;
    if (event.metaKey ? event.ctrlKey : !(USE_CTRL && event.ctrlKey)) return false;
    return event.code === 'KeyC' || event.key?.toLowerCase() === 'c';
  }

  function onShortcut(event) {
    if (!isCombo(event)) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    if (event.type === 'keydown' && !event.repeat) {
      const url = location.href;
      copyText(url).then((ok) => show(ok, url));
    }
  }

  // Page listeners cannot be enumerated or removed by key combo. Intercept the
  // shortcut at window capture, before it can reach handlers on the page.
  const captureOptions = { capture: true, passive: false };
  window.addEventListener('keypress', onShortcut, captureOptions);
  window.addEventListener('keyup', onShortcut, captureOptions);
  window.addEventListener('keydown', onShortcut, captureOptions);
})();
