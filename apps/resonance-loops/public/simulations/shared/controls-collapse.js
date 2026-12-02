(() => {
  const isRecord = new URLSearchParams(window.location.search).get('record') === '1';

  const style = document.createElement('style');
  style.textContent = `
    html, body {
      overflow: hidden !important;
      height: 100% !important;
      max-height: 100% !important;
    }
    .app-shell {
      height: 100% !important;
      min-height: 0 !important;
      overflow: hidden !important;
    }
    .stage-area {
      height: 100% !important;
      min-height: 0 !important;
      padding: 8px !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
    }
    .phone-frame {
      height: min(100%, 920px) !important;
      max-height: 100% !important;
      max-width: 100% !important;
    }
    .sidebar {
      position: fixed !important;
      right: 0 !important;
      top: 0 !important;
      bottom: 0 !important;
      z-index: 30 !important;
      width: min(350px, 88vw) !important;
      max-height: 100% !important;
      overflow-y: auto !important;
      transform: translateX(100%) !important;
      transition: transform 0.22s ease !important;
      display: flex !important;
    }
    .sidebar.open {
      transform: translateX(0) !important;
      box-shadow: -12px 0 40px rgba(0, 0, 0, 0.65) !important;
    }
    .sidebar-toggle {
      display: ${isRecord ? 'none' : 'inline-flex'} !important;
      align-items: center !important;
      gap: 6px !important;
      position: fixed !important;
      right: 12px !important;
      top: 12px !important;
      z-index: 40 !important;
      width: auto !important;
      padding: 7px 11px !important;
      border-radius: 999px !important;
      background: rgba(15, 20, 32, 0.88) !important;
      backdrop-filter: blur(8px) !important;
      border: 1px solid rgba(255, 255, 255, 0.2) !important;
      color: #eef3fc !important;
      font-size: 12px !important;
      font-weight: 600 !important;
      cursor: pointer !important;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45) !important;
      transition: border-color 0.2s, background 0.2s !important;
    }
    .sidebar-toggle:hover {
      border-color: #00f5d4 !important;
    }
    .sidebar-toggle svg {
      width: 14px;
      height: 14px;
      flex-shrink: 0;
    }
    .sidebar-toggle .hidden-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #00f5d4;
      opacity: 0.9;
    }
  `;
  document.head.appendChild(style);

  const ICON_HIDDEN =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/>' +
    '<line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/>' +
    '<line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/>' +
    '<line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/>' +
    '</svg>' +
    '<span>Controls</span>' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="opacity:0.75">' +
    '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>' +
    '<path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>' +
    '<line x1="1" y1="1" x2="23" y2="23"/>' +
    '</svg>';

  const ICON_OPEN =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>' +
    '</svg>' +
    '<span>Hide</span>';

  function initToggle() {
    const oldBtn = document.getElementById('sidebarToggle');
    const sidebar = document.getElementById('sidebar');
    if (!oldBtn || !sidebar) return;

    sidebar.classList.remove('open');
    sidebar.classList.remove('collapsed');

    const btn = oldBtn.cloneNode(true);
    oldBtn.replaceWith(btn);

    const renderState = () => {
      const isOpen = sidebar.classList.contains('open');
      btn.innerHTML = isOpen ? ICON_OPEN : ICON_HIDDEN;
      btn.setAttribute('aria-expanded', String(isOpen));
      btn.title = isOpen ? 'Hide controls' : 'Controls are hidden — click to open';
    };

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      sidebar.classList.toggle('open');
      renderState();
    });

    renderState();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initToggle);
  } else {
    initToggle();
  }
})();
