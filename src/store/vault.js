import { isNative, readDir, readText, writeText, mkdir, remove, moveFile, exists } from '../platform/native.js';
import { htmlToMarkdown, markdownToHtml } from '../editor/richEditor.js';

// Serialize writes per note so rapid edits don't interleave and overwrite each other.
const writeQueues = new Map();

function enqueueWrite(key, task) {
  const prev = writeQueues.get(key) || Promise.resolve();
  const next = prev.then(() => task());
  writeQueues.set(key, next);
  next.catch(() => {});
  next.finally(() => {
    if (writeQueues.get(key) === next) writeQueues.delete(key);
  });
  return next;
}

function shortHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h << 5) - h + str.charCodeAt(i);
    h |= 0;
  }
  return (h >>> 0).toString(36).slice(0, 4);
}

function folderIdFor(name) {
  const slug = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  if (slug === 'inbox') return 'inbox';
  return `f_${slug}_${shortHash(name)}`;
}

function joinPath(base, ...parts) {
  return [base, ...parts]
    .map((p) => String(p || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/')
    .replace(/^([a-zA-Z]):/, '$1:');
}

function sanitizeFileName(name) {
  const cleaned = String(name || 'Untitled')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || 'Untitled';
}

function formatFrontmatter(note) {
  const tags = Array.isArray(note.tags) && note.tags.length
    ? `[${note.tags.join(', ')}]`
    : '[]';
  const created = new Date(note.createdAt || Date.now()).toISOString();
  const updated = new Date(note.updatedAt || Date.now()).toISOString();
  return [
    '---',
    `id: ${note.id}`,
    `pinned: ${Boolean(note.pinned)}`,
    `tags: ${tags}`,
    `created: ${created}`,
    `updated: ${updated}`,
    '---'
  ].join('\n');
}

function parseFrontmatter(raw) {
  const normalized = String(raw || '').replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return { meta: {}, body: normalized };

  const meta = {};
  for (const line of match[1].split('\n')) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    if (key === 'pinned') {
      meta.pinned = val === 'true';
    } else if (key === 'tags') {
      const inner = val.replace(/^\[|\]$/g, '').trim();
      meta.tags = inner ? inner.split(',').map((t) => t.trim()).filter(Boolean) : [];
    } else if (key === 'created' || key === 'updated') {
      const ts = Date.parse(val);
      if (!Number.isNaN(ts)) meta[key] = ts;
    } else {
      meta[key] = val;
    }
  }
  return { meta, body: match[2].replace(/^\n+/, '') };
}

export async function loadVault(vaultPath) {
  if (!isNative() || !vaultPath) return null;

  await mkdir(vaultPath);
  const entries = await readDir(vaultPath);
  const folders = [];
  const notes = [];

  for (const entry of entries) {
    if (entry.type !== 'DIRECTORY') continue;
    const name = entry.entry;
    if (name.startsWith('.') || name === 'attachments') continue;
    const folderId = folderIdFor(name);
    folders.push({ id: folderId, name });

    const dirPath = joinPath(vaultPath, name);
    const files = await readDir(dirPath);
    for (const f of files) {
      if (f.type !== 'FILE' || !/\.(md|markdown)$/i.test(f.entry)) continue;
      const fullPath = joinPath(dirPath, f.entry);
      const raw = await readText(fullPath);
      const { meta, body } = parseFrontmatter(raw);
      const title = f.entry.replace(/\.(md|markdown)$/i, '');
      notes.push({
        id: meta.id || `n_${Math.random().toString(36).slice(2, 10)}`,
        title,
        content: markdownToHtml(body),
        folderId,
        tags: meta.tags || [],
        pinned: Boolean(meta.pinned),
        trashed: false,
        createdAt: meta.created || Date.now(),
        updatedAt: meta.updated || Date.now(),
        filePath: fullPath
      });
    }
  }

  // Load trashed notes from .trash/
  const trashDir = joinPath(vaultPath, '.trash');
  if (await exists(trashDir)) {
    const tFiles = await readDir(trashDir);
    for (const f of tFiles) {
      if (f.type !== 'FILE' || !/\.(md|markdown)$/i.test(f.entry)) continue;
      const fullPath = joinPath(trashDir, f.entry);
      const raw = await readText(fullPath);
      const { meta, body } = parseFrontmatter(raw);
      const title = f.entry.replace(/\.(md|markdown)$/i, '');
      notes.push({
        id: meta.id || `n_${Math.random().toString(36).slice(2, 10)}`,
        title,
        content: markdownToHtml(body),
        folderId: folders[0]?.id || 'inbox',
        tags: meta.tags || [],
        pinned: false,
        trashed: true,
        createdAt: meta.created || Date.now(),
        updatedAt: meta.updated || Date.now(),
        filePath: fullPath
      });
    }
  }

  // Ensure at least one folder exists
  if (folders.length === 0) {
    const inboxPath = joinPath(vaultPath, 'Inbox');
    await mkdir(inboxPath);
    folders.push({ id: 'inbox', name: 'Inbox' });
  }

  return { folders, notes };
}

async function resolveUniquePath(dirPath, baseName, ignorePath = null) {
  let candidate = joinPath(dirPath, `${baseName}.md`);
  if (candidate === ignorePath || !(await exists(candidate))) return candidate;
  let i = 2;
  while (i < 999) {
    candidate = joinPath(dirPath, `${baseName} ${i}.md`);
    if (candidate === ignorePath || !(await exists(candidate))) return candidate;
    i++;
  }
  return joinPath(dirPath, `${baseName} ${Date.now()}.md`);
}

export async function saveNoteToVault(vaultPath, note, folderName) {
  if (!isNative() || !vaultPath || !note) return null;

  const key = note.id || note.filePath || `t_${Date.now()}`;
  return enqueueWrite(key, async () => {
    const targetDir = note.trashed
      ? joinPath(vaultPath, '.trash')
      : joinPath(vaultPath, sanitizeFileName(folderName || 'Inbox'));
    await mkdir(targetDir);

    const safeTitle = sanitizeFileName(note.title || 'Untitled');
    const desiredPath = await resolveUniquePath(targetDir, safeTitle, note.filePath);

    const md = `${formatFrontmatter(note)}\n\n${htmlToMarkdown(note.content)}\n`;
    await writeText(desiredPath, md);

    if (note.filePath && note.filePath !== desiredPath) {
      await remove(note.filePath);
    }
    return desiredPath;
  });
}

export async function deleteNoteFile(filePath) {
  if (!isNative() || !filePath) return;
  await remove(filePath);
}

export async function ensureFolderInVault(vaultPath, folderName) {
  if (!isNative() || !vaultPath) return;
  await mkdir(joinPath(vaultPath, sanitizeFileName(folderName)));
}

export async function renameFolderInVault(vaultPath, oldName, newName) {
  if (!isNative() || !vaultPath) return;
  const src = joinPath(vaultPath, sanitizeFileName(oldName));
  const dest = joinPath(vaultPath, sanitizeFileName(newName));
  if (src === dest) return;
  if (await exists(src)) {
    await moveFile(src, dest);
  } else {
    await mkdir(dest);
  }
}

export async function deleteFolderInVault(vaultPath, folderName) {
  if (!isNative() || !vaultPath) return;
  const target = joinPath(vaultPath, sanitizeFileName(folderName));
  await remove(target);
}

export async function migrateNotesToVault(vaultPath, state) {
  if (!isNative() || !vaultPath) return 0;
  let count = 0;
  for (const f of state.folders) {
    await ensureFolderInVault(vaultPath, f.name);
  }
  for (const note of state.notes) {
    const folder = state.folders.find((f) => f.id === note.folderId);
    const savedPath = await saveNoteToVault(vaultPath, note, folder?.name || 'Inbox');
    if (savedPath) {
      note.filePath = savedPath;
      count++;
    }
  }
  return count;
}
