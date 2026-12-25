const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("og", { onState: (f) => ipcRenderer.on("state", (_, s) => f(s)), do: (what, value) => ipcRenderer.send("do", what, value) });
