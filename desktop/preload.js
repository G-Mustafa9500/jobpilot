const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("jp", {
  // Settings
  getSettings: ()            => ipcRenderer.invoke("settings:get"),
  saveSettings: (data)       => ipcRenderer.invoke("settings:set", data),
  // Shell
  openUrl: (url)             => ipcRenderer.invoke("shell:open", url),
  // JobPilot web app (runs in the main process)
  connect:    ()             => ipcRenderer.invoke("jp:connect"),
  api:        (req)          => ipcRenderer.invoke("jp:api", req),
  register:   ()             => ipcRenderer.invoke("jp:register"),
  applyProfileGet: ()   => ipcRenderer.invoke("apply:profile:get"),
  applyProfileSet: (a)  => ipcRenderer.invoke("apply:profile:set", a),
  applyCap:        ()   => ipcRenderer.invoke("apply:cap"),
  awake:           (on) => ipcRenderer.invoke("run:awake", !!on),
  applyLogAdd:     (e)  => ipcRenderer.invoke("applylog:add", e),
  applyLogList:    ()   => ipcRenderer.invoke("applylog:list"),
  seenGet:         ()   => ipcRenderer.invoke("seen:get"),
  seenAdd:         (k)  => ipcRenderer.invoke("seen:add", k),
  seenClear:       ()   => ipcRenderer.invoke("seen:clear"),
  applyRun:        (r)  => ipcRenderer.invoke("apply:run", r),
  sessionsList:   ()    => ipcRenderer.invoke("sessions:list"),
  sessionsUpsert: (s)   => ipcRenderer.invoke("sessions:upsert", s),
  sessionsDelete: (id)  => ipcRenderer.invoke("sessions:delete", id),
  // Plan + daily quota
  planGet:      ()           => ipcRenderer.invoke("plan:get"),
  quotaGet:     ()           => ipcRenderer.invoke("quota:get"),
  quotaConsume: ()           => ipcRenderer.invoke("quota:consume"),
  // Scraper
  sitesGet:   ()             => ipcRenderer.invoke("sites:get"),
  openLogin:  (site)         => ipcRenderer.invoke("scraper:open-login", site),
  search:     (opts)         => ipcRenderer.invoke("scraper:search", opts),
  fetchJob:   (url)          => ipcRenderer.invoke("scraper:fetch-job", { url }),
  autoApply:  (url, fields)  => ipcRenderer.invoke("scraper:auto-apply", { url, fields }),
  onLoginClosed: (cb)        => ipcRenderer.on("scraper:login-closed", (_, d) => cb(d)),
  // Leads (people who need a developer); kept on this computer only
  leadsSearchOne: (source, keyword) => ipcRenderer.invoke("leads:search-one", { source, keyword }),
  leadsList:      ()                => ipcRenderer.invoke("leads:list"),
  leadsUpdate:    (id, patch)       => ipcRenderer.invoke("leads:update", { id, patch }),
  leadsRemove:    (id)              => ipcRenderer.invoke("leads:remove", id),
});
