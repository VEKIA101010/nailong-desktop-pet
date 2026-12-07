const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, screen, shell, dialog, clipboard } = require('electron');
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');
const fs = require('fs');
const { getWeather } = require('./weather');

const UPDATE_REPO = 'VEKIA101010/nailong-desktop-pet';

const BASE_W = 300;
const BASE_H = 360;
const SCALES = [0.4, 0.6, 0.8];
const TODO_W = 300;
const TODO_H = 470;
const SNAPSHOT_DIR = process.env.PET_SNAPSHOT_DIR || '';
const ICON_OUT = process.env.PET_ICON_OUT || '';
const DEBUG_RUN = Boolean(SNAPSHOT_DIR || ICON_OUT);
const SNAP_SCALE = 2;

let win = null;
let tray = null;
let todoWin = null;
let dragState = null;
let lastRemindAt = 0;
let pendingTodoFocus = false;
let config = {
  x: null,
  y: null,
  scale: 0.6,
  scaleV: 4,
  lastOpen: '',
  todos: [],
  todoOpen: false,
  launchConfigured: false,
};

if (!DEBUG_RUN) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  }
}

app.setName('桌宠');

app.on('second-instance', () => {
  if (!win) return;
  win.showInactive();
});

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function configPath() {
  return path.join(app.getPath('userData'), 'pet-config.json');
}

function loadConfig() {
  try {
    Object.assign(config, JSON.parse(fs.readFileSync(configPath(), 'utf8')));
  } catch (_) {}

  // 体型档位更新：小 0.4 / 中 0.6 / 大 0.8，旧档位按最接近的迁移
  if (config.scaleV !== 4) {
    if (config.scale >= 0.78) config.scale = 0.8;
    else if (config.scale >= 0.5) config.scale = 0.6;
    else config.scale = 0.4;
    config.scaleV = 4;
    if (!DEBUG_RUN) saveConfig();
  }
  if (!SCALES.includes(config.scale)) config.scale = 0.6;
  if ('lyricsEnabled' in config) {
    delete config.lyricsEnabled;
    if (!DEBUG_RUN) saveConfig();
  }
  if (typeof config.lastOpen !== 'string') config.lastOpen = '';
  if (!Array.isArray(config.todos)) config.todos = [];
  config.todos = config.todos
    .filter((t) => t && typeof t.title === 'string' && t.due)
    .map((t) => ({
      id: String(t.id || `${Date.now()}-${Math.random()}`),
      title: t.title.slice(0, 80),
      due: t.due,
      start: typeof t.start === 'string' ? t.start : '',
      notified: t.notified && typeof t.notified === 'object' ? t.notified : {},
    }));
  if (typeof config.todoOpen !== 'boolean') config.todoOpen = false;
  if (typeof config.launchConfigured !== 'boolean') config.launchConfigured = false;
}

function saveConfig() {
  try {
    fs.mkdirSync(path.dirname(configPath()), { recursive: true });
    fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
  } catch (_) {}
}

function primaryDefaultPosition(w, h) {
  const { workArea } = screen.getPrimaryDisplay();
  return {
    x: Math.round(workArea.x + workArea.width - w - 40),
    y: Math.round(workArea.y + workArea.height - h - 30),
  };
}

function windowIsVisible() {
  if (!win) return false;
  const b = win.getBounds();
  return screen.getAllDisplays().some((d) => {
    const wa = d.workArea;
    const ox = Math.min(b.x + b.width, wa.x + wa.width) - Math.max(b.x, wa.x);
    const oy = Math.min(b.y + b.height, wa.y + wa.height) - Math.max(b.y, wa.y);
    return ox > 80 && oy > 80;
  });
}

/* ------------------------------- 托盘图标 ------------------------------- */

function makeTrayImage() {
  const size = 32;
  const SS = 4;
  const buf = Buffer.alloc(size * size * 4);

  function inside(x, y) {
    const s = size;
    const head = ((x - s * 0.5) / (s * 0.27)) ** 2 + ((y - s * 0.32) / (s * 0.30)) ** 2 <= 1;
    const belly = ((x - s * 0.5) / (s * 0.37)) ** 2 + ((y - s * 0.62) / (s * 0.31)) ** 2 <= 1;
    const body = head || belly;
    const eyeL = ((x - s * 0.41) / (s * 0.085)) ** 2 + ((y - s * 0.30) / (s * 0.10)) ** 2 < 1;
    const eyeR = ((x - s * 0.59) / (s * 0.085)) ** 2 + ((y - s * 0.30) / (s * 0.10)) ** 2 < 1;
    return body && !eyeL && !eyeR;
  }

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let cov = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          if (inside(px + (sx + 0.5) / SS, py + (sy + 0.5) / SS)) cov++;
        }
      }
      const alpha = Math.round((255 * cov) / (SS * SS));
      const i = (py * size + px) * 4;
      buf[i] = 0;
      buf[i + 1] = 0;
      buf[i + 2] = 0;
      buf[i + 3] = alpha;
    }
  }

  const img = nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: 2 });
  img.setTemplateImage(true);
  return img;
}

/* -------------------------------- 菜单 --------------------------------- */

const ACTIONS = [
  { id: 'wave', label: '招手打招呼' },
  { id: 'hug', label: '求抱抱' },
  { id: 'wiggle', label: '扭一扭' },
  { id: 'laugh', label: '开心大笑' },
  { id: 'bite', label: '咬手指' },
  { id: 'sideEye', label: '斜眼看你' },
  { id: 'shrug', label: '我也没办法' },
  { id: 'ignore', label: '不理你了' },
  { id: 'belly', label: '摸摸肚子' },
  { id: 'sad', label: '委屈一下' },
  { id: 'sleep', label: '睡个小觉' },
  { id: 'hop', label: '跳一跳' },
  { id: 'spin', label: '转个圈' },
];

function sendAction(id) {
  if (!win) return;
  if (!win.isVisible()) win.showInactive();
  win.webContents.send('pet:action', id);
}

function setScale(scale) {
  if (!win) return;
  const b = win.getBounds();
  const cx = b.x + b.width / 2;
  const bottom = b.y + b.height;
  const w = Math.round(BASE_W * scale);
  const h = Math.round(BASE_H * scale);
  const x = Math.round(cx - w / 2);
  const y = Math.round(bottom - h);
  win.setBounds({ x, y, width: w, height: h });
  win.webContents.send('pet:scale', scale);
  config.scale = scale;
  config.x = x;
  config.y = y;
  saveConfig();
  positionTodo();
}

function toggleVisible() {
  if (!win) return;
  if (win.isVisible()) {
    win.hide();
    if (todoWin && todoWin.isVisible()) todoWin.hide();
  } else {
    win.showInactive();
    win.webContents.send('pet:scale', config.scale);
    if (config.todoOpen) showTodoPanel(false);
  }
}

/* ------------------------------- 待办清单 ------------------------------- */

function positionTodo() {
  if (!todoWin || todoWin.isDestroyed() || !win) return;
  const b = win.getBounds();
  const area = screen.getDisplayMatching(b).workArea;
  let x = b.x - TODO_W - 12;
  if (x < area.x + 8) x = b.x + b.width + 12;
  x = Math.min(x, area.x + area.width - TODO_W - 8);
  let y = b.y + b.height - TODO_H;
  y = Math.max(area.y + 8, Math.min(y, area.y + area.height - TODO_H - 8));
  todoWin.setBounds({ x: Math.round(x), y: Math.round(y), width: TODO_W, height: TODO_H });
}

function ensureTodoWindow() {
  if (todoWin && !todoWin.isDestroyed()) return todoWin;
  todoWin = new BrowserWindow({
    width: TODO_W,
    height: TODO_H,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  todoWin.setAlwaysOnTop(true, 'floating');
  if (!DEBUG_RUN) todoWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  todoWin.loadFile(path.join(__dirname, 'renderer', 'todo.html'));
  todoWin.once('ready-to-show', () => {
    if (!config.todoOpen) return;
    positionTodo();
    if (pendingTodoFocus) {
      pendingTodoFocus = false;
      todoWin.show();
      todoWin.focus();
    } else {
      todoWin.showInactive();
    }
    todoWin.webContents.send('todo:update', config.todos);
  });
  todoWin.on('closed', () => {
    todoWin = null;
  });
  return todoWin;
}

function showTodoPanel(focus = true) {
  config.todoOpen = true;
  if (!DEBUG_RUN) saveConfig();
  const w = ensureTodoWindow();
  positionTodo();
  if (w.webContents.isLoading()) {
    pendingTodoFocus = focus;
    return;
  }
  if (!w.isVisible()) {
    if (focus) w.show();
    else w.showInactive();
  }
  if (focus) w.focus();
  w.webContents.send('todo:update', config.todos);
}

function hideTodoPanel() {
  config.todoOpen = false;
  if (!DEBUG_RUN) saveConfig();
  if (todoWin && !todoWin.isDestroyed()) todoWin.hide();
}

function toggleTodoPanel() {
  if (config.todoOpen) hideTodoPanel();
  else showTodoPanel(true);
}

function broadcastTodos() {
  if (todoWin && !todoWin.isDestroyed() && !todoWin.webContents.isLoading()) {
    todoWin.webContents.send('todo:update', config.todos);
  }
}

function remainText(ms) {
  if (ms < 0) return '已经过 DDL 啦';
  const min = Math.floor(ms / 60000);
  if (min < 60) return `还有 ${Math.max(1, min)} 分钟就到 DDL`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `还有 ${hr} 小时就到 DDL`;
  return `还有 ${Math.ceil(hr / 24)} 天就到 DDL`;
}

function checkTodoReminder() {
  if (DEBUG_RUN || !win || config.todoOpen) return;
  const tasks = config.todos
    .filter((t) => t.due)
    .sort((a, b) => new Date(a.due) - new Date(b.due));
  if (!tasks.length) return;
  const diff = new Date(tasks[0].due).getTime() - Date.now();
  if (diff > 7 * 86400000) return;
  const gap = diff < 86400000 ? 3 * 60000 : 8 * 60000;
  if (Date.now() - lastRemindAt < gap) return;
  lastRemindAt = Date.now();
  win.webContents.send('pet:todo-remind', `「${tasks[0].title}」${remainText(diff)}，记得快点做哦`);
}

function fmtStartDate(iso) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function startRemindText(task, key) {
  const when = fmtStartDate(task.start);
  if (key === 'week') return `「${task.title}」还有一周就开始啦（${when}），准备一下哦`;
  if (key === 'day3') return `「${task.title}」还有 3 天就开始啦，别忘了哦`;
  if (key === 'day1') return `「${task.title}」明天就要开始啦，记得准备！`;
  return `「${task.title}」现在开始啦，加油！`;
}

function checkStartReminders() {
  if (DEBUG_RUN || !win || !win.isVisible() || config.todoOpen) return;
  const now = Date.now();
  const tasks = config.todos
    .filter((t) => t.start)
    .sort((a, b) => new Date(a.start) - new Date(b.start));
  for (const task of tasks) {
    const startAt = new Date(task.start).getTime();
    if (Number.isNaN(startAt)) continue;
    if (!task.notified || typeof task.notified !== 'object') task.notified = {};
    const marks = [
      ['week', startAt - 7 * 86400000],
      ['day3', startAt - 3 * 86400000],
      ['day1', startAt - 86400000],
      ['started', startAt],
    ];
    const pending = marks.filter(([key, at]) => now >= at && !task.notified[key]);
    if (!pending.length) continue;
    pending.forEach(([key]) => {
      task.notified[key] = true;
    });
    saveConfig();
    win.webContents.send('pet:todo-remind', startRemindText(task, pending[pending.length - 1][0]));
    return;
  }
}

const LEISURE_KEYS = [
  'bilibili', '哔哩哔哩', '抖音', 'douyin', '爱奇艺', 'iqiyi', '腾讯视频', 'youku', '优酷',
  'netflix', 'youtube', 'steam', 'epic games', '英雄联盟', 'league of legends', '原神', 'genshin',
];

let leisureStreak = 0;

function frontmostInfo() {
  return new Promise((resolve) => {
    const script = `tell application "System Events"
  set p to first application process whose frontmost is true
  set n to name of p
  try
    set w to name of front window of p
  on error
    set w to ""
  end try
end tell
return n & "|" & w`;
    let out = '';
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      resolve(value);
    };
    let proc;
    try {
      proc = spawn('osascript', ['-e', script], { stdio: ['ignore', 'pipe', 'ignore'] });
    } catch (_) {
      finish('');
      return;
    }
    const timer = setTimeout(() => {
      try {
        proc.kill();
      } catch (_) {}
      finish(out.trim());
    }, 8000);
    proc.stdout.on('data', (d) => {
      out += d;
    });
    proc.on('close', () => {
      clearTimeout(timer);
      finish(out.trim());
    });
    proc.on('error', () => {
      clearTimeout(timer);
      finish('');
    });
  });
}

async function checkLeisure() {
  if (DEBUG_RUN || !win || !win.isVisible()) return;
  const info = await frontmostInfo();
  if (!info) return;
  const [app, title = ''] = info.split('|');
  const hay = `${app} ${title}`.toLowerCase();
  if (!LEISURE_KEYS.some((key) => hay.includes(key))) {
    leisureStreak = 0;
    return;
  }
  leisureStreak += 1;
  if (leisureStreak < 3) return;
  leisureStreak = 0;
  if (Math.random() >= 0.3) return;
  const lines = ['已经连续摸鱼三次啦，去学会儿吧～', '该学习/工作啦，别一直玩哦', '起来做点正事吧，我陪着你！'];
  win.webContents.send('pet:study-remind', lines[Math.floor(Math.random() * lines.length)]);
}

let lastClipboardText = '';
let clipboardTimer = null;

function startClipboardWatch() {
  try {
    lastClipboardText = clipboard.readText();
  } catch (_) {}
  clipboardTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    let text = '';
    try {
      text = clipboard.readText();
    } catch (_) {
      return;
    }
    if (!text || text === lastClipboardText) return;
    lastClipboardText = text;
    const trimmed = text.trim();
    if (trimmed.length < 2 || trimmed.length > 5000) return;
    if (!/[\p{L}]/u.test(trimmed)) return;
    win.webContents.send('pet:clipboard', trimmed);
  }, 900);
}

function translateText(raw) {
  const text = String(raw || '').slice(0, 5000);
  if (!text.trim()) {
    notify('剪贴板里没有可翻译的文字哦');
    return;
  }
  let prev = '';
  try {
    prev = clipboard.readText();
  } catch (_) {}
  if (prev !== text) {
    try {
      clipboard.writeText(text);
    } catch (_) {}
    lastClipboardText = text;
  }
  const script = `open -a Translate >/dev/null 2>&1
sleep 1.2
osascript -e 'tell application "System Events" to keystroke "v" using command down'`;
  const proc = spawn('/bin/bash', ['-c', script]);
  proc.on('close', (code) => {
    if (code !== 0) notify('翻译窗口没打开，检查一下辅助功能权限～');
  });
  if (prev !== text) {
    setTimeout(() => {
      try {
        if (clipboard.readText() === text) {
          clipboard.writeText(prev);
          lastClipboardText = prev;
        }
      } catch (_) {}
    }, 3500);
  }
}

function maybeMorningGreeting() {
  const today = new Date().toLocaleDateString('sv-SE');
  if (config.lastOpen === today) return;
  config.lastOpen = today;
  saveConfig();
  setTimeout(() => sendAction('morning'), 1200);
}

function loginItemEnabled() {
  try {
    return Boolean(app.getLoginItemSettings().openAtLogin);
  } catch (_) {
    return false;
  }
}

function setLoginItem(enabled) {
  try {
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
  } catch (_) {}
}

function notify(text) {
  if (win && !win.isDestroyed()) win.webContents.send('pet:notice', text);
}

function compareVersion(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

function launchUpdater(zipPath) {
  const appPath = path.dirname(path.dirname(path.dirname(process.execPath)));
  const tmpDir = path.join(os.tmpdir(), 'nailong-update');
  const script = `#!/bin/bash
sleep 1
APP="$1"; ZIP="$2"; TMP="$3"
rm -rf "$TMP" "$APP.old"
mkdir -p "$TMP"
/usr/bin/ditto -x -k "$ZIP" "$TMP" || exit 1
NEW=$(/usr/bin/find "$TMP" -maxdepth 1 -name "*.app" -type d | head -1)
[ -n "$NEW" ] || exit 1
mv "$APP" "$APP.old" || exit 1
if mv "$NEW" "$APP"; then
  /usr/bin/xattr -dr com.apple.quarantine "$APP" 2>/dev/null
  rm -rf "$APP.old"
  /usr/bin/open "$APP"
else
  mv "$APP.old" "$APP"
fi
rm -rf "$TMP" "$ZIP"
`;
  const scriptPath = path.join(os.tmpdir(), 'nailong-update.sh');
  fs.writeFileSync(scriptPath, script, { mode: 0o755 });
  const child = spawn('/bin/bash', [scriptPath, appPath, zipPath, tmpDir], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
}

async function checkForUpdates() {
  if (!UPDATE_REPO || UPDATE_REPO.startsWith('OWNER')) {
    notify('更新仓库还没配置好哦');
    return;
  }
  notify('我去看看有没有新版本…');
  try {
    const res = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
      headers: { 'User-Agent': 'nailong-desktop-pet', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rel = await res.json();
    const current = app.getVersion();
    const latest = String(rel.tag_name || '');
    if (compareVersion(latest, current) <= 0) {
      notify(`已经是最新版本啦（v${current}）`);
      return;
    }
    const asset = (rel.assets || []).find((a) => /\.zip$/i.test(a.name));
    if (!asset) {
      notify('新版本还没传安装包，晚点再试～');
      return;
    }
    app.focus({ steal: true });
    const ans = await dialog.showMessageBox({
      type: 'question',
      buttons: ['下载并更新', '稍后'],
      defaultId: 0,
      cancelId: 1,
      message: `发现新版本 ${latest}`,
      detail: `当前 v${current}，现在更新吗？更新时桌宠会重启一下。`,
    });
    if (ans.response !== 0) return;
    notify('正在下载新版本…');
    const dl = await fetch(asset.browser_download_url, {
      headers: { 'User-Agent': 'nailong-desktop-pet' },
      signal: AbortSignal.timeout(180000),
    });
    if (!dl.ok) throw new Error(`HTTP ${dl.status}`);
    const zipPath = path.join(os.tmpdir(), 'nailong-update.zip');
    fs.writeFileSync(zipPath, Buffer.from(await dl.arrayBuffer()));
    if (!app.isPackaged) {
      notify('开发模式下不执行替换');
      return;
    }
    notify('下载好啦，马上更新…');
    launchUpdater(zipPath);
    setTimeout(() => app.quit(), 800);
  } catch (_) {
    notify('检查更新失败，晚点再试～');
  }
}

function buildAppMenu() {
  const scaleItem = (label, value) => ({
    label,
    type: 'radio',
    checked: Math.abs(config.scale - value) < 0.001,
    click: () => setScale(value),
  });

  return Menu.buildFromTemplate([
    { label: '奶龙 · 桌面宠物', enabled: false },
    { type: 'separator' },
    {
      label: '和它互动',
      submenu: ACTIONS.map((a) => ({ label: a.label, click: () => sendAction(a.id) })),
    },
    { label: '报个时间', click: () => sendAction('time') },
    { label: '报个天气', click: () => sendAction('weather') },
    { label: '翻译剪贴板', click: () => translateText(clipboard.readText()) },
    { label: config.todoOpen ? '收起待办清单' : '显示待办清单', click: toggleTodoPanel },
    { type: 'separator' },
    { label: '玩扫雷', click: () => shell.openExternal('http://www.minesweeper.cn') },
    { label: '去学习', click: () => shell.openExternal('https://www.raysecon.com/poros/') },
    { type: 'separator' },
    { label: '体型大小', submenu: [scaleItem('小', 0.4), scaleItem('中', 0.6), scaleItem('大', 0.8)] },
    { label: '开机自动启动', type: 'checkbox', checked: loginItemEnabled(), click: (item) => setLoginItem(item.checked) },
    { label: win && win.isVisible() ? '隐藏桌宠' : '显示桌宠', click: toggleVisible },
    { type: 'separator' },
    { label: '检查更新', click: () => checkForUpdates() },
    { label: '退出桌宠', click: () => app.quit() },
  ]);
}

/* -------------------------------- 窗口 --------------------------------- */

function createWindow() {
  const s = config.scale;
  const w = Math.round(BASE_W * s);
  const h = Math.round(BASE_H * s);
  let { x, y } = config;
  if (x == null || y == null) {
    const def = primaryDefaultPosition(w, h);
    x = def.x;
    y = def.y;
  }

  win = new BrowserWindow({
    width: DEBUG_RUN ? BASE_W * SNAP_SCALE : w,
    height: DEBUG_RUN ? BASE_H * SNAP_SCALE : h,
    x: DEBUG_RUN ? 0 : x,
    y: DEBUG_RUN ? 0 : y,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });

  win.setAlwaysOnTop(true, 'floating');
  if (!DEBUG_RUN) {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    if (!windowIsVisible()) {
      const def = primaryDefaultPosition(w, h);
      win.setPosition(def.x, def.y);
      config.x = def.x;
      config.y = def.y;
      saveConfig();
    }
  }

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), {
    query: DEBUG_RUN ? { debug: '1' } : {},
  });

  win.once('ready-to-show', () => {
    win.showInactive();
    win.webContents.send('pet:scale', DEBUG_RUN ? SNAP_SCALE : config.scale);
    if (SNAPSHOT_DIR) runSnapshots();
    if (ICON_OUT) runIconCapture();
    if (!DEBUG_RUN) maybeMorningGreeting();
  });

  win.on('closed', () => {
    win = null;
  });
}

/* ------------------------------ 调试截图 ------------------------------- */

async function runSnapshots() {
  fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
  const shots = [
    { name: '01-idle', state: 'idle', t: 300 },
    { name: '02-wave', state: 'wave', t: 700 },
    { name: '03-wiggle', state: 'wiggle', t: 420 },
    { name: '04-sad', state: 'sad', t: 1400 },
    { name: '05-sideeye', state: 'sideEye', t: 1000 },
    { name: '06-sleep', state: 'sleep', t: 1100 },
    { name: '07-laugh', state: 'laugh', t: 600 },
    { name: '08-hop', state: 'hop', t: 430 },
    { name: '09-spin', state: 'spin', t: 380 },
    { name: '10-dragging', state: 'dragging', t: 400 },
    { name: '11-bubble', state: 'wave', t: 700, bubble: '今天也要开心哦～' },
    { name: '13-morning', state: 'morning', t: 200 },
    { name: '14-belly', state: 'belly', t: 200 },
    { name: '15-hurt', state: 'hurt', t: 200 },
    { name: '16-translate', state: 'idle', t: 200, translate: '把这段文字翻译一下' },
  ];

  await wait(1400);
  await win.webContents.executeJavaScript(`window.__petDebug.scale(${SNAP_SCALE})`);
  await wait(400);

  for (const shot of shots) {
    await win.webContents.executeJavaScript('window.__petDebug.clear()');
    await win.webContents.executeJavaScript('window.__petDebug.hideBubble()');
    await win.webContents.executeJavaScript(`window.__petDebug.setState(${JSON.stringify(shot.state)})`);
    if (shot.bubble) {
      await win.webContents.executeJavaScript(`window.__petDebug.say(${JSON.stringify(shot.bubble)})`);
    }
    if (shot.translate) {
      await win.webContents.executeJavaScript(`window.__petDebug.showTranslate(${JSON.stringify(shot.translate)})`);
    }
    await wait(200);
    await win.webContents.executeJavaScript(`window.__petDebug.freeze(${shot.t})`);
    await wait(220);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(SNAPSHOT_DIR, `${shot.name}.png`), img.toPNG());
  }

  app.quit();
}

async function runIconCapture() {
  win.hide();
  const iconWin = new BrowserWindow({
    width: 512,
    height: 512,
    x: 40,
    y: 40,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  await iconWin.loadFile(path.join(__dirname, 'renderer', 'icon.html'));
  iconWin.showInactive();
  await wait(900);
  const img = await iconWin.webContents.capturePage();
  fs.writeFileSync(ICON_OUT, img.toPNG());
  iconWin.destroy();
  app.quit();
}

/* ------------------------------ IPC 事件 ------------------------------- */

ipcMain.on('pet:ignore-mouse', (_e, ignore) => {
  if (!win) return;
  win.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
});

ipcMain.on('pet:drag-start', (_e, p) => {
  if (!win) return;
  const [wx, wy] = win.getPosition();
  dragState = { mx: p.mx, my: p.my, wx, wy };
});

ipcMain.on('pet:drag-move', (_e, p) => {
  if (!win || !dragState) return;
  win.setPosition(
    Math.round(dragState.wx + (p.mx - dragState.mx)),
    Math.round(dragState.wy + (p.my - dragState.my))
  );
  if (config.todoOpen) positionTodo();
});

ipcMain.on('pet:drag-end', () => {
  if (!win || !dragState) return;
  dragState = null;
  const [x, y] = win.getPosition();
  config.x = x;
  config.y = y;
  saveConfig();
});

ipcMain.on('pet:menu', () => {
  if (!win) return;
  buildAppMenu().popup({ window: win });
});

ipcMain.on('pet:quit', () => {
  app.quit();
});

ipcMain.handle('pet:get-scale', () => (DEBUG_RUN ? SNAP_SCALE : config.scale));

ipcMain.handle('weather:get', () => getWeather());

ipcMain.on('pet:translate', (_e, text) => translateText(text));

/* ------------------------------ 待办 IPC ------------------------------- */

ipcMain.handle('todo:get', () => ({
  tasks: config.todos.slice().sort((a, b) => new Date(a.due) - new Date(b.due)),
  open: config.todoOpen,
}));

ipcMain.handle('todo:add', (_e, payload = {}) => {
  const title = String(payload.title || '').trim().slice(0, 60);
  const due = payload.due ? new Date(payload.due) : null;
  if (!title || !due || Number.isNaN(due.getTime())) return { ok: false };
  const start = payload.start ? new Date(payload.start) : null;
  const validStart = start && !Number.isNaN(start.getTime()) ? start : null;
  const notified = {};
  if (validStart) {
    const at = validStart.getTime();
    const now = Date.now();
    if (now >= at - 7 * 86400000) notified.week = true;
    if (now >= at - 3 * 86400000) notified.day3 = true;
    if (now >= at - 86400000) notified.day1 = true;
    if (now >= at) notified.started = true;
  }
  config.todos.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    due: due.toISOString(),
    start: validStart ? validStart.toISOString() : '',
    notified,
  });
  config.todos.sort((a, b) => new Date(a.due) - new Date(b.due));
  saveConfig();
  broadcastTodos();
  return { ok: true };
});

ipcMain.handle('todo:delete', (_e, id) => {
  config.todos = config.todos.filter((t) => t.id !== id);
  saveConfig();
  broadcastTodos();
  return { ok: true };
});

ipcMain.on('todo:close', () => {
  hideTodoPanel();
});

/* ------------------------------- 启动 ---------------------------------- */

app.whenReady().then(() => {
  loadConfig();
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  if (app.setActivationPolicy) app.setActivationPolicy('accessory');

  createWindow();

  if (!DEBUG_RUN) {
    lastRemindAt = Date.now();
    setInterval(() => {
      checkTodoReminder();
      checkStartReminders();
    }, 60000);
    setInterval(checkLeisure, 60 * 60 * 1000);
    startClipboardWatch();
    if (config.todoOpen) setTimeout(() => showTodoPanel(false), 600);

    if (!config.launchConfigured) {
      setLoginItem(true);
      config.launchConfigured = true;
      saveConfig();
    }

    tray = new Tray(makeTrayImage());
    tray.setToolTip('奶龙桌宠');
    tray.on('click', () => tray.popUpContextMenu(buildAppMenu()));
    tray.on('right-click', () => tray.popUpContextMenu(buildAppMenu()));
  }
});

app.on('before-quit', () => {
  if (DEBUG_RUN || !win) return;
  const [x, y] = win.getPosition();
  config.x = x;
  config.y = y;
  saveConfig();
});
