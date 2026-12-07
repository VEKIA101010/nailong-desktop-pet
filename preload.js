const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('petAPI', {
  ignoreMouse: (ignore) => ipcRenderer.send('pet:ignore-mouse', ignore),
  dragStart: (mx, my) => ipcRenderer.send('pet:drag-start', { mx, my }),
  dragMove: (mx, my) => ipcRenderer.send('pet:drag-move', { mx, my }),
  dragEnd: () => ipcRenderer.send('pet:drag-end'),
  showMenu: () => ipcRenderer.send('pet:menu'),
  quit: () => ipcRenderer.send('pet:quit'),
  getScale: () => ipcRenderer.invoke('pet:get-scale'),
  onAction: (cb) => ipcRenderer.on('pet:action', (_e, action) => cb(action)),
  onScale: (cb) => ipcRenderer.on('pet:scale', (_e, scale) => cb(scale)),
  getTodos: () => ipcRenderer.invoke('todo:get'),
  getWeather: () => ipcRenderer.invoke('weather:get'),
  addTodo: (task) => ipcRenderer.invoke('todo:add', task),
  deleteTodo: (id) => ipcRenderer.invoke('todo:delete', id),
  closeTodo: () => ipcRenderer.send('todo:close'),
  onTodoUpdate: (cb) => ipcRenderer.on('todo:update', (_e, tasks) => cb(tasks)),
  onTodoRemind: (cb) => ipcRenderer.on('pet:todo-remind', (_e, text) => cb(text)),
  onStudyRemind: (cb) => ipcRenderer.on('pet:study-remind', (_e, text) => cb(text)),
  onClipboardText: (cb) => ipcRenderer.on('pet:clipboard', (_e, text) => cb(text)),
  translate: (text) => ipcRenderer.send('pet:translate', text),
  onNotice: (cb) => ipcRenderer.on('pet:notice', (_e, text) => cb(text)),
});
