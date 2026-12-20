"use strict";
// Keeps the JobPilot password and the AI API keys encrypted on disk, using the operating system's own
// key store through Electron's safeStorage (Windows DPAPI, macOS Keychain, Linux libsecret).
// Secrets never go back to the page: the renderer only ever sees masked values.
const PREFIX = "enc:v1:";

function createSecrets({ store, safeStorage }) {
  const available = () => {
    try { return !!safeStorage.isEncryptionAvailable(); } catch { return false; }
  };

  const seal = (plain) => (available() ? PREFIX + safeStorage.encryptString(String(plain)).toString("base64") : String(plain));

  // Values saved by older versions are plain text: they stay readable and are upgraded by migrate().
  const open = (v) => {
    if (typeof v !== "string") return "";
    if (!v.startsWith(PREFIX)) return v;
    if (!available()) return "";
    try { return safeStorage.decryptString(Buffer.from(v.slice(PREFIX.length), "base64")); } catch { return ""; }
  };

  const mask = (k) => {
    const s = String(k);
    return `${s.slice(0, 7)}…${s.slice(-4)}`;
  };

  const getString = (key) => open(store.get(key, ""));
  const setString = (key, value) => { store.set(key, seal(value)); };
  const getList = (key) => {
    const raw = store.get(key, []);
    return (Array.isArray(raw) ? raw : []).map(open).filter(Boolean);
  };
  const setList = (key, list) => { store.set(key, list.map(seal)); };

  // A masked line sent back from the settings form means "keep that key": swap it for the stored one.
  const resolveMasked = (list, current) => list.map((item) => current.find((k) => mask(k) === item) || item);

  // The settings object the page may see: no password, no readable keys.
  const publicSettings = () => {
    const s = { ...store.store };
    s.hasJpPassword = !!getString("jpPassword");
    s.jpPassword = "";
    const keys = getList("aiKeys");
    const legacy = getString("aiKey");
    s.aiKeys = (keys.length ? keys : legacy ? [legacy] : []).map(mask);
    delete s.aiKey;
    s.secureStorage = available();
    return s;
  };

  // Encrypt anything an older version left in plain text. Safe to run on every start.
  const migrate = () => {
    if (!available()) return { encrypted: false, changed: 0 };
    let changed = 0;
    for (const key of ["jpPassword", "aiKey"]) {
      const v = store.get(key, "");
      if (typeof v === "string" && v && !v.startsWith(PREFIX)) { store.set(key, seal(v)); changed++; }
    }
    const list = store.get("aiKeys", []);
    if (Array.isArray(list) && list.some((v) => typeof v === "string" && v && !v.startsWith(PREFIX))) {
      store.set("aiKeys", list.map((v) => (typeof v === "string" && v && !v.startsWith(PREFIX) ? seal(v) : v)));
      changed++;
    }
    return { encrypted: true, changed };
  };

  return { available, getString, setString, getList, setList, resolveMasked, publicSettings, migrate, mask };
}

module.exports = { createSecrets, PREFIX };
