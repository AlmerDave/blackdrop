// Fake window.__TAURI__ for the control panel in the browser preview (dev only, never shipped): it asks the widget's (stub.js).
'use strict';
(() => {
  const widget = () => window.parent.document.getElementById('widget').contentWindow.__TAURI__;
  const mine = [];
  window.__TAURI__ = {
    core: { invoke: (cmd, args) => widget().core.invoke(cmd, args) },
    event: { listen: (name, cb) => { const w = widget(); mine.push(w.event.listen(name, (e) => { if (!window.closed && window.document.defaultView) cb(e); })); return mine.at(-1); } },
    app: { getVersion: async () => '0.1.0' },
    window: { getCurrentWindow: () => ({ close: async () => window.parent.__shell.controls(false) }) },
  };
})();
