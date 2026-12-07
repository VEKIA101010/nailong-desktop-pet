const api = window.petAPI;
const listEl = document.getElementById('list');
const emptyEl = document.getElementById('empty');
const formEl = document.getElementById('form');
const titleEl = document.getElementById('title');
const dueEl = document.getElementById('due');
const startEl = document.getElementById('start');
const errEl = document.getElementById('error');

let tasks = [];

const pad = (n) => String(n).padStart(2, '0');

function defaultDue() {
  const d = new Date(Date.now() + 86400000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T09:00`;
}

function fmtDue(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d.toDateString() === now.toDateString()) return `今天 ${hm}`;
  if (d.toDateString() === tomorrow.toDateString()) return `明天 ${hm}`;
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm}`;
}

function remainText(iso) {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff < 0) return '已过期';
  const min = Math.floor(diff / 60000);
  if (min < 60) return `剩 ${Math.max(1, min)} 分钟`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `剩 ${hr} 小时`;
  return `剩 ${Math.ceil(hr / 24)} 天`;
}

function startText(iso) {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return '已开始';
  const hr = Math.floor(diff / 3600000);
  if (hr < 1) return '马上开始';
  if (hr < 24) return `还有 ${hr} 小时开始`;
  return `还有 ${Math.ceil(hr / 24)} 天开始`;
}

function render() {
  const arr = tasks.slice().sort((a, b) => new Date(a.due) - new Date(b.due));
  listEl.textContent = '';
  emptyEl.style.display = arr.length ? 'none' : 'block';

  for (const task of arr) {
    const item = document.createElement('div');
    item.className = 'item';

    const main = document.createElement('div');
    main.className = 'main';

    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = task.title;
    name.title = task.title;

    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${fmtDue(task.due)} · ${remainText(task.due)}`;
    if (new Date(task.due).getTime() < Date.now()) meta.classList.add('overdue');

    main.append(name, meta);

    if (task.start) {
      const startMeta = document.createElement('div');
      startMeta.className = 'meta start';
      startMeta.textContent = `开始 ${fmtDue(task.start)} · ${startText(task.start)}`;
      main.append(startMeta);
    }

    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = '×';
    del.title = '删除';
    del.addEventListener('click', async () => {
      tasks = tasks.filter((t) => t.id !== task.id);
      render();
      await api.deleteTodo(task.id);
    });

    item.append(main, del);
    listEl.append(item);
  }
}

async function refresh() {
  try {
    const state = await api.getTodos();
    tasks = state.tasks || [];
    render();
  } catch (_) {}
}

formEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = titleEl.value.trim();
  const due = dueEl.value;
  const start = startEl.value;
  if (!title) {
    errEl.textContent = '先写一下要做什么吧';
    return;
  }
  if (!due) {
    errEl.textContent = '给个 DDL 吧，我好提醒你';
    return;
  }
  if (start && new Date(start) >= new Date(due)) {
    errEl.textContent = '开始时间要早于 DDL 哦';
    return;
  }
  errEl.textContent = '';
  const res = await api.addTodo({
    title,
    due: new Date(due).toISOString(),
    start: start ? new Date(start).toISOString() : '',
  });
  if (res && res.ok) {
    titleEl.value = '';
    startEl.value = '';
    titleEl.focus();
    await refresh();
  } else {
    errEl.textContent = '添加失败了，再试一次';
  }
});

document.getElementById('close').addEventListener('click', () => api.closeTodo());

api.onTodoUpdate((next) => {
  tasks = next || [];
  render();
});

dueEl.value = defaultDue();
titleEl.focus();
refresh();
setInterval(render, 30000);
