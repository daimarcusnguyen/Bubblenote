const STORAGE_KEY = 'bubblenote_v1';
const META_KEY = 'bubblenote_meta_v2';

const DEFAULT_META = {
  theme: 'light',
  sortBy: 'updatedAt',
  vaultPath: '',
  closeToTray: true
};

const DEFAULT_STATE = {
  theme: 'light',
  sortBy: 'updatedAt',
  vaultPath: '',
  closeToTray: true,
  folders: [
    { id: 'inbox', name: 'Inbox' },
    { id: 'personal', name: 'Personal' },
    { id: 'work', name: 'Work' }
  ],
  notes: [
    {
      id: 'welcome-note',
      title: 'Welcome to bubblenote',
      content: `<p>Fast local notes with zero clutter. Everything saves automatically to this device — or directly to a local <code>.md</code> folder in Settings.</p>
<ul>
  <li>Type <code># </code>, <code>- </code>, <code>1. </code>, <code>&gt; </code>, or <code>[] </code> to format as you write.</li>
  <li><code>Ctrl+D</code> opens today's Daily Note. Type <code>[[</code> to link another note.</li>
  <li><code>Ctrl+V</code> pastes screenshots directly into your note.</li>
  <li><code>Ctrl+K</code> opens quick search &amp; commands. <code>Ctrl+Shift+F</code> toggles focus mode.</li>
</ul>
<div class="bn-task"><span class="bn-task-check" contenteditable="false"><input type="checkbox" /></span><span class="bn-task-text">Try Bubble Mode from the topbar or System Tray</span></div>`,
      folderId: 'inbox',
      tags: ['notes'],
      pinned: true,
      trashed: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  ],
  activeNoteId: 'welcome-note',
  activeView: 'all',
  sidebarCollapsed: false,
  focusMode: false
};

export function getChecklistStats(html) {
  const s = String(html || '');
  const tasks = s.match(/class="bn-task(?:\s+checked)?"/g);
  if (!tasks || !tasks.length) return { done: 0, total: 0 };
  const done = (s.match(/class="bn-task\s+checked"/g) || []).length;
  return { done, total: tasks.length };
}

export function getTodayTitle() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function createStore() {
  let state = loadState();
  const listeners = new Set();
  const history = state.activeNoteId ? [state.activeNoteId] : [];
  let historyIndex = history.length - 1;

  let persistHooks = {};

  // Tracks the most recent persist promise chain so we can wait for it on close.
  let pendingPersist = Promise.resolve();

  function persist(fn) {
    const p = Promise.resolve(fn()).catch(() => {});
    pendingPersist = pendingPersist.then(() => p);
    return p;
  }

  function flush() {
    return pendingPersist;
  }

  function setPersistHooks(hooks) {
    persistHooks = hooks || {};
  }

  function loadMeta() {
    try {
      const raw = localStorage.getItem(META_KEY);
      return raw ? { ...DEFAULT_META, ...JSON.parse(raw) } : { ...DEFAULT_META };
    } catch {
      return { ...DEFAULT_META };
    }
  }

  function saveMeta() {
    try {
      localStorage.setItem(
        META_KEY,
        JSON.stringify({
          theme: state.theme,
          sortBy: state.sortBy,
          vaultPath: state.vaultPath,
          closeToTray: state.closeToTray
        })
      );
    } catch {}
  }

  function loadState() {
    const meta = loadMeta();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...structuredClone(DEFAULT_STATE), ...meta };
      const parsed = JSON.parse(raw);
      return { ...structuredClone(DEFAULT_STATE), ...parsed, ...meta };
    } catch {
      return { ...structuredClone(DEFAULT_STATE), ...meta };
    }
  }

  function save() {
    saveMeta();
    // Always keep localStorage synced when not using an external vault
    if (!state.vaultPath) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (e) {
        console.error('Failed to save state:', e);
      }
    }
  }

  function notify() {
    listeners.forEach((fn) => fn(state));
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getState() {
    return state;
  }

  function pushHistory(noteId) {
    if (!noteId) return;
    if (history[historyIndex] === noteId) return;
    history.splice(historyIndex + 1);
    history.push(noteId);
    if (history.length > 40) history.shift();
    historyIndex = history.length - 1;
  }

  function canGoBack() {
    return historyIndex > 0;
  }

  function canGoForward() {
    return historyIndex < history.length - 1;
  }

  function goBack() {
    if (!canGoBack()) return;
    historyIndex--;
    const id = history[historyIndex];
    if (state.notes.some((n) => n.id === id)) {
      state.activeNoteId = id;
      const n = state.notes.find((x) => x.id === id);
      if (n?.trashed) state.activeView = 'trash';
      else if (state.activeView === 'trash') state.activeView = 'all';
      notify();
    }
  }

  function goForward() {
    if (!canGoForward()) return;
    historyIndex++;
    const id = history[historyIndex];
    if (state.notes.some((n) => n.id === id)) {
      state.activeNoteId = id;
      const n = state.notes.find((x) => x.id === id);
      if (n?.trashed) state.activeView = 'trash';
      else if (state.activeView === 'trash') state.activeView = 'all';
      notify();
    }
  }

  function createSnapshot() {
    return structuredClone({
      notes: state.notes,
      folders: state.folders,
      activeNoteId: state.activeNoteId,
      activeView: state.activeView
    });
  }

  function restoreSnapshot(snapshot) {
    if (!snapshot) return;
    state.notes = snapshot.notes;
    state.folders = snapshot.folders;
    state.activeNoteId = snapshot.activeNoteId;
    state.activeView = snapshot.activeView;
    save();
    notify();
    persist(() => persistHooks.onRestoreSnapshot?.(state));
  }

  function alignActiveNote() {
    const visible = getFilteredNotes();
    if (!visible.some((n) => n.id === state.activeNoteId)) {
      state.activeNoteId = visible[0]?.id || null;
    }
  }

  function replaceWithVault(vaultPath, { folders, notes }) {
    state.vaultPath = vaultPath;
    state.folders = folders;
    state.notes = notes;
    state.activeView = 'all';
    const sorted = getFilteredNotes();
    state.activeNoteId = sorted[0]?.id || null;
    if (state.activeNoteId) pushHistory(state.activeNoteId);
    saveMeta();
    notify();
  }

  function setVaultPath(vaultPath) {
    state.vaultPath = vaultPath || '';
    saveMeta();
    notify();
  }

  function setCloseToTray(value) {
    state.closeToTray = Boolean(value);
    saveMeta();
    notify();
  }

  function setTheme(theme) {
    state.theme = theme;
    save();
    notify();
  }

  function setSortBy(sortBy) {
    state.sortBy = sortBy;
    save();
    notify();
  }

  function toggleSidebar() {
    if (state.focusMode) {
      state.focusMode = false;
      state.sidebarCollapsed = false;
    } else {
      state.sidebarCollapsed = !state.sidebarCollapsed;
    }
    save();
    notify();
  }

  function toggleFocusMode() {
    state.focusMode = !state.focusMode;
    save();
    notify();
  }

  function setView(view) {
    state.activeView = view;
    alignActiveNote();
    save();
    notify();
  }

  function selectNote(id) {
    state.activeNoteId = id;
    pushHistory(id);
    save();
    notify();
  }

  function getFolderName(folderId) {
    return state.folders.find((f) => f.id === folderId)?.name || state.folders[0]?.name || 'Inbox';
  }

  function createNote(folderId = null, initialData = null) {
    const fallbackFolder = state.folders[0]?.id || 'inbox';
    const targetFolder = folderId
      || (state.activeView.startsWith('folder:') ? state.activeView.slice(7) : fallbackFolder);

    const note = {
      id: 'n_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title: initialData?.title || '',
      content: initialData?.content || '',
      folderId: targetFolder,
      tags: Array.isArray(initialData?.tags) ? initialData.tags : [],
      pinned: initialData?.pinned ?? (state.activeView === 'pinned'),
      trashed: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      filePath: null
    };
    state.notes.unshift(note);
    state.activeNoteId = note.id;
    pushHistory(note.id);
    if (state.activeView === 'trash') {
      state.activeView = 'all';
    }
    save();
    notify();
    persist(() => persistHooks.onSaveNote?.(note, getFolderName(note.folderId)));
    return note;
  }

  function openOrCreateDailyNote() {
    const title = getTodayTitle();
    const existing = state.notes.find(
      (n) => !n.trashed && n.title.toLowerCase() === title.toLowerCase()
    );
    if (existing) {
      state.activeView = 'all';
      selectNote(existing.id);
      return { note: existing, created: false };
    }

    let dailyFolder = state.folders.find((f) => f.name.toLowerCase() === 'daily');
    if (!dailyFolder) {
      const id = addFolder('Daily');
      dailyFolder = state.folders.find((f) => f.id === id);
    }

    const note = createNote(dailyFolder.id, {
      title,
      tags: ['daily'],
      content: `<p></p>`
    });
    state.activeView = 'all';
    notify();
    return { note, created: true };
  }

  function duplicateNote(id) {
    const original = state.notes.find((n) => n.id === id);
    if (!original) return null;
    const copy = {
      ...structuredClone(original),
      id: 'n_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      title: original.title ? `${original.title} (Copy)` : 'Untitled (Copy)',
      pinned: false,
      trashed: false,
      filePath: null,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    state.notes.unshift(copy);
    state.activeNoteId = copy.id;
    pushHistory(copy.id);
    save();
    notify();
    persist(() => persistHooks.onSaveNote?.(copy, getFolderName(copy.folderId)));
    return copy;
  }

  function updateNote(id, patch) {
    const note = state.notes.find((n) => n.id === id);
    if (!note) return;
    Object.assign(note, patch, { updatedAt: Date.now() });
    save();
    notify();
    persist(() => persistHooks.onSaveNote?.(note, getFolderName(note.folderId)));
  }

  function togglePin(id) {
    const note = state.notes.find((n) => n.id === id);
    if (!note) return false;
    note.pinned = !note.pinned;
    note.updatedAt = Date.now();
    alignActiveNote();
    save();
    notify();
    persist(() => persistHooks.onSaveNote?.(note, getFolderName(note.folderId)));
    return note.pinned;
  }

  function trashNote(id) {
    const note = state.notes.find((n) => n.id === id);
    if (!note) return null;
    const snapshot = createSnapshot();
    const wasTrashed = note.trashed;
    if (wasTrashed) {
      state.notes = state.notes.filter((n) => n.id !== id);
      persist(() => persistHooks.onDeleteNote?.(note));
    } else {
      note.trashed = true;
      note.pinned = false;
      persist(() => persistHooks.onSaveNote?.(note, getFolderName(note.folderId)));
    }
    alignActiveNote();
    save();
    notify();
    return { wasTrashed, snapshot };
  }

  function restoreNote(id) {
    const note = state.notes.find((n) => n.id === id);
    if (!note) return;
    note.trashed = false;
    note.updatedAt = Date.now();
    alignActiveNote();
    save();
    notify();
    persist(() => persistHooks.onSaveNote?.(note, getFolderName(note.folderId)));
  }

  function addFolder(name) {
    const trimmed = name.trim();
    if (!trimmed) return null;
    const id = 'f_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
    state.folders.push({ id, name: trimmed });
    save();
    notify();
    if (persistHooks.onCreateFolder) persistHooks.onCreateFolder(trimmed);
    return id;
  }

  function renameFolder(id, newName) {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const folder = state.folders.find((f) => f.id === id);
    if (!folder) return;
    const oldName = folder.name;
    folder.name = trimmed;
    save();
    notify();
    if (persistHooks.onRenameFolder) persistHooks.onRenameFolder(oldName, trimmed);
  }

  function deleteFolder(id) {
    if (state.folders.length <= 1) return null;
    const folder = state.folders.find((f) => f.id === id);
    const snapshot = createSnapshot();
    state.folders = state.folders.filter((f) => f.id !== id);
    const fallback = state.folders[0];
    state.notes.forEach((n) => {
      if (n.folderId === id) {
        n.folderId = fallback.id;
        persist(() => persistHooks.onSaveNote?.(n, fallback.name));
      }
    });
    if (state.activeView === `folder:${id}`) {
      state.activeView = 'all';
    }
    alignActiveNote();
    save();
    notify();
    if (folder) persist(() => persistHooks.onDeleteFolder?.(folder.name));
    return snapshot;
  }

  function emptyTrash() {
    const trashed = state.notes.filter((n) => n.trashed);
    if (trashed.length === 0) return null;
    const snapshot = createSnapshot();
    state.notes = state.notes.filter((n) => !n.trashed);
    alignActiveNote();
    save();
    notify();
    persist(() => trashed.forEach((n) => persistHooks.onDeleteNote?.(n)));
    return snapshot;
  }

  function addTagToNote(noteId, tag) {
    const clean = tag.trim().replace(/^#/, '').toLowerCase();
    if (!clean) return;
    const note = state.notes.find((n) => n.id === noteId);
    if (!note || note.tags.includes(clean)) return;
    note.tags.push(clean);
    note.updatedAt = Date.now();
    save();
    notify();
    persist(() => persistHooks.onSaveNote?.(note, getFolderName(note.folderId)));
  }

  function removeTagFromNote(noteId, tag) {
    const note = state.notes.find((n) => n.id === noteId);
    if (!note) return;
    note.tags = note.tags.filter((t) => t !== tag);
    note.updatedAt = Date.now();
    save();
    notify();
    persist(() => persistHooks.onSaveNote?.(note, getFolderName(note.folderId)));
  }

  function getAllTags() {
    const counts = new Map();
    for (const n of state.notes) {
      if (n.trashed) continue;
      for (const t of n.tags) {
        counts.set(t, (counts.get(t) || 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }

  function getFilteredNotes(query = '') {
    const q = query.trim().toLowerCase();
    let list = state.notes.filter((n) => {
      if (state.activeView === 'trash') return n.trashed;
      if (n.trashed) return false;
      if (state.activeView === 'pinned') return n.pinned;
      if (state.activeView.startsWith('folder:')) {
        return n.folderId === state.activeView.slice(7);
      }
      if (state.activeView.startsWith('tag:')) {
        return n.tags.includes(state.activeView.slice(4));
      }
      return true;
    });

    if (q) {
      list = list.filter((n) => {
        const plain = n.content.replace(/<[^>]+>/g, ' ').toLowerCase();
        return (
          n.title.toLowerCase().includes(q) ||
          plain.includes(q) ||
          n.tags.some((t) => t.includes(q))
        );
      });
    }

    return list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (state.sortBy === 'title') {
        return (a.title || 'Untitled').localeCompare(b.title || 'Untitled');
      }
      if (state.sortBy === 'createdAt') {
        return b.createdAt - a.createdAt;
      }
      return b.updatedAt - a.updatedAt;
    });
  }

  return {
    getState,
    subscribe,
    setPersistHooks,
    restoreSnapshot,
    replaceWithVault,
    setVaultPath,
    setCloseToTray,
    setTheme,
    setSortBy,
    toggleSidebar,
    toggleFocusMode,
    setView,
    selectNote,
    canGoBack,
    canGoForward,
    goBack,
    goForward,
    getFolderName,
    createNote,
    openOrCreateDailyNote,
    duplicateNote,
    updateNote,
    togglePin,
    trashNote,
    restoreNote,
    addFolder,
    renameFolder,
    deleteFolder,
    emptyTrash,
    addTagToNote,
    removeTagFromNote,
    getAllTags,
    getFilteredNotes,
    flush
  };
}
