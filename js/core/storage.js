/**
 * storage.js — 工程持久化
 *   1. IndexedDB 自动保存（防丢）
 *   2. 保存/打开 .json 文件（跨机器交付）
 *   3. 新建/打开工程前先把当前工程备份一份，误操作能找回来
 *   4. 交给 server.js 调用：保存到 Python 后端
 */
import { bus } from './eventBus.js';
import { project, LS_KEY } from './project.js';
import { debounce, statusNote } from './utils.js';
import { inDesktopShell, saveTextFile } from './csv.js';

/** 新建/打开工程前的那一份（「恢复上一个工程」用） */
const BACKUP_KEY = 'hmi-designer-prev-project-v1';
const DB_NAME = 'hmi-designer';
const STORE_NAME = 'projects';
const LIMIT_MB = 20;
const MB = 1024 * 1024;
let db = null;
let cachedBackup = null;
let pendingBackup = null;
let loadFailed = false;

function openCache() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE_NAME);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const connection = req.result;
      connection.onversionchange = () => {
        connection.close();
        if (db === connection) db = null;
      };
      resolve(connection);
    };
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('浏览器存储事务已中止'));
  });
}

function projectRecord(data, json = JSON.stringify(data), at = Date.now()) {
  const blob = new Blob([json], { type: 'application/json' });
  if (blob.size > LIMIT_MB * MB) throw new RangeError('工程超过 ' + LIMIT_MB + ' MB');
  return {
    blob, at,
    info: { name: data.meta?.name || '未命名', pages: data.pages.length, vars: (data.variables || []).length },
  };
}

function readLegacy(key) {
  try {
    const raw = localStorage.getItem(key);
    const data = JSON.parse(raw || 'null');
    return Array.isArray(data?.pages) && data.pages.length ? { raw, data } : null;
  } catch { return null; }
}

// 同一事务里检查空槽并迁移。只有事务完成后才清理原值，其他标签页的迁移也不会覆盖新档。
async function readCache(legacy) {
  const tx = db.transaction(STORE_NAME, legacy.size ? 'readwrite' : 'readonly');
  const done = transactionDone(tx);
  const store = tx.objectStore(STORE_NAME);
  const records = new Map();
  const migratedKeys = [];
  for (const key of [LS_KEY, BACKUP_KEY]) {
    const req = store.get(key);
    req.onsuccess = () => {
      const old = legacy.get(key);
      const record = req.result;
      if (record) records.set(key, record);
      else if (old) {
        const migrated = projectRecord(old.data, old.raw, 0);
        store.put(migrated, key);
        records.set(key, migrated);
        migratedKeys.push(key);
      }
    };
  }
  await done;
  for (const key of migratedKeys) {
    const { raw } = legacy.get(key);
    try { if (localStorage.getItem(key) === raw) localStorage.removeItem(key); } catch { /* 保留旧档 */ }
  }
  return records;
}

function putCache(entries) {
  if (!db || loadFailed) throw new Error('浏览器存储不可用');
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const done = transactionDone(tx);
  const store = tx.objectStore(STORE_NAME);
  for (const [key, record] of entries) store.put(record, key);
  // 刷新、隐藏或关闭页面时也可以立即提交。
  tx.commit?.();
  return done;
}

/* ── 「保存」写回同一个文件（File System Access API） ──────────────
   浏览器下载是没法覆盖原文件的（同名会变成「名字 (1).json」），所以：
     · 支持 showSaveFilePicker（Chrome/Edge + http://127.0.0.1 或 https）：
       「保存」写回上次打开/另存为的那个文件，只有「另存为」才另选文件；
     · 浏览器没有文件选择器（例如普通 HTTP 远程访问）：保存到浏览器工程缓存，
       需要 .LE 文件时走单独的下载入口。
     · **桌面窗口（PyWebView / exe）**：没有 File System Access 的句柄可用，
       改由 Python 那边弹原生「另存为」（跟导出同一套），并把**完整路径**记下来 ——
       之后「保存」就按这个路径写回（见 desktopPath）。 */
let fileHandle = null;                       // 当前工程对应的文件句柄（浏览器）
let desktopPath = '';                        // 当前工程对应的文件路径（桌面窗口：Python 保存框给回来的）
/* 工程文件后缀：**新的用 .LE**（现场要求），老的 .json **照样能打开** ——
   所以选文件/保存框里两种都列出来，打开时的解析也只看内容不看后缀。 */
export const PROJECT_EXT = '.LE';
const JSON_TYPES = [{ description: 'HMI 工程文件 (*.LE)', accept: { 'application/json': [PROJECT_EXT, '.json'] } }];
const canPick = () => typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';
const jsonText = () => JSON.stringify(project.data, null, 2);
const baseNameOf = (p) => String(p || '').split(/[\\/]/).pop() || '';

/** 文件名里不能有的字符换掉（工程名是随手输入的，别把下载/选择器搞崩） */
function safeName(n) {
  return String(n || 'hmi-project').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim() || 'hmi-project';
}
function plainFileName() { return `${safeName(project.data?.meta?.name)}${PROJECT_EXT}`; }
function datedFileName() {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `${safeName(project.data?.meta?.name)}-${d}${PROJECT_EXT}`;
}

/** 写进一个文件句柄（权限被回收时再要一次；拿不到就抛错让上层退回「另存为」） */
async function writeHandle(h) {
  if (h.queryPermission) {
    let p = await h.queryPermission({ mode: 'readwrite' });
    if (p !== 'granted') p = await h.requestPermission({ mode: 'readwrite' });
    if (p !== 'granted') throw new Error('没拿到写这个文件的权限');
  }
  const w = await h.createWritable();
  await w.write(JSON.stringify(project.data, null, 2));
  await w.close();
}

let dirty = false;
let lastSaveAt = 0;
let lastBytes = 0;
let saveSeq = 0;
let restoring = false;

function paintSave(record) {
  lastSaveAt = record.at;
  lastBytes = record.blob.size;
  const t = new Date(record.at).toLocaleTimeString('zh-CN', { hour12: false });
  const el = document.getElementById('stSave');
  if (el) el.textContent = `已自动保存 ${t}（${(lastBytes / MB).toFixed(1)}MB）`;
}

function saveError(error) {
  const reason = error instanceof RangeError ? `工程超过 ${LIMIT_MB} MB`
    : error?.name === 'QuotaExceededError' ? '浏览器存储空间不足' : '浏览器存储不可用';
  const el = document.getElementById('stSave');
  if (el) el.textContent = `自动保存失败：${reason}，请保存 .LE 工程文件`;
  console.warn('[storage]', error);
}

/** 防抖期间离开页面时，直接创建和提交事务。 */
async function writeCache() {
  if (restoring) return false;
  const seq = ++saveSeq;
  dirty = false;
  try {
    const record = projectRecord(project.data);
    await putCache([[LS_KEY, record]]);
    if (seq === saveSeq) paintSave(record);
    return true;
  } catch (e) {
    if (seq === saveSeq) saveError(e);
    return false;
  }
}

const autoSave = debounce(() => { if (dirty) writeCache(); }, 800);
function markDirty() { dirty = true; autoSave(); }

export const storage = {
  async load() {
    const legacy = new Map();
    for (const key of [LS_KEY, BACKUP_KEY]) {
      const old = readLegacy(key);
      if (old) legacy.set(key, old);
    }
    try {
      db ||= await openCache();
      const records = await readCache(legacy);
      cachedBackup = records.get(BACKUP_KEY) || null;
      const active = records.get(LS_KEY);
      const data = active ? JSON.parse(await active.blob.text()) : null;
      lastBytes = active?.blob.size || 0;
      lastSaveAt = active?.at || 0;
      loadFailed = false;
      return data;
    } catch (e) {
      loadFailed = true;
      console.warn('[storage] 读取本机工程失败', e);
      const backup = legacy.get(BACKUP_KEY);
      cachedBackup = backup ? projectRecord(backup.data, backup.raw, 0) : null;
      return legacy.get(LS_KEY)?.data || null;
    }
  },

  init() {
    if (loadFailed) saveError(new Error('读取本机工程失败'));
    // 切页只变更编辑视图，无需重新序列化整份工程。
    bus.on('project:changed', change => { if (!change?.viewOnly) markDirty(); });
    bus.on('mode:changed', ({ mode }) => { if (mode === 'edit') markDirty(); });
    const flushOnLeave = () => { if (dirty) this.cacheNow(); };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flushOnLeave();
    });
    window.addEventListener('pagehide', flushOnLeave);
    window.addEventListener('beforeunload', flushOnLeave);
  },

  /** 启动时从服务器读回工程后直接缓存。 */
  cacheNow() { autoSave.cancel(); return writeCache(); },

  saveInfo() {
    return {
      origin: location.origin,
      key: LS_KEY,
      mb: (lastBytes / MB).toFixed(2),
      bytes: lastBytes,
      limitMb: LIMIT_MB,
      lastAt: lastSaveAt,
      backupKey: BACKUP_KEY,
      backup: this.backupInfo(),
    };
  },

  /** 下载一份工程文件（fileName 不给就带日期）。返回文件名。 */
  exportFile(fileName) {
    const name = fileName || datedFileName();
    const blob = new Blob([JSON.stringify(project.data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);   // 必须在 DOM 内，游离锚点的下载在 Chromium 不可靠
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    return name;
  },

  /* ── 保存 / 另存为 / 打开（能写回同一个文件就写回） ── */
  canSaveInPlace() { return canPick() || inDesktopShell(); },
  currentFile() { return fileHandle ? fileHandle.name : baseNameOf(desktopPath); },
  /** 换工程/退出当前文件时忘掉句柄（新建、读服务器之后「保存」要重新问存哪） */
  forgetFile() { fileHandle = null; desktopPath = ''; },

  /**
   * 有当前文件就写回它。有文件选择器时可选择新文件，否则保存到浏览器工程缓存。
   * @returns {Promise<{name:string, inPlace?:boolean, cached?:boolean, download?:boolean, cancelled?:boolean} | null>}
   */
  async save() {
    if (fileHandle) {
      try {
        await writeHandle(fileHandle);
        return { name: fileHandle.name, inPlace: true };
      } catch (e) {
        fileHandle = null;          // 句柄失效（权限没了/文件被挪走）→ 退回另存为
      }
    }
    // 桌面窗口：上次「另存为」选的那个路径 → 直接写回去（不弹框）
    if (inDesktopShell() && desktopPath) {
      const r = await saveTextFile(baseNameOf(desktopPath), jsonText(), { kind: 'json', path: desktopPath });
      if (r.ok && r.path) return { name: baseNameOf(r.path), inPlace: true };
      if (r.cancelled) return { cancelled: true };
      desktopPath = '';             // 写不回去了 → 退回「另存为」
    }
    if (this.canSaveInPlace()) return this.saveAs();
    const name = project.data?.meta?.name || '未命名工程';
    return await this.cacheNow() ? { name, cached: true } : null;
  },

  /**
   * 另存为：选一个新的文件。
   * 浏览器支持选择器就弹系统框（能记住句柄，「保存」直接写回）；不支持就退回下载。
   * ⚠ 桌面窗口（exe）走 Python 那套原生保存框：WebView2 里 `<a download>` 没人接（文件不落盘），
   *   而 File System Access 的句柄在那边也不可靠 —— 见 js/core/csv.js 的 saveTextFile。
   */
  async saveAs() {
    if (inDesktopShell()) {
      const r = await saveTextFile(datedFileName(), jsonText(), { kind: 'json' });
      if (r.cancelled) return { cancelled: true };
      if (!r.ok) throw new Error(r.error || '保存失败');
      if (r.path) {
        desktopPath = r.path;                                  // 记住完整路径：「保存」以后就写回它
        return { name: baseNameOf(r.path), path: r.path, picked: true };
      }
      return { name: r.path || '', download: true };
    }
    if (canPick()) {
      const h = await window.showSaveFilePicker({ suggestedName: datedFileName(), types: JSON_TYPES });
      await writeHandle(h);
      fileHandle = h;
      return { name: h.name, picked: true };
    }
    return { name: this.exportFile(plainFileName()), download: true };
  },

  /** 用系统文件选择器打开工程（顺便记住句柄，之后「保存」就写回这个文件） */
  async pickAndOpen() {
    const [h] = await window.showOpenFilePicker({ multiple: false, types: JSON_TYPES });
    const file = await h.getFile();
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.pages) || !data.meta) throw new Error('不是有效的工程文件');
    this.replaceProject(data, '打开工程');
    fileHandle = h;
    return { data, name: h.name };
  },

  /* ── 换工程时的「后悔药」：新建/打开都会先把当前工程备份一份 ── */
  backupCurrent() {
    pendingBackup = (async () => {
      try {
        const record = projectRecord(project.data);
        await putCache([[BACKUP_KEY, record]]);
        cachedBackup = record;
      } catch (e) {
        console.warn('[storage] 备份上一个工程失败', e);
        statusNote('上一份工程备份失败，请检查工程大小及浏览器存储空间。');
      }
    })();
    return pendingBackup;
  },
  backupInfo() { return cachedBackup?.info || null; },
  hasBackup() { return !!this.backupInfo(); },

  /** 在同一事务中交换当前工程和上一份备份。 */
  async restoreBackup() {
    await pendingBackup;
    if (!cachedBackup || restoring) return null;
    const record = cachedBackup;
    const data = JSON.parse(await record.blob.text());
    if (restoring || cachedBackup !== record) throw new Error('备份已变更，请重试');
    if (data.meta) delete data.meta.autoSeed;
    const backup = projectRecord(project.data);
    const active = projectRecord(data);
    const seq = ++saveSeq;
    autoSave.cancel();
    dirty = false;
    restoring = true;
    try {
      await putCache([[LS_KEY, active], [BACKUP_KEY, backup]]);
    } catch (e) {
      markDirty();
      throw e;
    } finally {
      restoring = false;
    }
    cachedBackup = backup;
    this.forgetFile();
    project.replaceData(data);
    project.commit('恢复上一个工程');
    if (seq === saveSeq) paintSave(active);
    return data;
  },

  /**
   * 替换整个工程（新建 / 打开都走这里）：**先备份当前工程**再换，
   * 以便之后恢复。
   * @param {{backup?:boolean}} [opts] backup:false = 别备份（当前这份只是"没动过的默认演示工程"时，
   *   存下来只会把「恢复上一个工程」里真正有用的那份顶掉）
   */
  replaceProject(data, label = '打开工程', opts = {}) {
    if (opts.backup !== false) this.backupCurrent();
    fileHandle = null;                  // 换工程了：保存要重新问存哪个文件（打开时由 pickAndOpen 再设回来）
    project.replaceData(data);
    project.commit(label);
    return data;
  },

  /** 打开工程文件 */
  importFile(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        try {
          const data = JSON.parse(fr.result);
          if (!Array.isArray(data.pages) || !data.meta) throw new Error('不是有效的工程文件');
          this.replaceProject(data, '打开工程');
          resolve(data);
        } catch (e) { reject(e); }
      };
      fr.onerror = () => reject(fr.error);
      fr.readAsText(file, 'utf-8');
    });
  },
};
