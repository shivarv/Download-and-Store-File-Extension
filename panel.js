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
  save: $('save'), status: $('status'),
};

// Kept in memory so Save can ask for permission right away, while the click
// still counts as a user gesture.
let dirHandle = null;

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
    await idb.set('dirHandle', handle);
    updateDestLabel();
    setStatus(`Destination set to "${handle.name}".`, 'ok');
  } catch (e) {
    if (e.name !== 'AbortError') setStatus('Could not choose folder: ' + e.message, 'err');
  }
});

els.clearFolder.addEventListener('click', async () => {
  dirHandle = null;
  await idb.del('dirHandle');
  updateDestLabel();
  setStatus('Using the default Downloads folder.', 'ok');
});

els.save.addEventListener('click', save);
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 's') {
    e.preventDefault();
    save();
  }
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
