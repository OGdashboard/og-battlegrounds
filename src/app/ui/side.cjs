const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("og", { onSide: (f) => ipcRenderer.on("side", (_, v) => f(v)), hot: (r) => ipcRenderer.send("hot", r), tips: () => ipcRenderer.send("tips") });
