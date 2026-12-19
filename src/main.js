import { getLogoSvg } from './assets/logo.js';
import { initNative, isNative, pickFolder, openExternal, getWindowBounds } from './platform/native.js';
import { saveImageAttachment, hydrateImages, revokeAllAssetUrls } from './platform/assetCache.js';
import { createStore, getChecklistStats } from './store/noteStore.js';
import {
  loadVault,
  saveNoteToVault,
  deleteNoteFile,
  ensureFolderInVault,
  renameFolderInVault,
  deleteFolderInVault,
  migrateNotesToVault
} from './store/vault.js';
import { initRichEditor, htmlToMarkdown, markdownToHtml } from './editor/richEditor.js';
import { openDropdown } from './ui/dropdown.js';
import { showToast as displayToast } from './ui/toast.js';
import { createBubbleController } from './ui/bubbleMode.js';

initNative();

const store = createStore();

function showToast(msg, opts = {}) {
  displayToast(msg, {
    ...opts,
    onUndo: (snap) => store.restoreSnapshot(snap)
  });
}

// Inject flat geometric SVG logo
document.getElementById('brand-logo').innerHTML = getLogoSvg(20);
document.getElementById('bubble-logo').innerHTML = getLogoSvg(18);
document.getElementById('empty-logo').innerHTML = getLogoSvg(44);
document.getElementById('help-logo').innerHTML = getLogoSvg(28);
document.getElementById('settings-logo').innerHTML = getLogoSvg(28);
document.getElementById('drop-logo').innerHTML = getLogoSvg(36);

// DOM Elements
const appShell = document.getElementById('app');
const sidebar = document.getElementById('sidebar');
const btnSettings = document.getElementById('btn-settings');
const settingsModalBackdrop = document.getElementById('settings-modal-backdrop');
const settingsModalClose = document.getElementById('settings-modal-close');
const settingsVaultPath = document.getElementById('settings-vault-path');
const btnChooseVault = document.getElementById('btn-choose-vault');
const btnReloadVault = document.getElementById('btn-reload-vault');
const btnMigrateVault = document.getElementById('btn-migrate-vault');
const toggleCloseTray = document.getElementById('toggle-close-tray');

const btnHelp = document.getElementById('btn-help');
const helpModalBackdrop = document.getElementById('help-modal-backdrop');
const helpModalClose = document.getElementById('help-modal-close');
const btnThemeToggle = document.getElementById('btn-theme-toggle');
const btnSidebarCollapse = document.getElementById('btn-sidebar-collapse');
const btnSidebarExpand = document.getElementById('btn-sidebar-expand');
const btnFocusMode = document.getElementById('btn-focus-mode');
const btnBubbleMode = document.getElementById('btn-bubble-mode');
const btnBubbleExpand = document.getElementById('btn-bubble-expand');
const btnBubbleDaily = document.getElementById('btn-bubble-daily');
const btnBubbleNew = document.getElementById('btn-bubble-new');
const btnHistoryBack = document.getElementById('btn-history-back');
const btnHistoryForward = document.getElementById('btn-history-forward');
const btnDailyNote = document.getElementById('btn-daily-note');
const btnQuickSearch = document.getElementById('btn-quick-search');
const btnNewFolder = document.getElementById('btn-new-folder');
const folderModalBackdrop = document.getElementById('folder-modal-backdrop');
const folderModalTitle = document.getElementById('folder-modal-title');
const folderModalInput = document.getElementById('folder-modal-input');
const folderModalCancel = document.getElementById('folder-modal-cancel');
const folderModalSave = document.getElementById('folder-modal-save');
const btnEmptyTrash = document.getElementById('btn-empty-trash');
const folderListEl = document.getElementById('folder-list');
const tagListEl = document.getElementById('tag-list');

const currentViewTitle = document.getElementById('current-view-title');
const btnNewNote = document.getElementById('btn-new-note');
const btnEmptyNewNote = document.getElementById('btn-empty-new-note');
const inlineSearch = document.getElementById('inline-search');
const sortTrigger = document.getElementById('sort-trigger');
const sortLabel = document.getElementById('sort-label');
const noteListEl = document.getElementById('note-list');

const editorEmptyState = document.getElementById('editor-empty-state');
const editorContainer = document.getElementById('editor-container');
const editorSurface = document.getElementById('editor-surface');
const folderTrigger = document.getElementById('folder-trigger');
const folderTriggerLabel = document.getElementById('folder-trigger-label');
const saveStatusEl = document.getElementById('save-status');
const btnRestoreNote = document.getElementById('btn-restore-note');
const btnPinNote = document.getElementById('btn-pin-note');
const btnExportNote = document.getElementById('btn-export-note');
const btnDeleteNote = document.getElementById('btn-delete-note');

const noteTitleInput = document.getElementById('note-title-input');
const noteTagsPills = document.getElementById('note-tags-pills');
const noteTagInput = document.getElementById('note-tag-input');
const noteEditorEl = document.getElementById('note-editor');
const wordCountEl = document.getElementById('word-count');
const taskProgressFooter = document.getElementById('task-progress-footer');
const noteUpdatedEl = document.getElementById('note-updated');
const dropOverlay = document.getElementById('drop-overlay');
const contextMenuEl = document.getElementById('context-menu');
const wikiPopoverEl = document.getElementById('wiki-popover');

const cpBackdrop = document.getElementById('command-palette-backdrop');
const cpInput = document.getElementById('cp-input');
const cpResults = document.getElementById('cp-results');

const SORT_OPTIONS = [
  { value: 'updatedAt', label: 'Recent' },
  { value: 'createdAt', label: 'Newest' },
  { value: 'title', label: 'A–Z' }
];

let searchQuery = '';
let saveTimer = null;
let titleSaveTimer = null;
let pendingSave = null;
let pendingTitle = null;
let lastRenderedNoteId = null;
let lastSaveFailed = false;

// Vault persistence hooks
store.setPersistHooks({
  onSaveNote: async (note, folderName) => {
    const vp = store.getState().vaultPath;
    if (!isNative() || !vp) { lastSaveFailed = false; return; }
    try {
      const path = await saveNoteToVault(vp, note, folderName);
      if (path) note.filePath = path;
      lastSaveFailed = false;
    } catch (e) {
      console.error('Vault save failed:', e);
      lastSaveFailed = true;
    }
  },
  onDeleteNote: async (note) => {
    if (isNative() && note.filePath) {
      await deleteNoteFile(note.filePath);
    }
  },
  onCreateFolder: async (name) => {
    const vp = store.getState().vaultPath;
    if (isNative() && vp) await ensureFolderInVault(vp, name);
  },
  onRenameFolder: async (oldName, newName) => {
    const vp = store.getState().vaultPath;
    if (isNative() && vp) await renameFolderInVault(vp, oldName, newName);
  },
  onDeleteFolder: async (name) => {
    const vp = store.getState().vaultPath;
    if (isNative() && vp) await deleteFolderInVault(vp, name);
  },
  onRestoreSnapshot: async (s) => {
    if (isNative() && s.vaultPath) {
      await migrateNotesToVault(s.vaultPath, s);
    }
  }
});

async function flushPendingSave() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (titleSaveTimer) {
    clearTimeout(titleSaveTimer);
    titleSaveTimer = null;
    if (pendingTitle) {
      store.updateNote(pendingTitle.noteId, { title: pendingTitle.title });
      pendingTitle = null;
    }
  }
  if (pendingSave) {
    const { noteId, content } = pendingSave;
    pendingSave = null;
    saveStatusEl.textContent = 'Saving...';
    store.updateNote(noteId, { content });
  }
  // Wait for any in-flight vault writes to finish before we report saved.
  try {
    await store.flush();
    saveStatusEl.textContent = lastSaveFailed ? 'Save failed' : 'Saved';
  } catch {
    saveStatusEl.textContent = 'Save failed';
  }
}

window.addEventListener('beforeunload', () => { flushPendingSave(); });

// Bubble Mode & System Tray
const bubble = createBubbleController({
  appShell,
  getCloseToTray: () => store.getState().closeToTray,
  onBeforeHideOrExit: async () => flushPendingSave(),
  onOpenDailyNote: () => openDailyNote(),
  onModeChange: () => flushPendingSave()
});

function openDailyNote() {
  flushPendingSave();
  const { created } = store.openOrCreateDailyNote();
  noteEditorEl.focus();
  if (created) showToast("Created today's Daily Note");
}

// Wiki-link autocomplete popover
function closeWikiPopover() {
  wikiPopoverEl.classList.add('hidden');
}

function openWikiPopover(query, rect) {
  const q = query.trim().toLowerCase();
  const notes = store.getState().notes.filter((n) => !n.trashed);
  const matches = notes
    .filter((n) => !q || (n.title || 'Untitled').toLowerCase().includes(q))
    .slice(0, 6);

  wikiPopoverEl.innerHTML = '';
  for (const n of matches) {
    const title = n.title || 'Untitled';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dropdown-option';
    btn.textContent = title;
    btn.onmousedown = (e) => {
      e.preventDefault();
      richEditor.insertWikiLink(title);
      closeWikiPopover();
    };
    wikiPopoverEl.appendChild(btn);
  }

  if (q && !matches.some((n) => (n.title || '').toLowerCase() === q)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dropdown-option';
    btn.textContent = `Create "${query.trim()}"`;
    btn.onmousedown = (e) => {
      e.preventDefault();
      const newTitle = query.trim();
      richEditor.insertWikiLink(newTitle);
      closeWikiPopover();
    };
    wikiPopoverEl.appendChild(btn);
  }

  if (!wikiPopoverEl.children.length) {
    closeWikiPopover();
    return;
  }

  wikiPopoverEl.classList.remove('hidden');
  const left = Math.min(rect.left, window.innerWidth - 260);
  const top = Math.min(rect.bottom + 6, window.innerHeight - 230);
  wikiPopoverEl.style.left = `${Math.max(8, left)}px`;
  wikiPopoverEl.style.top = `${Math.max(8, top)}px`;
}

function openWikiLinkByTitle(title) {
  flushPendingSave();
  const clean = title.trim();
  const existing = store.getState().notes.find(
    (n) => !n.trashed && (n.title || '').toLowerCase() === clean.toLowerCase()
  );
  if (existing) {
    store.setView('all');
    store.selectNote(existing.id);
  } else {
    store.createNote(null, { title: clean, content: '<p></p>' });
    showToast(`Created "${clean}"`);
  }
}

const richEditor = initRichEditor(noteEditorEl, {
  onChange: (html) => {
    const active = getActiveNote();
    if (!active || active.trashed) return;
    pendingSave = { noteId: active.id, content: html };
    saveStatusEl.textContent = 'Saving...';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushPendingSave, 180);
    updateFooterStats(html);
  },
  onImagePaste: async (blob) => {
    try {
      const result = await saveImageAttachment(store.getState().vaultPath, blob);
      showToast(store.getState().vaultPath ? 'Image saved to attachments/' : 'Image pasted');
      return result;
    } catch (e) {
      console.error('Image paste failed:', e);
      showToast('Failed to save image');
      return null;
    }
  },
  onWikiQuery: openWikiPopover,
  onWikiClose: closeWikiPopover,
  onOpenWikiLink: openWikiLinkByTitle,
  onOpenExternalLink: (url) => openExternal(url)
});

function getActiveNote() {
  const s = store.getState();
  return s.notes.find((n) => n.id === s.activeNoteId) || null;
}

function stripHtml(html) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html || '';
  return (tmp.textContent || tmp.innerText || '').trim();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTime(ts) {
  const diff = Date.now() - ts;
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function updateFooterStats(html) {
  const text = stripHtml(html);
  const words = text ? text.split(/\s+/).length : 0;
  const chars = text.length;
  const mins = Math.max(1, Math.ceil(words / 220));
  wordCountEl.textContent = words === 0
    ? '0 words'
    : `${words} ${words === 1 ? 'word' : 'words'} · ${chars} chars · ~${mins} min read`;

  const tasks = getChecklistStats(html);
  if (tasks.total > 0) {
    taskProgressFooter.textContent = `☑ ${tasks.done}/${tasks.total}`;
    taskProgressFooter.classList.remove('hidden');
  } else {
    taskProgressFooter.classList.add('hidden');
  }
}

// Context Menu
function hideContextMenu() {
  contextMenuEl.classList.add('hidden');
}

function showContextMenu(x, y, items) {
  contextMenuEl.innerHTML = '';
  for (const item of items) {
    if (item.divider) {
      const d = document.createElement('div');
      d.className = 'ctx-divider';
      contextMenuEl.appendChild(d);
      continue;
    }
    const btn = document.createElement('button');
    btn.className = `ctx-item${item.danger ? ' danger' : ''}`;
    btn.textContent = item.label;
    btn.onclick = () => {
      hideContextMenu();
      item.onClick();
    };
    contextMenuEl.appendChild(btn);
  }
  contextMenuEl.classList.remove('hidden');
  const rect = contextMenuEl.getBoundingClientRect();
  contextMenuEl.style.left = `${Math.max(8, Math.min(x, window.innerWidth - rect.width - 8))}px`;
  contextMenuEl.style.top = `${Math.max(8, Math.min(y, window.innerHeight - rect.height - 8))}px`;
}

document.addEventListener('click', (e) => {
  if (!contextMenuEl.contains(e.target)) hideContextMenu();
  if (!wikiPopoverEl.contains(e.target)) closeWikiPopover();
});

// Export Note as true Markdown
function exportNoteAsMarkdown(note) {
  if (!note) return;
  flushPendingSave();
  const latest = store.getState().notes.find((n) => n.id === note.id) || note;
  const tagsLine = latest.tags.length ? `\n\nTags: ${latest.tags.map((t) => `#${t}`).join(' ')}` : '';
  const bodyMd = htmlToMarkdown(latest.content);
  const md = `# ${latest.title || 'Untitled'}${tagsLine}\n\n${bodyMd}\n`;
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(latest.title || 'untitled').replace(/[^a-z0-9-_ ]/gi, '_')}.md`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Exported Markdown');
}

function render() {
  const s = store.getState();
  document.documentElement.setAttribute('data-theme', s.theme);
  appShell.classList.toggle('focus-mode', Boolean(s.focusMode));
  btnFocusMode.classList.toggle('active', Boolean(s.focusMode));
  btnFocusMode.title = s.focusMode ? 'Exit Focus Mode (Ctrl+Shift+F)' : 'Focus Mode (Ctrl+Shift+F)';

  sidebar.classList.toggle('collapsed', s.sidebarCollapsed);
  btnSidebarExpand.classList.toggle('hidden', !s.sidebarCollapsed || s.focusMode);
  btnHistoryBack.disabled = !store.canGoBack();
  btnHistoryForward.disabled = !store.canGoForward();

  const currentSort = SORT_OPTIONS.find((o) => o.value === (s.sortBy || 'updatedAt'));
  sortLabel.textContent = currentSort ? currentSort.label : 'Recent';

  // Counts
  const activeNotes = s.notes.filter((n) => !n.trashed);
  document.getElementById('count-all').textContent = activeNotes.length;
  document.getElementById('count-pinned').textContent = activeNotes.filter((n) => n.pinned).length;
  document.getElementById('count-trash').textContent = s.notes.filter((n) => n.trashed).length;

  // Nav active state
  document.querySelectorAll('.nav-item[data-view]').forEach((el) => {
    el.classList.toggle('active', el.dataset.view === s.activeView);
  });

  // Folders
  folderListEl.innerHTML = '';
  for (const f of s.folders) {
    const count = activeNotes.filter((n) => n.folderId === f.id).length;
    const btn = document.createElement('button');
    btn.className = `nav-item ${s.activeView === `folder:${f.id}` ? 'active' : ''}`;
    btn.innerHTML = `
      <svg class="icon-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
      </svg>
      <span class="nav-label">${escapeHtml(f.name)}</span>
      <span class="folder-action-btn rename" title="Rename folder">✎</span>
      ${s.folders.length > 1 ? '<span class="folder-action-btn danger delete" title="Delete folder">&times;</span>' : ''}
      <span class="nav-count">${count}</span>
    `;
    btn.onclick = (e) => {
      flushPendingSave();
      if (e.target.classList.contains('delete')) {
        e.stopPropagation();
        const snap = store.deleteFolder(f.id);
        if (snap) showToast(`Deleted "${f.name}"`, { undoSnapshot: snap });
        return;
      }
      if (e.target.classList.contains('rename')) {
        e.stopPropagation();
        openFolderModal('rename', f);
        return;
      }
      store.setView(`folder:${f.id}`);
    };
    btn.oncontextmenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const items = [
        {
          label: 'New Note in Folder',
          onClick: () => {
            flushPendingSave();
            store.createNote(f.id);
            noteTitleInput.focus();
          }
        },
        { label: 'Rename Folder', onClick: () => openFolderModal('rename', f) }
      ];
      if (s.folders.length > 1) {
        items.push({ divider: true });
        items.push({
          label: 'Delete Folder',
          danger: true,
          onClick: () => {
            flushPendingSave();
            const snap = store.deleteFolder(f.id);
            if (snap) showToast(`Deleted "${f.name}"`, { undoSnapshot: snap });
          }
        });
      }
      showContextMenu(e.clientX, e.clientY, items);
    };
    folderListEl.appendChild(btn);
  }

  // Tags
  tagListEl.innerHTML = '';
  for (const [tag] of store.getAllTags()) {
    const pill = document.createElement('button');
    pill.className = `tag-pill ${s.activeView === `tag:${tag}` ? 'active' : ''}`;
    pill.textContent = `#${tag}`;
    pill.onclick = () => {
      flushPendingSave();
      store.setView(`tag:${tag}`);
    };
    tagListEl.appendChild(pill);
  }

  // View Title & Empty Trash
  const isTrashView = s.activeView === 'trash';
  btnEmptyTrash.classList.toggle('hidden', !isTrashView || s.notes.filter((n) => n.trashed).length === 0);
  if (s.activeView === 'all') currentViewTitle.textContent = 'All Notes';
  else if (s.activeView === 'pinned') currentViewTitle.textContent = 'Pinned';
  else if (s.activeView === 'trash') currentViewTitle.textContent = 'Trash';
  else if (s.activeView.startsWith('folder:')) {
    const f = s.folders.find((x) => x.id === s.activeView.slice(7));
    currentViewTitle.textContent = f ? f.name : 'Folder';
  } else if (s.activeView.startsWith('tag:')) {
    currentViewTitle.textContent = `#${s.activeView.slice(4)}`;
  }

  // Note List
  const filtered = store.getFilteredNotes(searchQuery);
  noteListEl.innerHTML = '';
  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-list-msg';
    empty.textContent = searchQuery
      ? 'No matching notes'
      : isTrashView
        ? 'Trash is empty'
        : 'No notes here yet';
    noteListEl.appendChild(empty);
  }
  for (const note of filtered) {
    const card = document.createElement('div');
    card.className = `note-card ${note.id === s.activeNoteId ? 'active' : ''}`;
    const preview = stripHtml(note.content) || 'No additional text';
    const tasks = getChecklistStats(note.content);
    const taskBadge = tasks.total > 0 ? `<span class="task-progress">${tasks.done}/${tasks.total}</span>` : '';
    card.innerHTML = `
      <div class="note-card-top">
        <span class="note-card-title">${escapeHtml(note.title || 'Untitled')}</span>
        ${note.pinned ? '<span class="note-card-pin" title="Pinned">★</span>' : ''}
      </div>
      <div class="note-card-preview">${escapeHtml(preview)}</div>
      <div class="note-card-meta">
        <span>${formatTime(note.updatedAt)}</span>
        <span>${taskBadge} ${note.tags.slice(0, 2).map((t) => `#${t}`).join(' ')}</span>
      </div>
    `;
    card.onclick = () => {
      flushPendingSave();
      store.selectNote(note.id);
    };
    card.oncontextmenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const items = note.trashed
        ? [
            {
              label: 'Restore Note',
              onClick: () => {
                store.restoreNote(note.id);
                showToast('Restored from Trash');
              }
            },
            { divider: true },
            {
              label: 'Delete Permanently',
              danger: true,
              onClick: () => {
                flushPendingSave();
                const res = store.trashNote(note.id);
                if (res) showToast('Deleted permanently', { undoSnapshot: res.snapshot });
              }
            }
          ]
        : [
            {
              label: note.pinned ? 'Unpin Note' : 'Pin Note',
              onClick: () => {
                const pinned = store.togglePin(note.id);
                showToast(pinned ? 'Note pinned' : 'Note unpinned');
              }
            },
            {
              label: 'Duplicate Note',
              onClick: () => {
                flushPendingSave();
                store.duplicateNote(note.id);
                showToast('Note duplicated');
              }
            },
            { label: 'Export Markdown', onClick: () => exportNoteAsMarkdown(note) },
            { divider: true },
            {
              label: 'Move to Trash',
              danger: true,
              onClick: () => {
                flushPendingSave();
                const res = store.trashNote(note.id);
                if (res) showToast('Moved to Trash', { undoSnapshot: res.snapshot });
              }
            }
          ];
      showContextMenu(e.clientX, e.clientY, items);
    };
    noteListEl.appendChild(card);
  }

  // Editor
  const active = getActiveNote();
  if (!active) {
    editorEmptyState.classList.remove('hidden');
    editorContainer.classList.add('hidden');
    lastRenderedNoteId = null;
  } else {
    editorEmptyState.classList.add('hidden');
    editorContainer.classList.remove('hidden');

    const noteChanged = lastRenderedNoteId !== active.id;
    lastRenderedNoteId = active.id;

    if (noteChanged) {
      editorSurface.classList.remove('note-enter');
      void editorSurface.offsetWidth;
      editorSurface.classList.add('note-enter');
    }

    if (noteChanged || document.activeElement !== noteTitleInput) {
      noteTitleInput.value = active.title;
    }
    if (noteChanged || (document.activeElement !== noteEditorEl && !noteEditorEl.contains(document.activeElement))) {
      noteEditorEl.innerHTML = active.content;
      hydrateImages(noteEditorEl, s.vaultPath);
    }

    const activeFolder = s.folders.find((f) => f.id === active.folderId) || s.folders[0];
    folderTriggerLabel.textContent = activeFolder ? activeFolder.name : 'Inbox';

    noteTagsPills.innerHTML = '';
    for (const t of active.tags) {
      const chip = document.createElement('span');
      chip.className = 'note-tag-chip';
      chip.innerHTML = `#${escapeHtml(t)} <button title="Remove tag">&times;</button>`;
      chip.querySelector('button').onclick = () => store.removeTagFromNote(active.id, t);
      noteTagsPills.appendChild(chip);
    }

    noteTitleInput.readOnly = active.trashed;
    noteEditorEl.contentEditable = active.trashed ? 'false' : 'true';
    btnRestoreNote.classList.toggle('hidden', !active.trashed);
    btnPinNote.classList.toggle('active', active.pinned);
    btnDeleteNote.title = active.trashed ? 'Delete permanently' : 'Move to Trash';
    updateFooterStats(active.content);
    noteUpdatedEl.textContent = `Updated ${formatTime(active.updatedAt)}`;
  }

  // Settings panel sync
  settingsVaultPath.textContent = s.vaultPath || 'Not set (using local browser storage)';
  toggleCloseTray.checked = Boolean(s.closeToTray);
  btnMigrateVault.classList.toggle('hidden', !s.vaultPath);
}

// Vault loading helpers
async function reloadVaultFromDisk(silent = false) {
  const vp = store.getState().vaultPath;
  if (!isNative() || !vp) return;
  try {
    flushPendingSave();
    const data = await loadVault(vp);
    if (data) {
      store.replaceWithVault(vp, data);
      if (!silent) showToast('Vault reloaded');
    }
  } catch (e) {
    console.error('Vault reload failed:', e);
    if (!silent) showToast('Could not read vault folder');
  }
}

// Event Listeners
document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    flushPendingSave();
    store.setView(btn.dataset.view);
  });
});

btnDailyNote.addEventListener('click', openDailyNote);
btnBubbleDaily.addEventListener('click', openDailyNote);
btnBubbleNew.addEventListener('click', () => {
  flushPendingSave();
  store.createNote();
  noteTitleInput.focus();
});
btnBubbleMode.addEventListener('click', () => {
  bubble.toggleBubbleMode().catch((e) => {
    console.error('Bubble mode error:', e);
    showToast('Bubble mode failed');
  });
});
btnBubbleExpand.addEventListener('click', () => bubble.exitBubbleMode());
btnHistoryBack.addEventListener('click', () => { flushPendingSave(); store.goBack(); });
btnHistoryForward.addEventListener('click', () => { flushPendingSave(); store.goForward(); });

btnSettings.addEventListener('click', () => settingsModalBackdrop.classList.remove('hidden'));
settingsModalClose.addEventListener('click', () => settingsModalBackdrop.classList.add('hidden'));
settingsModalBackdrop.addEventListener('click', (e) => {
  if (e.target === settingsModalBackdrop) settingsModalBackdrop.classList.add('hidden');
});

btnChooseVault.addEventListener('click', async () => {
  if (!isNative()) {
    showToast('Available in the desktop .exe app');
    return;
  }
  const dir = await pickFolder('Choose your bubblenote Markdown folder');
  if (!dir) return;
  flushPendingSave();
  revokeAllAssetUrls();
  const prevState = structuredClone(store.getState());
  const data = await loadVault(dir);
  if (data) {
    store.replaceWithVault(dir, data);
    if (data.notes.length === 0 && prevState.notes.length > 0 && !prevState.vaultPath) {
      await migrateNotesToVault(dir, prevState);
      const reloaded = await loadVault(dir);
      if (reloaded) store.replaceWithVault(dir, reloaded);
      showToast('Migrated notes to vault');
    } else {
      showToast('Vault connected');
    }
  }
});

btnReloadVault.addEventListener('click', () => reloadVaultFromDisk(false));
btnMigrateVault.addEventListener('click', async () => {
  const vp = store.getState().vaultPath;
  if (!isNative() || !vp) return;
  const count = await migrateNotesToVault(vp, store.getState());
  showToast(`Synced ${count} note(s) to disk`);
});

toggleCloseTray.addEventListener('change', (e) => {
  store.setCloseToTray(e.target.checked);
});

btnHelp.addEventListener('click', () => helpModalBackdrop.classList.remove('hidden'));
helpModalClose.addEventListener('click', () => helpModalBackdrop.classList.add('hidden'));
helpModalBackdrop.addEventListener('click', (e) => {
  if (e.target === helpModalBackdrop) helpModalBackdrop.classList.add('hidden');
});

btnThemeToggle.addEventListener('click', () => {
  const next = store.getState().theme === 'light' ? 'dark' : 'light';
  store.setTheme(next);
});

btnSidebarCollapse.addEventListener('click', () => store.toggleSidebar());
btnSidebarExpand.addEventListener('click', () => store.toggleSidebar());
btnFocusMode.addEventListener('click', () => store.toggleFocusMode());

btnNewNote.addEventListener('click', () => {
  flushPendingSave();
  store.createNote();
  noteTitleInput.focus();
});

btnEmptyNewNote.addEventListener('click', () => {
  flushPendingSave();
  store.createNote();
  noteTitleInput.focus();
});

sortTrigger.addEventListener('click', (e) => {
  e.stopPropagation();
  const s = store.getState();
  openDropdown(sortTrigger, SORT_OPTIONS, s.sortBy || 'updatedAt', (val) => {
    store.setSortBy(val);
  });
});

folderTrigger.addEventListener('click', (e) => {
  e.stopPropagation();
  const active = getActiveNote();
  if (!active) return;
  const s = store.getState();
  const options = s.folders.map((f) => ({ value: f.id, label: f.name }));
  openDropdown(folderTrigger, options, active.folderId, (folderId) => {
    store.updateNote(active.id, { folderId });
    showToast('Moved note');
  });
});

// Folder Modal
let folderModalState = { mode: 'create', folderId: null };

function openFolderModal(mode, folder = null) {
  folderModalState = { mode, folderId: folder?.id || null };
  folderModalTitle.textContent = mode === 'rename' ? 'Rename Folder' : 'New Folder';
  folderModalInput.value = folder ? folder.name : '';
  folderModalBackdrop.classList.remove('hidden');
  folderModalInput.focus();
  folderModalInput.select();
}

function closeFolderModal() {
  folderModalBackdrop.classList.add('hidden');
}

function submitFolderModal() {
  const val = folderModalInput.value.trim();
  if (!val) return;
  if (folderModalState.mode === 'rename' && folderModalState.folderId) {
    store.renameFolder(folderModalState.folderId, val);
    showToast('Folder renamed');
  } else {
    const id = store.addFolder(val);
    if (id) {
      store.setView(`folder:${id}`);
      showToast(`Created "${val}"`);
    }
  }
  closeFolderModal();
}

btnNewFolder.addEventListener('click', () => openFolderModal('create'));
folderModalCancel.addEventListener('click', closeFolderModal);
folderModalSave.addEventListener('click', submitFolderModal);
folderModalBackdrop.addEventListener('click', (e) => {
  if (e.target === folderModalBackdrop) closeFolderModal();
});
folderModalInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); submitFolderModal(); }
  else if (e.key === 'Escape') closeFolderModal();
});

btnEmptyTrash.addEventListener('click', () => {
  flushPendingSave();
  const snap = store.emptyTrash();
  if (snap) showToast('Trash emptied', { undoSnapshot: snap });
});

btnRestoreNote.addEventListener('click', () => {
  const active = getActiveNote();
  if (active) {
    store.restoreNote(active.id);
    showToast('Restored from Trash');
  }
});

inlineSearch.addEventListener('input', (e) => {
  searchQuery = e.target.value;
  render();
});

noteTitleInput.addEventListener('input', (e) => {
  const active = getActiveNote();
  if (!active || active.trashed) return;
  clearTimeout(titleSaveTimer);
  const value = e.target.value;
  pendingTitle = { noteId: active.id, title: value };
  titleSaveTimer = setTimeout(() => {
    store.updateNote(active.id, { title: value });
    pendingTitle = null;
  }, 200);
});

noteTitleInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    noteEditorEl.focus();
  }
});

noteTagInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && noteTagInput.value.trim()) {
    e.preventDefault();
    const active = getActiveNote();
    if (active) {
      store.addTagToNote(active.id, noteTagInput.value);
      noteTagInput.value = '';
    }
  }
});

btnPinNote.addEventListener('click', () => {
  const active = getActiveNote();
  if (active) {
    const pinned = store.togglePin(active.id);
    showToast(pinned ? 'Note pinned' : 'Note unpinned');
  }
});

btnDeleteNote.addEventListener('click', () => {
  const active = getActiveNote();
  if (active) {
    flushPendingSave();
    const res = store.trashNote(active.id);
    if (res) {
      showToast(res.wasTrashed ? 'Deleted permanently' : 'Moved to Trash', { undoSnapshot: res.snapshot });
    }
  }
});

btnExportNote.addEventListener('click', () => exportNoteAsMarkdown(getActiveNote()));

// Formatting Bar + Live Active State Sync
function updateFormattingState() {
  const states = richEditor.getActiveStates();
  document.querySelectorAll('.fmt-btn[data-cmd]').forEach((btn) => {
    btn.classList.toggle('active', Boolean(states[btn.dataset.cmd]));
  });
}

document.addEventListener('selectionchange', () => {
  if (document.activeElement === noteEditorEl || noteEditorEl.contains(document.activeElement)) {
    updateFormattingState();
  }
});

document.querySelectorAll('.fmt-btn[data-cmd]').forEach((btn) => {
  btn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    richEditor.exec(btn.dataset.cmd);
    updateFormattingState();
  });
});

// Keyboard-driven Command Palette
let cpItems = [];
let cpSelectedIndex = 0;

function openCommandPalette() {
  flushPendingSave();
  cpBackdrop.classList.remove('hidden');
  cpInput.value = '';
  cpSelectedIndex = 0;
  renderCommandPalette('');
  cpInput.focus();
}

function closeCommandPalette() {
  cpBackdrop.classList.add('hidden');
}

function renderCommandPalette(q) {
  const query = q.trim().toLowerCase();
  const s = store.getState();
  const notes = s.notes.filter((n) => !n.trashed);
  const matchingNotes = (query
    ? notes.filter((n) =>
        n.title.toLowerCase().includes(query) ||
        stripHtml(n.content).toLowerCase().includes(query) ||
        n.tags.some((t) => t.includes(query))
      )
    : notes
  ).slice(0, 8);

  const actions = [
    { title: "Today's Daily Note", sub: 'Ctrl + D', run: openDailyNote },
    { title: 'New Note', sub: 'Ctrl + N', run: () => { store.createNote(); noteTitleInput.focus(); } },
    { title: 'Toggle Mini Bubble Mode', sub: 'Always on Top', run: () => bubble.toggleBubbleMode() },
    { title: 'New Folder', sub: 'Action', run: () => openFolderModal('create') },
    { title: s.focusMode ? 'Exit Focus Mode' : 'Enter Focus Mode', sub: 'Ctrl + Shift + F', run: () => store.toggleFocusMode() },
    { title: s.theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode', sub: 'Ctrl + Shift + L', run: () => store.setTheme(s.theme === 'light' ? 'dark' : 'light') },
    { title: 'Export Current Note (.md)', sub: 'Markdown', run: () => exportNoteAsMarkdown(getActiveNote()) },
    { title: 'Reload Vault from Disk', sub: 'Sync', run: () => reloadVaultFromDisk(false) },
    { title: 'Open Settings', sub: 'Vault & Tray', run: () => settingsModalBackdrop.classList.remove('hidden') }
  ].filter((a) => !query || a.title.toLowerCase().includes(query));

  cpItems = [];
  cpResults.innerHTML = '';

  if (matchingNotes.length) {
    const lbl = document.createElement('div');
    lbl.className = 'cp-group-label';
    lbl.textContent = 'Notes';
    cpResults.appendChild(lbl);

    for (const n of matchingNotes) {
      const folder = s.folders.find((f) => f.id === n.folderId);
      const idx = cpItems.length;
      const run = () => {
        store.setView('all');
        store.selectNote(n.id);
        closeCommandPalette();
      };
      cpItems.push({ run });

      const item = document.createElement('div');
      item.className = `cp-item${idx === cpSelectedIndex ? ' selected' : ''}`;
      item.innerHTML = `
        <span class="cp-item-title">${escapeHtml(n.title || 'Untitled')}</span>
        <span class="cp-item-sub">${folder ? escapeHtml(folder.name) + ' · ' : ''}${formatTime(n.updatedAt)}</span>
      `;
      item.onclick = run;
      cpResults.appendChild(item);
    }
  }

  if (actions.length) {
    const lbl = document.createElement('div');
    lbl.className = 'cp-group-label';
    lbl.textContent = 'Actions';
    cpResults.appendChild(lbl);

    for (const a of actions) {
      const idx = cpItems.length;
      const run = () => { closeCommandPalette(); a.run(); };
      cpItems.push({ run });

      const item = document.createElement('div');
      item.className = `cp-item${idx === cpSelectedIndex ? ' selected' : ''}`;
      item.innerHTML = `
        <span class="cp-item-title">${escapeHtml(a.title)}</span>
        <span class="cp-item-sub">${escapeHtml(a.sub)}</span>
      `;
      item.onclick = run;
      cpResults.appendChild(item);
    }
  }

  if (cpItems.length === 0) {
    cpResults.innerHTML = '<div class="empty-list-msg">No matching notes or commands</div>';
  }
}

function updateCpHighlight() {
  cpResults.querySelectorAll('.cp-item').forEach((el, i) => {
    const sel = i === cpSelectedIndex;
    el.classList.toggle('selected', sel);
    if (sel) el.scrollIntoView({ block: 'nearest' });
  });
}

btnQuickSearch.addEventListener('click', openCommandPalette);
cpBackdrop.addEventListener('click', (e) => {
  if (e.target === cpBackdrop) closeCommandPalette();
});
cpInput.addEventListener('input', (e) => {
  cpSelectedIndex = 0;
  renderCommandPalette(e.target.value);
});
cpInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' && cpItems.length) {
    e.preventDefault();
    cpSelectedIndex = (cpSelectedIndex + 1) % cpItems.length;
    updateCpHighlight();
  } else if (e.key === 'ArrowUp' && cpItems.length) {
    e.preventDefault();
    cpSelectedIndex = (cpSelectedIndex - 1 + cpItems.length) % cpItems.length;
    updateCpHighlight();
  } else if (e.key === 'Enter' && cpItems[cpSelectedIndex]) {
    e.preventDefault();
    cpItems[cpSelectedIndex].run();
  }
});

// Drag & Drop .md / .txt Import
let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (e.dataTransfer?.types?.includes('Files')) {
    e.preventDefault();
    dragDepth++;
    dropOverlay.classList.remove('hidden');
  }
});
window.addEventListener('dragover', (e) => {
  if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.add('hidden');
});
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.add('hidden');
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  if (!/\.(md|markdown|txt)$/i.test(file.name)) {
    showToast('Drop a .md or .txt file');
    return;
  }
  const text = await file.text();
  const title = file.name.replace(/\.(md|markdown|txt)$/i, '');
  flushPendingSave();
  store.createNote(null, { title, content: markdownToHtml(text) });
  showToast(`Imported "${title}"`);
});

// Disable browser context menu outside editable fields
document.addEventListener('contextmenu', (e) => {
  if (!e.target.closest('input, textarea, [contenteditable="true"]')) {
    e.preventDefault();
  }
});

// Global Shortcuts
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();

  if (mod && key === 's') {
    e.preventDefault();
    flushPendingSave();
    showToast('All changes saved');
  } else if (mod && ['p', 'r'].includes(key)) {
    e.preventDefault();
  } else if (mod && key === 'k') {
    e.preventDefault();
    cpBackdrop.classList.contains('hidden') ? openCommandPalette() : closeCommandPalette();
  } else if (mod && key === 'd') {
    e.preventDefault();
    openDailyNote();
  } else if (mod && key === 'n') {
    e.preventDefault();
    flushPendingSave();
    store.createNote();
    noteTitleInput.focus();
  } else if (mod && e.key === '\\') {
    e.preventDefault();
    store.toggleSidebar();
  } else if (mod && e.shiftKey && key === 'f') {
    e.preventDefault();
    store.toggleFocusMode();
  } else if (mod && e.shiftKey && key === 'l') {
    e.preventDefault();
    store.setTheme(store.getState().theme === 'light' ? 'dark' : 'light');
  } else if (e.altKey && e.key === 'ArrowLeft') {
    e.preventDefault();
    flushPendingSave();
    store.goBack();
  } else if (e.altKey && e.key === 'ArrowRight') {
    e.preventDefault();
    flushPendingSave();
    store.goForward();
  } else if (e.key === 'Escape') {
    if (!wikiPopoverEl.classList.contains('hidden')) closeWikiPopover();
    else if (!cpBackdrop.classList.contains('hidden')) closeCommandPalette();
    else if (!settingsModalBackdrop.classList.contains('hidden')) settingsModalBackdrop.classList.add('hidden');
    else if (!folderModalBackdrop.classList.contains('hidden')) closeFolderModal();
    else if (!helpModalBackdrop.classList.contains('hidden')) helpModalBackdrop.classList.add('hidden');
    else if (!contextMenuEl.classList.contains('hidden')) hideContextMenu();
  }
});

// Boot
store.subscribe(render);
render();
bubble.initTray();

if (isNative() && store.getState().vaultPath) {
  reloadVaultFromDisk(true);
}
