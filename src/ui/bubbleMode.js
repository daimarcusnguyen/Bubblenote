import {
  isNative,
  setTray,
  onTrayMenuItemClicked,
  onWindowClose,
  setAlwaysOnTop,
  getWindowBounds,
  setWindowBounds,
  unmaximizeWindow,
  centerWindow,
  showWindow,
  hideWindow,
  exitApp
} from '../platform/native.js';

const BUBBLE_W = 360;
const BUBBLE_H = 440;

export function createBubbleController({
  appShell,
  getCloseToTray,
  onBeforeHideOrExit,
  onOpenDailyNote,
  onModeChange
}) {
  let inBubbleMode = false;
  let savedFullBounds = null;
  let trayAvailable = false;

  async function enterBubbleMode() {
    if (inBubbleMode) return;
    savedFullBounds = await getWindowBounds();
    inBubbleMode = true;
    appShell.classList.add('bubble-mode');
    if (onModeChange) onModeChange(true);

    await unmaximizeWindow();
    await setWindowBounds({ width: BUBBLE_W, height: BUBBLE_H });
    await centerWindow();
    await setAlwaysOnTop(true);
    await showWindow();
  }

  async function exitBubbleMode() {
    if (!inBubbleMode) return;
    inBubbleMode = false;
    appShell.classList.remove('bubble-mode');
    if (onModeChange) onModeChange(false);

    await setAlwaysOnTop(false);
    if (savedFullBounds && savedFullBounds.width >= 720 && savedFullBounds.height >= 480) {
      await setWindowBounds({ width: savedFullBounds.width, height: savedFullBounds.height });
    } else {
      await setWindowBounds({ width: 1120, height: 740 });
    }
    await centerWindow();
    await showWindow();
  }

  async function toggleBubbleMode() {
    if (inBubbleMode) await exitBubbleMode();
    else await enterBubbleMode();
  }

  async function initTray() {
    if (!isNative()) return;
    trayAvailable = await setTray({
      icon: '/icon.png',
      menuItems: [
        { id: 'show', text: 'Show bubblenote' },
        { id: 'bubble', text: 'Toggle Mini Bubble' },
        { id: 'daily', text: "Today's Daily Note" },
        { id: 'sep', text: '-' },
        { id: 'quit', text: 'Quit' }
      ]
    });

    onTrayMenuItemClicked(async (e) => {
      const id = e.detail?.id;
      if (id === 'show') {
        await exitBubbleMode();
        await showWindow();
      } else if (id === 'bubble') {
        await toggleBubbleMode();
      } else if (id === 'daily') {
        await showWindow();
        if (onOpenDailyNote) onOpenDailyNote();
      } else if (id === 'quit') {
        if (onBeforeHideOrExit) await onBeforeHideOrExit();
        await exitApp();
      }
    });

    onWindowClose(async () => {
      if (onBeforeHideOrExit) await onBeforeHideOrExit();
      if (getCloseToTray() && trayAvailable) {
        await hideWindow();
      } else {
        await exitApp();
      }
    });
  }

  return {
    initTray,
    enterBubbleMode,
    exitBubbleMode,
    toggleBubbleMode,
    isBubbleMode: () => inBubbleMode
  };
}
