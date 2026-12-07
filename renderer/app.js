const stage = document.getElementById('stage');
const hit = document.getElementById('hit');
const sprite = document.getElementById('sprite');
const bubble = document.getElementById('bubble');
const fx = document.getElementById('fx');
const translateBtn = document.getElementById('translateBtn');
const api = window.petAPI;

const isDebug = new URLSearchParams(location.search).has('debug');
if (isDebug) document.body.classList.add('debug');

/* ---------------------------- 精灵图帧配置 ---------------------------- */

const SW = 216;
const SH = 234;

const FRAMES = {
  idle: [[0, 0]],
  morning: [[3, 1]],
  wave: [[3, 1], [3, 2]],
  hug: [[1, 0], [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7]],
  laugh: [[4, 1], [4, 2], [4, 3], [4, 2]],
  bite: [[7, 0], [7, 2]],
  sad: [[5, 3]],
  sleep: [[5, 5]],
  sideEye: [[8, 2]],
  shrug: [[6, 2]],
  ignore: [[10, 1], [10, 2]],
  hurt: [[4, 4]],
  belly: [[11, 0]],
  wiggle: [[9, 1], [9, 2], [9, 3], [9, 4], [9, 5], [9, 6], [9, 7]],
  spin: [
    [9, 0], [9, 1], [9, 2], [9, 3], [9, 4], [9, 5], [9, 6], [9, 7],
    [10, 0], [10, 1], [10, 2], [10, 3], [10, 4], [10, 5], [10, 6], [10, 7],
  ],
  hop: [[0, 0]],
};

const CONFIG = {
  idle: { fps: 1 },
  morning: { fps: 1, dur: 4200 },
  wave: { fps: 3.5, dur: 4200 },
  hug: { fps: 10, dur: 5000 },
  laugh: { fps: 6, dur: 3800 },
  bite: { fps: 1.3, dur: 4600 },
  sad: { fps: 1, dur: 5200 },
  sleep: { fps: 1, dur: 9000 },
  sideEye: { fps: 1, dur: 4400 },
  shrug: { fps: 1, dur: 4600 },
  ignore: { fps: 1.4, dur: 5200 },
  hurt: { fps: 1, dur: 1500 },
  belly: { fps: 1 },
  wiggle: { fps: 11, dur: 4800, pingpong: true },
  spin: { fps: 15, dur: 2200, once: true },
  hop: { fps: 1, dur: 2000 },
};

const QUOTES = {
  morning: ['早上好呀～', '早安～新的一天开始啦', '早上好，记得吃早餐哦'],
  wave: ['嗨～我在这里！', '今天也要开心哦', '你好呀，摸摸我嘛', '想我了吗？', '明天我也爱你'],
  hug: ['欧尼我来了～', '来找你要抱抱！', '抱抱我嘛～', '我来啦我来啦！'],
  wiggle: ['扭一扭～', '看我的舞步！', '嘿嘿嘿', '来打我啊～'],
  bite: ['咬手指ing', '有点紧张…', '嗯…可以吗？'],
  sad: ['呜呜…有点难过', '抱抱我好不好'],
  sideEye: ['嗯？在偷偷看我吗', '我什么都没说哦', '哼，我盯着你呢'],
  shrug: ['你想怎样…我也没办法呀', '我也没办法呀', '摊手…'],
  ignore: ['哼，不理你了！', '别跟我说话…', '我生气了哦'],
  belly: ['看我的小肚子～', '吃饱饱啦', '摸肚子最舒服了'],
  sleep: ['Zzz…', '好困…先睡一会儿', '晚安…', '早点睡觉哦', '别把身体累坏了'],
  hop: ['耶！', '跳一跳～', '活力满满！'],
  laugh: ['哈哈哈！', '被你逗笑了～', '好开心呀！'],
  spin: ['转个圈圈～', '看我 360°！', '哎哟有点晕…'],
  land: ['放我下来啦～', '嘿嘿，这里风景不错', '谢谢你带我飞～'],
};

const CHATTER = ['早点睡觉哦', '别把身体累坏了', '明天我也爱你～', '来打我啊～', '记得喝水哦', '我会一直陪着你的'];
const HURT_LINES = ['戳我干什么！', '诶呀好痛！', '打我做甚！', '别戳啦，很痛的诶'];

const POKE_POOL = ['wave', 'hug', 'wiggle', 'hop', 'laugh', 'sideEye', 'bite', 'shrug', 'sad', 'belly'];
const POKE_AFTER = ['wave', 'hug', 'wiggle', 'hop', 'sideEye', 'bite', 'shrug', 'ignore', 'sad', 'sleep', 'spin'];
const IDLE_POOL = [
  'belly', 'belly', 'belly', 'wave', 'hug', 'wiggle', 'sideEye', 'laugh',
  'bite', 'shrug', 'sad', 'ignore', 'sleep', 'hop',
];
const HAPPY = new Set(['wave', 'hop', 'laugh', 'wiggle', 'hug']);

const pick = (list) => list[Math.floor(Math.random() * list.length)];

let action = 'idle';
let actionStart = performance.now();
let actionTimer = null;
let bubbleTimer = null;
let clickTimer = null;
let idleTimer = null;
let dragging = false;
let justDragged = false;
let dragInfo = null;
let overPet = false;
let lastFrameKey = '';
let saluteSaid = false;

/* ------------------------------- 帧渲染 -------------------------------- */

function renderFrame(frame) {
  const key = `${frame[0]}-${frame[1]}`;
  if (key === lastFrameKey) return;
  lastFrameKey = key;
  sprite.style.backgroundPosition = `${-frame[1] * SW}px ${-frame[0] * SH}px`;
}

function currentFrame(now) {
  const frames = FRAMES[action] || FRAMES.idle;
  const conf = CONFIG[action] || CONFIG.idle;
  const elapsed = (now - actionStart) / 1000;
  if (frames.length === 1) return frames[0];
  if (conf.pingpong) {
    const period = (frames.length - 1) * 2;
    let i = Math.floor(elapsed * conf.fps) % period;
    if (i >= frames.length) i = period - i;
    return frames[i];
  }
  if (conf.once) {
    return frames[Math.min(frames.length - 1, Math.floor(elapsed * conf.fps))];
  }
  return frames[Math.floor(elapsed * conf.fps) % frames.length];
}

function tick() {
  const now = performance.now();
  const frame = currentFrame(now);
  renderFrame(frame);
  if (action === 'wave' && !saluteSaid && frame[0] === 3 && frame[1] === 2 && now - actionStart > 750) {
    saluteSaid = true;
    say('忠诚！', 1500);
  }
}

/* ------------------------------- 状态与气泡 ----------------------------- */

const STATE_CLASSES = Object.keys(CONFIG).map((n) => `state-${n}`);

function restPose() {
  if (Math.random() < 0.6) setAction('belly');
  else setAction('idle');
}

function setAction(name) {
  if (!FRAMES[name]) name = 'idle';
  action = name;
  actionStart = performance.now();
  saluteSaid = false;
  stage.classList.remove(...STATE_CLASSES);
  void stage.offsetWidth;
  stage.classList.add(`state-${name}`);
  lastFrameKey = '';
  renderFrame(FRAMES[name][0]);
  clearTimeout(actionTimer);
  if (CONFIG[name] && CONFIG[name].dur) {
    actionTimer = setTimeout(() => {
      if (name === 'hurt') {
        play(pick(POKE_AFTER), { say: Math.random() < 0.5 });
        return;
      }
      restPose();
    }, CONFIG[name].dur);
  }
}

function play(name, opts = {}) {
  if (!FRAMES[name]) return;
  setAction(name);
  if (opts.say !== false) {
    const list = QUOTES[name];
    if (list) say(pick(list));
  }
  if (HAPPY.has(name)) spawnHearts(name === 'laugh' ? 6 : 3);
}

function say(text, ms = 2400) {
  bubble.textContent = text;
  bubble.classList.add('show');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => bubble.classList.remove('show'), ms);
}

function hideBubble() {
  clearTimeout(bubbleTimer);
  bubble.classList.remove('show');
}

function applyScale(scale) {
  stage.style.transform = `scale(${scale})`;
}

/* -------------------------------- 爱心特效 ------------------------------ */

const HEART_COLORS = ['#FF8FA3', '#FFADB9', '#FFC2CC', '#FF7A92'];

function spawnHearts(count) {
  for (let i = 0; i < count; i++) {
    setTimeout(() => {
      const el = document.createElement('div');
      el.className = 'heart';
      el.style.left = `${120 + Math.random() * 55}px`;
      el.style.bottom = `${238 + Math.random() * 30}px`;
      const color = pick(HEART_COLORS);
      el.innerHTML = `<svg width="22" height="20" viewBox="0 0 32 30"><path d="M16 28 C4 19 1 12 4 7 C7 2 14 3 16 8 C18 3 25 2 28 7 C31 12 28 19 16 28 Z" fill="${color}"/></svg>`;
      fx.appendChild(el);
      const dx = (Math.random() - 0.5) * 70;
      const rot = (Math.random() - 0.5) * 40;
      const anim = el.animate(
        [
          { transform: 'translate(0, 0) scale(0.5) rotate(0deg)', opacity: 0 },
          { transform: `translate(${dx * 0.4}px, -26px) scale(1.05) rotate(${rot * 0.4}deg)`, opacity: 1, offset: 0.25 },
          { transform: `translate(${dx}px, -95px) scale(0.95) rotate(${rot}deg)`, opacity: 0 },
        ],
        { duration: 1400, easing: 'cubic-bezier(.2,.7,.4,1)' }
      );
      anim.onfinish = () => el.remove();
    }, i * 90);
  }
}

/* -------------------------------- 点击互动 ------------------------------ */

hit.classList.add('interactive');

const laughAudio = new Audio('assets/laugh.mp3');
laughAudio.preload = 'auto';
laughAudio.volume = 0.85;

function poke() {
  if (Math.random() < 0.1) {
    play('laugh', { say: false });
    try {
      laughAudio.currentTime = 0;
      laughAudio.play().catch(() => {});
    } catch (_) {}
    return;
  }
  if (Math.random() < 0.2) {
    setAction('hurt');
    say(pick(HURT_LINES), 1400);
    return;
  }
  play(pick(POKE_POOL));
}

function loveClick() {
  play('laugh', { say: false });
  say(pick(['最喜欢你啦！', '再戳我就要融化啦～', '嘿嘿，好痒！']));
  spawnHearts(7);
}

hit.addEventListener('click', (e) => {
  if (justDragged) {
    justDragged = false;
    return;
  }
  if (e.detail >= 2) {
    clearTimeout(clickTimer);
    loveClick();
  } else {
    clearTimeout(clickTimer);
    clickTimer = setTimeout(poke, 260);
  }
});

hit.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  hideBubble();
  api.showMenu();
});

/* -------------------------------- 拖拽移动 ------------------------------ */

hit.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  api.ignoreMouse(false);
  dragInfo = { sx: e.screenX, sy: e.screenY, moved: false };
  try {
    hit.setPointerCapture(e.pointerId);
  } catch (_) {}
  hideBubble();
});

hit.addEventListener('pointermove', (e) => {
  if (!dragInfo) return;
  if (!dragInfo.moved) {
    const dist = Math.hypot(e.screenX - dragInfo.sx, e.screenY - dragInfo.sy);
    if (dist < 4) return;
    dragInfo.moved = true;
    dragging = true;
    setAction('idle');
    stage.classList.add('dragging');
    api.dragStart(dragInfo.sx, dragInfo.sy);
  }
  api.dragMove(e.screenX, e.screenY);
});

function endDrag(e) {
  if (!dragInfo) return;
  const wasDrag = dragInfo.moved;
  dragInfo = null;
  try {
    hit.releasePointerCapture(e.pointerId);
  } catch (_) {}
  if (!wasDrag) return;
  dragging = false;
  api.dragEnd();
  stage.classList.remove('dragging');
  justDragged = true;
  setTimeout(() => {
    justDragged = false;
  }, 360);
  play('hop', { say: false });
  if (Math.random() < 0.75) say(pick(QUOTES.land));
}

hit.addEventListener('pointerup', endDrag);
hit.addEventListener('pointercancel', endDrag);

/* ------------------------- 鼠标穿透（透明区域） -------------------------- */

window.addEventListener('mousemove', (e) => {
  if (isDebug) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const isOver = Boolean(el && el.closest && el.closest('.interactive'));
  if (!dragging && isOver !== overPet) {
    overPet = isOver;
    api.ignoreMouse(!isOver);
  }
});

window.addEventListener('mouseleave', () => {
  if (isDebug || dragging) return;
  overPet = false;
  api.ignoreMouse(true);
});

/* -------------------------------- 随机行为 ------------------------------ */

function scheduleIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (!isDebug && action === 'idle' && !dragging) {
      if (Math.random() < 0.22) {
        say(pick(CHATTER));
      } else {
        play(pick(IDLE_POOL), { say: Math.random() < 0.55 });
      }
    }
    scheduleIdle();
  }, 9000 + Math.random() * 9000);
}

function sayTime() {
  const d = new Date();
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  setAction('wave');
  say(`现在是 ${time} 啦`);
}

async function sayWeather() {
  setAction('wave');
  const text = await api.getWeather();
  say(text || '天气查不到呀，晚点再问我～', 5200);
}

/* -------------------------------- 主进程指令 ---------------------------- */

api.onAction((name) => {
  if (name === 'time') {
    sayTime();
    return;
  }
  if (name === 'weather') {
    sayWeather();
    return;
  }
  if (FRAMES[name]) play(name);
});

api.onTodoRemind((text) => {
  if (!text) return;
  play(pick(['wave', 'bite', 'shrug', 'hop', 'sideEye']), { say: false });
  say(text, 5000);
});

api.onNotice((text) => {
  if (!text) return;
  say(text, 4200);
});

let clipboardText = '';
let translateTimer = null;

api.onClipboardText((text) => {
  if (!text) return;
  clipboardText = text;
  translateBtn.classList.add('show');
  clearTimeout(translateTimer);
  translateTimer = setTimeout(() => translateBtn.classList.remove('show'), 9000);
});

translateBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!clipboardText) return;
  api.translate(clipboardText);
  translateBtn.classList.remove('show');
});

api.onStudyRemind((text) => {
  if (!text) return;
  play(pick(['wave', 'bite', 'shrug', 'sideEye']), { say: false });
  say(text, 6000);
});

api.onScale((scale) => applyScale(scale));
api.getScale().then(applyScale).catch(() => {});

/* -------------------------------- 调试钩子 ------------------------------ */

if (isDebug) {
  window.__petDebug = {
    setState(name) {
      stage.classList.remove(...STATE_CLASSES);
      stage.classList.remove('dragging');
      if (name === 'dragging') {
        setAction('idle');
        stage.classList.add('dragging');
        return;
      }
      action = '__snapshot__';
      setAction(name);
      actionStart = performance.now();
    },
    say(text) {
      say(text, 600000);
    },
    hideBubble,
    freeze(ms) {
      document.getAnimations().forEach((a) => {
        try {
          a.pause();
          a.currentTime = ms;
        } catch (_) {}
      });
    },
    clear() {
      document.getAnimations().forEach((a) => {
        try {
          a.play();
        } catch (_) {}
      });
    },
    scale(s) {
      applyScale(s);
    },
    showTranslate(text) {
      clipboardText = text;
      translateBtn.classList.add('show');
    },
  };
}

/* -------------------------------- 初始化 -------------------------------- */

stage.classList.add('state-idle');
tick();
setInterval(tick, 33);
scheduleIdle();

if (!isDebug) {
  setTimeout(() => {
    play('wave', { say: false });
    say('嗨，我来啦～');
  }, 800);
}
