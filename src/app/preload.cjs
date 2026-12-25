const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("og", { onView: (f) => ipcRenderer.on("view", (_, v) => f(v)) });
