const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("og", { onView: (f) => ipcRenderer.on("view", (_, v) => f(v)), onMouse: (f) => ipcRenderer.on("mouse", (_, p) => f(p)) });
