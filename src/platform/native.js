import * as Neutralino from '@neutralinojs/lib';

let initialized = false;

export function isNative() {
  return typeof window !== 'undefined' && Boolean(window.NL_TOKEN || window.NL_PORT);
}

export function initNative() {
  if (!isNative() || initialized) return false;
  try {
    Neutralino.init();
    initialized = true;
    return true;
  } catch (e) {
    console.warn('Neutralino init skipped:', e);
    return false;
  }
}

export async function pickFolder(title = 'Select Vault Folder') {
  if (!isNative()) return null;
  try {
    const dir = await Neutralino.os.showFolderDialog(title);
    return dir || null;
  } catch {
    return null;
  }
}

export async function readDir(path) {
  if (!isNative()) return [];
  return Neutralino.filesystem.readDirectory(path);
}

export async function readText(path) {
  if (!isNative()) return '';
  return Neutralino.filesystem.readFile(path);
}

export async function writeText(path, content) {
  if (!isNative()) return;
  await Neutralino.filesystem.writeFile(path, content);
}

export async function readBinary(path) {
  if (!isNative()) return null;
  return Neutralino.filesystem.readBinaryFile(path);
}

export async function writeBinary(path, arrayBuffer) {
  if (!isNative()) return;
  await Neutralino.filesystem.writeBinaryFile(path, arrayBuffer);
}

export async function mkdir(path) {
  if (!isNative()) return;
  try {
    await Neutralino.filesystem.createDirectory(path);
  } catch {
    // Already exists
  }
}

export async function remove(path) {
  if (!isNative()) return;
  try {
    await Neutralino.filesystem.remove(path);
  } catch {
    // Missing or already removed
  }
}

export async function moveFile(src, dest) {
  if (!isNative()) return;
  await Neutralino.filesystem.move(src, dest);
}

export async function exists(path) {
  if (!isNative()) return false;
  try {
    await Neutralino.filesystem.getStats(path);
    return true;
  } catch {
    return false;
  }
}

export async function openExternal(url) {
  if (isNative()) {
    try {
      await Neutralino.os.open(url);
      return;
    } catch {
      // Fallback below
    }
  }
  window.open(url, '_blank', 'noopener');
}

export async function setTray(options) {
  if (!isNative()) return false;
  try {
    await Neutralino.os.setTray(options);
    return true;
  } catch (e) {
    console.warn('Tray setup failed:', e);
    return false;
  }
}

export function onTrayMenuItemClicked(handler) {
  if (!isNative()) return;
  Neutralino.events.on('trayMenuItemClicked', handler);
}

export function onWindowClose(handler) {
  if (!isNative()) return;
  Neutralino.events.on('windowClose', handler);
}

export async function setAlwaysOnTop(value) {
  if (!isNative()) return;
  try {
    await Neutralino.window.setAlwaysOnTop(Boolean(value));
  } catch (e) {
    console.warn('setAlwaysOnTop failed:', e);
  }
}

export async function getWindowBounds() {
  if (!isNative()) return null;
  try {
    const [size, pos] = await Promise.all([
      Neutralino.window.getSize(),
      Neutralino.window.getPosition()
    ]);
    return {
      width: size.width,
      height: size.height,
      x: pos.x,
      y: pos.y
    };
  } catch (e) {
    console.warn('getWindowBounds failed:', e);
    return null;
  }
}

export async function setWindowBounds({ width, height, x, y }) {
  if (!isNative()) return;
  try {
    if (typeof width === 'number' && typeof height === 'number') {
      await Neutralino.window.setSize({ width: Math.round(width), height: Math.round(height) });
    }
    if (typeof x === 'number' && typeof y === 'number') {
      await Neutralino.window.move(Math.round(x), Math.round(y));
    }
  } catch (e) {
    console.warn('setWindowBounds failed:', e);
  }
}

export async function showWindow() {
  if (!isNative()) return;
  try {
    await Neutralino.window.unminimize();
    await Neutralino.window.show();
    await Neutralino.window.focus();
  } catch (e) {
    console.warn('showWindow failed:', e);
  }
}

export async function unmaximizeWindow() {
  if (!isNative()) return;
  try {
    await Neutralino.window.unmaximize();
  } catch (e) {
    console.warn('unmaximizeWindow failed:', e);
  }
}

export async function centerWindow() {
  if (!isNative()) return;
  try {
    await Neutralino.window.center();
  } catch (e) {
    console.warn('centerWindow failed:', e);
  }
}

export async function hideWindow() {
  if (!isNative()) return;
  try {
    await Neutralino.window.hide();
  } catch (e) {
    console.warn('hideWindow failed:', e);
  }
}

export async function exitApp() {
  if (!isNative()) return;
  try {
    await Neutralino.app.exit(0);
  } catch {}
}
