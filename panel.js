const EXTENSIONS = [
  'txt', 'md', 'json', 'csv', 'tsv', 'html', 'css', 'js', 'ts', 'jsx', 'tsx',
  'py', 'java', 'c', 'cpp', 'go', 'rs', 'rb', 'php', 'swift', 'kt',
  'sh', 'sql', 'xml', 'yaml', 'yml', 'toml', 'ini', 'env', 'log', 'svg',
];
const CUSTOM = '__custom__';
const DEFAULT_SUBFOLDER = 'TextSaver';

const MIME = {
  txt: 'text/plain', md: 'text/markdown', json: 'application/json', csv: 'text/csv',
  tsv: 'text/tab-separated-values', html: 'text/html', css: 'text/css',
  js: 'text/javascript', xml: 'application/xml', svg: 'image/svg+xml',
  yaml: 'application/yaml', yml: 'application/yaml',
};

const $ = (id) => document.getElementById(id);
const els = {
  content: $('content'), filename: $('filename'), ext: $('ext'),
  customExtRow: $('customExtRow'), customExt: $('customExt'),
  destLabel: $('destLabel'), chooseFolder: $('chooseFolder'), clearFolder: $('clearFolder'),
  fallbackSub: $('fallbackSub'), overwrite: $('overwrite'), clearAfter: $('clearAfter'),
  save: $('save'), saveChanges: $('saveChanges'), status: $('status'),
  search: $('search'), openFile: $('openFile'), results: $('results'),
  editing: $('editing'), editingName: $('editingName'), closeFile: $('closeFile'),
};

// Kept in memory so Save can ask for permission right away, while the click
// still counts as a user gesture.
let dirHandle = null;

// The file currently open for editing: { handle, path, lastModified }.
let openFile = null;

// ---------- helpers ----------

function setStatus(msg, kind = '') {
  els.status.textContent = msg;
  els.status.className = kind;
}

function sanitizeName(name) {
  return name
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_') // characters not allowed in file names
    .replace(/^\.+/, '')                     // no leading dots
    .trim();
}

function sanitizeSubfolder(path) {
  return path
    .split(/[\\/]+/)
    .map((p) => sanitizeName(p))
    .filter((p) => p && p !== '..')
    .join('/');
}

function currentExt() {
  const v = els.ext.value === CUSTOM ? els.customExt.value : els.ext.value;
  return v.trim().replace(/^\.+/, '').replace(/[^\w.-]/g, '');
}

function buildFileName() {
  const ext = currentExt();
  let base = sanitizeName(els.filename.value);
  if (!base) throw new Error('Please enter a file name.');
  if (!ext) throw new Error('Please choose or enter an extension.');
  // If the user typed "notes.txt" with ext "txt", don't produce "notes.txt.txt".
  if (base.toLowerCase().endsWith('.' + ext.toLowerCase())) {
    base = base.slice(0, -(ext.length + 1));
  }
  return { base, ext, full: `${base}.${ext}` };
}

function persist(obj) {
  return chrome.storage.local.set(obj);
}

function updateDestLabel() {
  if (dirHandle) {
    els.destLabel.textContent = `📁 ${dirHandle.name}  (chosen folder)`;
    els.clearFolder.disabled = false;
  } else {
    const sub = sanitizeSubfolder(els.fallbackSub.value) || DEFAULT_SUBFOLDER;
    els.destLabel.textContent = `Downloads/${sub}  (default)`;
    els.clearFolder.disabled = true;
  }
}

// ---------- init ----------

async function init() {
  for (const e of EXTENSIONS) els.ext.add(new Option('.' + e, e));
  els.ext.add(new Option('Custom…', CUSTOM));

  const s = await chrome.storage.local.get({
    lastExt: 'txt', customExt: '', fallbackSub: DEFAULT_SUBFOLDER,
    overwrite: false, clearAfter: false, draftText: '', draftName: '',
  });

  els.ext.value = [...els.ext.options].some((o) => o.value === s.lastExt) ? s.lastExt : 'txt';
  els.customExt.value = s.customExt;
  els.customExtRow.classList.toggle('hidden', els.ext.value !== CUSTOM);
  els.fallbackSub.value = s.fallbackSub;
  els.overwrite.checked = s.overwrite;
  els.clearAfter.checked = s.clearAfter;
  els.content.value = s.draftText;
  els.filename.value = s.draftName;

  try {
    dirHandle = (await idb.get('dirHandle')) || null;
    const saved = await idb.get('openFile');
    if (saved?.handle) setOpenFile(saved);
  } catch (e) {
    console.error(e);
  }
  updateDestLabel();
  (els.content.value ? els.filename : els.content).focus();
}

// ---------- events ----------

els.ext.addEventListener('change', () => {
  const isCustom = els.ext.value === CUSTOM;
  els.customExtRow.classList.toggle('hidden', !isCustom);
  if (isCustom) els.customExt.focus();
  persist({ lastExt: els.ext.value });
});
els.customExt.addEventListener('input', () => persist({ customExt: els.customExt.value }));
els.fallbackSub.addEventListener('input', () => {
  persist({ fallbackSub: els.fallbackSub.value });
  updateDestLabel();
});
els.overwrite.addEventListener('change', () => persist({ overwrite: els.overwrite.checked }));
els.clearAfter.addEventListener('change', () => persist({ clearAfter: els.clearAfter.checked }));

// Keep a draft so closing the panel doesn't lose pasted text.
let draftTimer;
function saveDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(
    () => persist({ draftText: els.content.value, draftName: els.filename.value }),
    300,
  );
}
els.content.addEventListener('input', saveDraft);
els.filename.addEventListener('input', saveDraft);

els.chooseFolder.addEventListener('click', async () => {
  try {
    const handle = await window.showDirectoryPicker({
      id: 'text-file-saver',
      mode: 'readwrite',
      startIn: dirHandle || 'desktop',
    });
    dirHandle = handle;
    fileIndex = null;
    await idb.set('dirHandle', handle);
    updateDestLabel();
    setStatus(`Destination set to "${handle.name}".`, 'ok');
  } catch (e) {
    if (e.name !== 'AbortError') setStatus('Could not choose folder: ' + e.message, 'err');
  }
});

els.clearFolder.addEventListener('click', async () => {
  dirHandle = null;
  fileIndex = null;
  await idb.del('dirHandle');
  updateDestLabel();
  setStatus('Using the default Downloads folder.', 'ok');
});

els.save.addEventListener('click', save);
els.saveChanges.addEventListener('click', saveChanges);
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
    e.preventDefault();
    openFile ? saveChanges() : save();
  }
});

// ---------- opening existing files ----------

function splitName(fileName) {
  const i = fileName.lastIndexOf('.');
  return i > 0 ? [fileName.slice(0, i), fileName.slice(i + 1)] : [fileName, ''];
}

function setOpenFile(file) {
  openFile = file;
  const editing = !!file;
  els.editing.classList.toggle('hidden', !editing);
  els.saveChanges.classList.toggle('hidden', !editing);
  els.save.classList.toggle('alt', editing);
  els.save.textContent = editing ? 'Save as new file' : 'Save';
  if (editing) {
    els.editingName.textContent = file.path;
    els.saveChanges.textContent = `Save changes to ${file.handle.name}`;
  }
}

async function loadFile(handle, path) {
  const file = await handle.getFile();
  if (file.size > 10 * 1024 * 1024) {
    throw new Error(`"${file.name}" is ${(file.size / 1048576).toFixed(1)} MB, too large to edit here.`);
  }
  const text = await file.text();
  if (text.includes('\u0000')) {
    throw new Error(`"${file.name}" looks like a binary file, not text.`);
  }
  if (openFile && els.content.value !== openFile.originalText &&
      !confirm(`Discard unsaved changes to ${openFile.handle.name}?`)) {
    return;
  }

  els.content.value = text;
  const [base, ext] = splitName(file.name);
  els.filename.value = base;
  if (ext) {
    const known = [...els.ext.options].some((o) => o.value === ext.toLowerCase());
    els.ext.value = known ? ext.toLowerCase() : CUSTOM;
    if (!known) els.customExt.value = ext;
    els.customExtRow.classList.toggle('hidden', known);
  }

  const entry = { handle, path, lastModified: file.lastModified, originalText: text };
  setOpenFile(entry);
  await idb.set('openFile', entry);
  persist({ draftText: text, draftName: base });
  setStatus(`Opened ${path}`, 'ok');
}

els.openFile.addEventListener('click', async () => {
  try {
    const [handle] = await window.showOpenFilePicker({
      id: 'text-file-saver-open',
      startIn: dirHandle || 'desktop',
      multiple: false,
    });
    // Show the path relative to the chosen folder when the file lives inside it.
    const parts = dirHandle ? await dirHandle.resolve(handle) : null;
    const path = parts ? `${dirHandle.name}/${parts.join('/')}` : handle.name;
    await loadFile(handle, path);
  } catch (e) {
    if (e.name !== 'AbortError') setStatus('Could not open file: ' + e.message, 'err');
  }
});

els.closeFile.addEventListener('click', () => {
  if (els.content.value !== openFile.originalText &&
      !confirm(`Discard unsaved changes to ${openFile.handle.name}?`)) {
    return;
  }
  setOpenFile(null);
  idb.del('openFile');
  els.content.value = '';
  els.filename.value = '';
  persist({ draftText: '', draftName: '' });
  setStatus('');
});

// --- search within the chosen folder ---

const MAX_FILES = 5000;
const MAX_DEPTH = 4;
const SKIP_DIRS = new Set(['node_modules', '.git', '.venv', '__pycache__']);
let fileIndex = null; // [{ path, handle }]

async function buildIndex() {
  const out = [];
  async function walk(dir, prefix, depth) {
    for await (const [name, h] of dir.entries()) {
      if (out.length >= MAX_FILES) return;
      if (name.startsWith('.')) continue;
      const path = prefix ? `${prefix}/${name}` : name;
      if (h.kind === 'file') out.push({ path, handle: h });
      else if (depth < MAX_DEPTH && !SKIP_DIRS.has(name)) await walk(h, path, depth + 1);
    }
  }
  await walk(dirHandle, '', 0);
  out.sort((a, b) => a.path.localeCompare(b.path));
  return out;
}

function renderResults(items, message) {
  els.results.replaceChildren();
  els.results.classList.remove('hidden');
  if (message) {
    const li = document.createElement('li');
    li.className = 'muted';
    li.textContent = message;
    els.results.append(li);
    return;
  }
  for (const item of items) {
    const li = document.createElement('li');
    li.textContent = item.path;
    li.addEventListener('click', async () => {
      els.results.classList.add('hidden');
      try {
        await loadFile(item.handle, `${dirHandle.name}/${item.path}`);
      } catch (e) {
        setStatus('Could not open file: ' + e.message, 'err');
      }
    });
    els.results.append(li);
  }
}

let searchSeq = 0;
async function runSearch() {
  const q = els.search.value.trim().toLowerCase();
  if (!q) {
    els.results.classList.add('hidden');
    return;
  }
  if (!dirHandle) {
    renderResults([], 'Choose a destination folder first, or use "Open file…".');
    return;
  }
  const seq = ++searchSeq;
  try {
    if (!fileIndex) {
      if (!(await ensurePermission(dirHandle))) {
        renderResults([], `No permission to read "${dirHandle.name}".`);
        return;
      }
      renderResults([], 'Indexing folder…');
      fileIndex = await buildIndex();
    }
    if (seq !== searchSeq) return; // a newer keystroke took over
    const terms = q.split(/\s+/);
    const matches = fileIndex.filter((f) => {
      const p = f.path.toLowerCase();
      return terms.every((t) => p.includes(t));
    });
    if (!matches.length) renderResults([], 'No matching files.');
    else renderResults(matches.slice(0, 100));
  } catch (e) {
    renderResults([], 'Search failed: ' + e.message);
  }
}

let searchTimer;
els.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(runSearch, 150);
});
// Re-index on focus so files created since the last search show up.
els.search.addEventListener('focus', () => {
  fileIndex = null;
  if (els.search.value.trim()) runSearch();
});
els.search.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') els.results.classList.add('hidden');
  if (e.key === 'Enter') els.results.querySelector('li:not(.muted)')?.click();
});

// ---------- saving ----------

async function save() {
  setStatus('');
  let name;
  try {
    name = buildFileName();
  } catch (e) {
    setStatus(e.message, 'err');
    return;
  }
  const text = els.content.value;
  if (!text) {
    setStatus('Nothing to save: the text box is empty.', 'err');
    return;
  }

  els.save.disabled = true;
  try {
    let savedAs;
    if (dirHandle) {
      savedAs = await saveToFolder(dirHandle, name, text);
    } else {
      savedAs = await saveToDownloads(name, text);
    }
    setStatus(`Saved: ${savedAs}`, 'ok');
    persist({ lastExt: els.ext.value });
    if (els.clearAfter.checked) {
      els.content.value = '';
      els.filename.value = '';
      persist({ draftText: '', draftName: '' });
    }
  } catch (e) {
    console.error(e);
    setStatus('Save failed: ' + e.message, 'err');
  } finally {
    els.save.disabled = false;
  }
}

async function saveChanges() {
  if (!openFile) return;
  setStatus('');
  els.saveChanges.disabled = true;
  try {
    const { handle } = openFile;
    if (!(await ensurePermission(handle))) {
      throw new Error(`Permission to write to "${handle.name}" was denied.`);
    }
    // Warn if the file was changed by something else since it was opened.
    const current = await handle.getFile();
    if (current.lastModified !== openFile.lastModified &&
        !confirm(`${handle.name} was changed outside this extension since you opened it. Overwrite it anyway?`)) {
      return;
    }
    const text = els.content.value;
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();

    const saved = await handle.getFile();
    openFile = { ...openFile, lastModified: saved.lastModified, originalText: text };
    await idb.set('openFile', openFile);
    setStatus(`Saved changes to ${openFile.path}`, 'ok');
  } catch (e) {
    console.error(e);
    setStatus('Save failed: ' + e.message, 'err');
  } finally {
    els.saveChanges.disabled = false;
  }
}

async function ensurePermission(handle) {
  const opts = { mode: 'readwrite' };
  if ((await handle.queryPermission(opts)) === 'granted') return true;
  return (await handle.requestPermission(opts)) === 'granted';
}

async function fileExists(dir, fileName) {
  try {
    await dir.getFileHandle(fileName);
    return true;
  } catch (e) {
    if (e.name === 'NotFoundError') return false;
    throw e;
  }
}

async function saveToFolder(dir, { base, ext, full }, text) {
  if (!(await ensurePermission(dir))) {
    throw new Error(`Permission to write to "${dir.name}" was denied. Click "Choose folder…" again.`);
  }

  let fileName = full;
  if (!els.overwrite.checked) {
    for (let n = 1; await fileExists(dir, fileName); n++) {
      fileName = `${base} (${n}).${ext}`;
    }
  }

  const fh = await dir.getFileHandle(fileName, { create: true });
  const writable = await fh.createWritable();
  await writable.write(text);
  await writable.close();
  return `${dir.name}/${fileName}`;
}

async function saveToDownloads({ full, ext }, text) {
  const sub = sanitizeSubfolder(els.fallbackSub.value) || DEFAULT_SUBFOLDER;
  const blob = new Blob([text], { type: (MIME[ext.toLowerCase()] || 'text/plain') + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const id = await chrome.downloads.download({
      url,
      filename: `${sub}/${full}`,
      conflictAction: els.overwrite.checked ? 'overwrite' : 'uniquify',
      saveAs: false,
    });
    const [item] = await waitForDownload(id);
    return item?.filename || `Downloads/${sub}/${full}`;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
}

function waitForDownload(id) {
  return new Promise((resolve, reject) => {
    const listener = (delta) => {
      if (delta.id !== id || !delta.state) return;
      if (delta.state.current === 'complete') {
        chrome.downloads.onChanged.removeListener(listener);
        chrome.downloads.search({ id }).then(resolve);
      } else if (delta.state.current === 'interrupted') {
        chrome.downloads.onChanged.removeListener(listener);
        reject(new Error('Download was interrupted.'));
      }
    };
    chrome.downloads.onChanged.addListener(listener);
    // In case it completed before the listener was attached.
    chrome.downloads.search({ id }).then((items) => {
      if (items[0]?.state === 'complete') {
        chrome.downloads.onChanged.removeListener(listener);
        resolve(items);
      }
    });
  });
}

init();
