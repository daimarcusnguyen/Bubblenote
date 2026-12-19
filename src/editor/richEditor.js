export function initRichEditor(
  editorEl,
  { onChange, onImagePaste, onWikiQuery, onWikiClose, onOpenWikiLink, onOpenExternalLink }
) {
  function getTopLevelBlock(node) {
    let cur = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    while (cur && cur !== editorEl && cur.parentElement !== editorEl) {
      cur = cur.parentElement;
    }
    return cur && cur !== editorEl ? cur : null;
  }

  function getCurrentBlockTag() {
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return null;
    const node = sel.anchorNode;
    const el = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    if (!el || !editorEl.contains(el)) return null;
    if (el.closest('.bn-task')) return 'TASK';
    if (el.closest('pre')) return 'PRE';
    if (el.closest('blockquote')) return 'BLOCKQUOTE';
    const heading = el.closest('h1, h2, h3');
    if (heading) return heading.tagName;
    return 'P';
  }

  function focusStartOf(el) {
    const sel = window.getSelection();
    if (!sel) return;
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  function insertAtTopLevel(el, focusTarget = el) {
    const sel = window.getSelection();
    const anchor = sel && sel.rangeCount ? sel.anchorNode : null;
    const block = getTopLevelBlock(anchor);

    if (block) {
      block.after(el);
    } else {
      editorEl.appendChild(el);
    }

    if (sel) {
      const r = document.createRange();
      r.selectNodeContents(focusTarget);
      if (focusTarget.textContent === '') r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    }
  }

  function createTaskElement(text = '', checked = false) {
    const task = document.createElement('div');
    task.className = `bn-task${checked ? ' checked' : ''}`;
    const checkWrap = document.createElement('span');
    checkWrap.className = 'bn-task-check';
    checkWrap.setAttribute('contenteditable', 'false');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    if (checked) cb.setAttribute('checked', 'checked');
    checkWrap.appendChild(cb);

    const textSpan = document.createElement('span');
    textSpan.className = 'bn-task-text';
    textSpan.innerHTML = text ? escapeText(text) : '<br>';

    task.appendChild(checkWrap);
    task.appendChild(textSpan);
    return { task, textSpan };
  }

  function escapeText(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function exec(cmd) {
    editorEl.focus();
    const currentTag = getCurrentBlockTag();

    switch (cmd) {
      case 'h1':
      case 'h2':
      case 'h3': {
        const target = cmd.toUpperCase();
        document.execCommand('formatBlock', false, currentTag === target ? 'P' : target);
        break;
      }
      case 'blockquote':
        document.execCommand('formatBlock', false, currentTag === 'BLOCKQUOTE' ? 'P' : 'BLOCKQUOTE');
        break;
      case 'codeblock':
        insertCodeBlock();
        break;
      case 'checklist':
        insertChecklistItem();
        break;
      case 'hr': {
        const hr = document.createElement('hr');
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        insertAtTopLevel(hr, hr);
        hr.after(p);
        focusStartOf(p);
        break;
      }
      default:
        document.execCommand(cmd, false, null);
    }
    onChange(editorEl.innerHTML);
  }

  function insertChecklistItem(text = '') {
    const { task, textSpan } = createTaskElement(text, false);
    insertAtTopLevel(task, textSpan);
  }

  function insertCodeBlock() {
    const pre = document.createElement('pre');
    pre.textContent = '// code';
    insertAtTopLevel(pre, pre);
  }

  function insertImage({ relPath, src, alt = 'image' }) {
    editorEl.focus();
    const img = document.createElement('img');
    img.className = 'bn-img';
    img.setAttribute('data-bn-asset', relPath);
    img.setAttribute('src', src);
    img.setAttribute('alt', alt);
    const p = document.createElement('p');
    p.appendChild(img);
    const after = document.createElement('p');
    after.innerHTML = '<br>';
    insertAtTopLevel(p, after);
    p.after(after);
    focusStartOf(after);
    onChange(editorEl.innerHTML);
  }

  function insertWikiLink(title) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent;
        const before = text.slice(0, range.startOffset);
        const idx = before.lastIndexOf('[[');
        if (idx !== -1) {
          const after = text.slice(range.startOffset);
          node.textContent = before.slice(0, idx);
          const link = document.createElement('a');
          link.className = 'bn-wikilink';
          link.setAttribute('data-wiki-title', title);
          link.setAttribute('contenteditable', 'false');
          link.textContent = title;

          const space = document.createTextNode('\u00A0' + after);
          node.after(link);
          link.after(space);

          const r = document.createRange();
          r.setStart(space, 1);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
          onChange(editorEl.innerHTML);
          return;
        }
      }
    }
    onChange(editorEl.innerHTML);
  }

  function checkWikiTrigger() {
    if (!onWikiQuery) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed) {
      if (onWikiClose) onWikiClose();
      return;
    }
    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    if (node.nodeType !== Node.TEXT_NODE || node.parentElement?.closest('pre')) {
      if (onWikiClose) onWikiClose();
      return;
    }
    const before = node.textContent.slice(0, range.startOffset);
    const match = before.match(/\[\[([^\[\]\n]{0,40})$/);
    if (match) {
      const rect = range.getBoundingClientRect();
      onWikiQuery(match[1], rect);
    } else if (onWikiClose) {
      onWikiClose();
    }
  }

  function getActiveStates() {
    const tag = getCurrentBlockTag();
    return {
      h1: tag === 'H1',
      h2: tag === 'H2',
      h3: tag === 'H3',
      blockquote: tag === 'BLOCKQUOTE',
      codeblock: tag === 'PRE',
      checklist: tag === 'TASK',
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
      strikeThrough: document.queryCommandState('strikeThrough'),
      insertUnorderedList: document.queryCommandState('insertUnorderedList'),
      insertOrderedList: document.queryCommandState('insertOrderedList')
    };
  }

  // Click handling for wiki-links and external links
  editorEl.addEventListener('click', (e) => {
    const wiki = e.target.closest('.bn-wikilink');
    if (wiki) {
      e.preventDefault();
      const title = wiki.getAttribute('data-wiki-title') || wiki.textContent.trim();
      if (onOpenWikiLink) onOpenWikiLink(title);
      return;
    }
    const link = e.target.closest('a[href]');
    if (link) {
      e.preventDefault();
      if (onOpenExternalLink) onOpenExternalLink(link.getAttribute('href'));
    }
  });

  // Handle interactive checkboxes
  editorEl.addEventListener('change', (e) => {
    if (e.target.matches('.bn-task input[type="checkbox"]')) {
      const task = e.target.closest('.bn-task');
      if (!task) return;
      task.classList.toggle('checked', e.target.checked);
      if (e.target.checked) e.target.setAttribute('checked', 'checked');
      else e.target.removeAttribute('checked');
      onChange(editorEl.innerHTML);
    }
  });

  // Smart paste: image screenshot OR link wrap OR clean plain text
  editorEl.addEventListener('paste', async (e) => {
    const items = e.clipboardData?.items ? [...e.clipboardData.items] : [];
    const imageItem = items.find((i) => i.type.startsWith('image/'));
    if (imageItem && onImagePaste) {
      e.preventDefault();
      const blob = imageItem.getAsFile();
      if (blob) {
        const result = await onImagePaste(blob);
        if (result) insertImage(result);
      }
      return;
    }

    const text = e.clipboardData?.getData('text/plain');
    if (text == null) return;
    const trimmed = text.trim();

    // Smart paste link: wrap selected text into [text](url)
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && /^https?:\/\/\S+$/i.test(trimmed)) {
      e.preventDefault();
      const selectedText = sel.toString();
      const a = document.createElement('a');
      a.href = trimmed;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = selectedText;
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(a);
      range.setStartAfter(a);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      onChange(editorEl.innerHTML);
      return;
    }

    e.preventDefault();
    document.execCommand('insertText', false, text.replace(/\r\n/g, '\n'));
    onChange(editorEl.innerHTML);
  });

  // Keyboard handling
  editorEl.addEventListener('keydown', (e) => {
    const sel = window.getSelection();
    const node = sel && sel.rangeCount ? sel.anchorNode : null;
    const el = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;

    // Ctrl+Enter exits codeblock or blockquote cleanly
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      const target = el?.closest('pre') || el?.closest('blockquote');
      if (target) {
        e.preventDefault();
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        target.after(p);
        focusStartOf(p);
        onChange(editorEl.innerHTML);
        return;
      }
    }

    if (e.key === 'Enter' && sel && sel.rangeCount) {
      const task = el?.closest('.bn-task');
      if (task) {
        e.preventDefault();
        const text = task.querySelector('.bn-task-text')?.textContent.trim() || '';
        if (!text) {
          const p = document.createElement('p');
          p.innerHTML = '<br>';
          task.replaceWith(p);
          focusStartOf(p);
        } else {
          const { task: nextTask, textSpan } = createTaskElement('', false);
          task.after(nextTask);
          focusStartOf(textSpan);
        }
        onChange(editorEl.innerHTML);
        return;
      }

      const bq = el?.closest('blockquote');
      if (bq && (el.textContent.trim() === '' || bq.textContent.trim() === '')) {
        e.preventDefault();
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        bq.after(p);
        if (bq.textContent.trim() === '') bq.remove();
        focusStartOf(p);
        onChange(editorEl.innerHTML);
        return;
      }

      const pre = el?.closest('pre');
      if (pre) {
        const range = sel.getRangeAt(0);
        const before = pre.textContent.slice(0, range.startOffset);
        if (before.endsWith('\n\n') || (pre.textContent.endsWith('\n') && range.startOffset === pre.textContent.length)) {
          e.preventDefault();
          pre.textContent = pre.textContent.replace(/\n$/, '');
          const p = document.createElement('p');
          p.innerHTML = '<br>';
          pre.after(p);
          focusStartOf(p);
          onChange(editorEl.innerHTML);
          return;
        }
      }
    }

    if (e.key === 'Backspace' && sel && sel.rangeCount) {
      const task = el?.closest('.bn-task');
      if (task) {
        const text = task.querySelector('.bn-task-text')?.textContent.trim() || '';
        if (!text) {
          e.preventDefault();
          const p = document.createElement('p');
          p.innerHTML = '<br>';
          task.replaceWith(p);
          focusStartOf(p);
          onChange(editorEl.innerHTML);
          return;
        }
      }
    }

    if (e.key === ' ' && sel && sel.rangeCount) {
      const range = sel.getRangeAt(0);
      const textNode = range.startContainer;
      if (textNode.nodeType !== Node.TEXT_NODE) return;
      if (textNode.parentElement?.closest('pre')) return;

      const textBefore = textNode.textContent.slice(0, range.startOffset);
      const shortcuts = {
        '#': () => document.execCommand('formatBlock', false, 'H1'),
        '##': () => document.execCommand('formatBlock', false, 'H2'),
        '###': () => document.execCommand('formatBlock', false, 'H3'),
        '-': () => document.execCommand('insertUnorderedList', false, null),
        '*': () => document.execCommand('insertUnorderedList', false, null),
        '1.': () => document.execCommand('insertOrderedList', false, null),
        '>': () => document.execCommand('formatBlock', false, 'BLOCKQUOTE'),
        '[]': () => insertChecklistItem(''),
        '[ ]': () => insertChecklistItem(''),
        '```': () => insertCodeBlock(),
        '---': () => {
          const hr = document.createElement('hr');
          const p = document.createElement('p');
          p.innerHTML = '<br>';
          insertAtTopLevel(hr, hr);
          hr.after(p);
          focusStartOf(p);
        }
      };

      if (shortcuts[textBefore]) {
        e.preventDefault();
        textNode.textContent = textNode.textContent.slice(range.startOffset);
        shortcuts[textBefore]();
        onChange(editorEl.innerHTML);
      }
    }
  });

  editorEl.addEventListener('input', () => {
    onChange(editorEl.innerHTML);
    checkWikiTrigger();
  });

  editorEl.addEventListener('keyup', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      checkWikiTrigger();
    }
  });

  return { exec, getActiveStates, insertWikiLink, insertImage };
}

export function htmlToMarkdown(html) {
  const root = document.createElement('div');
  root.innerHTML = html || '';

  function inlineMd(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.tagName.toLowerCase();

    if (node.classList.contains('bn-wikilink')) {
      const title = node.getAttribute('data-wiki-title') || node.textContent.trim();
      return `[[${title}]]`;
    }
    if (tag === 'img') {
      const asset = node.getAttribute('data-bn-asset') || node.getAttribute('src') || '';
      const alt = node.getAttribute('alt') || 'image';
      return asset ? `![${alt}](${asset})` : '';
    }
    const inner = [...node.childNodes].map(inlineMd).join('');
    switch (tag) {
      case 'a': {
        const href = node.getAttribute('href') || '';
        return href ? `[${inner}](${href})` : inner;
      }
      case 'strong':
      case 'b':
        return `**${inner}**`;
      case 'em':
      case 'i':
        return `*${inner}*`;
      case 's':
      case 'strike':
      case 'del':
        return `~~${inner}~~`;
      case 'u':
        return `<u>${inner}</u>`;
      case 'code':
        return `\`${inner}\``;
      case 'br':
        return '\n';
      default:
        return inner;
    }
  }

  const lines = [];
  for (const child of root.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      const t = child.textContent.trim();
      if (t) lines.push(t);
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const tag = child.tagName.toLowerCase();

    if (child.classList.contains('bn-task')) {
      const checked = child.querySelector('input[type="checkbox"]')?.hasAttribute('checked')
        || child.classList.contains('checked');
      const txt = child.querySelector('.bn-task-text')?.textContent.trim() || '';
      lines.push(`- [${checked ? 'x' : ' '}] ${txt}`);
    } else if (tag === 'h1') {
      lines.push(`# ${inlineMd(child).trim()}`);
    } else if (tag === 'h2') {
      lines.push(`## ${inlineMd(child).trim()}`);
    } else if (tag === 'h3') {
      lines.push(`### ${inlineMd(child).trim()}`);
    } else if (tag === 'blockquote') {
      lines.push(`> ${inlineMd(child).trim().replace(/\n/g, '\n> ')}`);
    } else if (tag === 'pre') {
      lines.push(`\`\`\`\n${child.textContent}\n\`\`\``);
    } else if (tag === 'hr') {
      lines.push('---');
    } else if (tag === 'ul') {
      lines.push([...child.querySelectorAll('li')].map((li) => `- ${inlineMd(li).trim()}`).join('\n'));
    } else if (tag === 'ol') {
      lines.push([...child.querySelectorAll('li')].map((li, i) => `${i + 1}. ${inlineMd(li).trim()}`).join('\n'));
    } else {
      const txt = inlineMd(child).trim();
      if (txt) lines.push(txt);
    }
  }
  return lines.join('\n\n');
}

export function markdownToHtml(md) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const safeUrl = (s) => String(s).replace(/["'<>`]/g, '').trim();
  const formatInline = (s) =>
    esc(s)
      .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt, url) => `<img class="bn-img" data-bn-asset="${safeUrl(url)}" src="${safeUrl(url)}" alt="${esc(alt)}" />`)
      .replace(/\[\[([^\]]+)\]\]/g, (_m, t) => `<a class="bn-wikilink" data-wiki-title="${esc(t)}" contenteditable="false">${esc(t)}</a>`)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, (_m, text, url) => `<a href="${safeUrl(url)}" target="_blank" rel="noopener">${esc(text)}</a>`)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/~~([^~]+)~~/g, '<s>$1</s>');

  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inCode = false;
  let codeBuf = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) { out.push('</ul>'); inUl = false; }
    if (inOl) { out.push('</ol>'); inOl = false; }
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (inCode) {
        out.push(`<pre>${esc(codeBuf.join('\n'))}</pre>`);
        codeBuf = [];
        inCode = false;
      } else {
        closeLists();
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    const taskMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)$/);
    if (taskMatch) {
      closeLists();
      const checked = taskMatch[1].toLowerCase() === 'x';
      out.push(
        `<div class="bn-task${checked ? ' checked' : ''}"><span class="bn-task-check" contenteditable="false"><input type="checkbox"${checked ? ' checked="checked"' : ''} /></span><span class="bn-task-text">${formatInline(taskMatch[2]) || '<br>'}</span></div>`
      );
      continue;
    }
    if (/^###\s+/.test(line)) {
      closeLists();
      out.push(`<h3>${formatInline(line.replace(/^###\s+/, ''))}</h3>`);
    } else if (/^##\s+/.test(line)) {
      closeLists();
      out.push(`<h2>${formatInline(line.replace(/^##\s+/, ''))}</h2>`);
    } else if (/^#\s+/.test(line)) {
      closeLists();
      out.push(`<h1>${formatInline(line.replace(/^#\s+/, ''))}</h1>`);
    } else if (/^>\s?/.test(line)) {
      closeLists();
      out.push(`<blockquote>${formatInline(line.replace(/^>\s?/, ''))}</blockquote>`);
    } else if (/^---+$/.test(line.trim())) {
      closeLists();
      out.push('<hr />');
    } else if (/^\s*[-*]\s+/.test(line)) {
      if (inOl) { out.push('</ol>'); inOl = false; }
      if (!inUl) { out.push('<ul>'); inUl = true; }
      out.push(`<li>${formatInline(line.replace(/^\s*[-*]\s+/, ''))}</li>`);
    } else if (/^\s*\d+\.\s+/.test(line)) {
      if (inUl) { out.push('</ul>'); inUl = false; }
      if (!inOl) { out.push('<ol>'); inOl = true; }
      out.push(`<li>${formatInline(line.replace(/^\s*\d+\.\s+/, ''))}</li>`);
    } else if (line.trim() === '') {
      closeLists();
    } else {
      closeLists();
      out.push(`<p>${formatInline(line)}</p>`);
    }
  }
  closeLists();
  if (inCode && codeBuf.length) {
    out.push(`<pre>${esc(codeBuf.join('\n'))}</pre>`);
  }
  return out.join('');
}
