// Custom popover dropdown to avoid ugly native OS <select> menus in WebView2.
let openMenu = null;

function closeOpenMenu() {
  if (!openMenu) return;
  openMenu.remove();
  openMenu = null;
}

document.addEventListener('click', (e) => {
  if (openMenu && !openMenu.contains(e.target) && !e.target.closest('.dropdown-trigger')) {
    closeOpenMenu();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeOpenMenu();
});

export function openDropdown(triggerEl, options, currentValue, onSelect) {
  if (openMenu) {
    const sameTrigger = openMenu._trigger === triggerEl;
    closeOpenMenu();
    if (sameTrigger) return;
  }

  const menu = document.createElement('div');
  menu.className = 'dropdown-menu';
  menu._trigger = triggerEl;

  for (const opt of options) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `dropdown-option${opt.value === currentValue ? ' is-selected' : ''}`;
    btn.innerHTML = `<span>${escapeText(opt.label)}</span>${opt.value === currentValue ? '<svg class="check-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-7"/></svg>' : ''}`;
    btn.onclick = (e) => {
      e.stopPropagation();
      closeOpenMenu();
      onSelect(opt.value);
    };
    menu.appendChild(btn);
  }

  document.body.appendChild(menu);
  openMenu = menu;

  const rect = triggerEl.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const left = Math.min(rect.left, window.innerWidth - menuRect.width - 8);
  const top = rect.bottom + 4;
  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${Math.min(top, window.innerHeight - menuRect.height - 8)}px`;
}

function escapeText(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
