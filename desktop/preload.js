const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("jp", {
  // Settings
  getSettings: ()            => ipcRenderer.invoke("settings:get"),
  saveSettings: (data)       => ipcRenderer.invoke("settings:set", data),
  // Shell
  openUrl: (url)             => ipcRenderer.invoke("shell:open", url),
  // Scraper
  openLogin:  (site)         => ipcRenderer.invoke("scraper:open-login", site),
  search:     (opts)         => ipcRenderer.invoke("scraper:search", opts),
  fetchJob:   (url)          => ipcRenderer.invoke("scraper:fetch-job", { url }),
  autoApply:  (url, fields)  => ipcRenderer.invoke("scraper:auto-apply", { url, fields }),
});
