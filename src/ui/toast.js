let toastTimer = null;

export function showToast(msg, { undoSnapshot = null, onUndo = null } = {}) {
  let toast = document.querySelector('.toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'toast';
    document.body.appendChild(toast);
  }

  toast.innerHTML = '';
  const text = document.createElement('span');
  text.textContent = msg;
  toast.appendChild(text);

  if (undoSnapshot && onUndo) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-undo';
    btn.textContent = 'Undo';
    btn.onclick = () => {
      onUndo(undoSnapshot);
      toast.classList.add('hidden');
      showToast('Restored');
    };
    toast.appendChild(btn);
  }

  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), undoSnapshot ? 4500 : 1800);
}
