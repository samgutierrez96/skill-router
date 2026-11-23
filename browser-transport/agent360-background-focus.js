/* Router-owned candidate. Never activates a tab/window or retries an input.
 * CommonJS in tests; a classic extension script in the staged build.
 */
(function(root) {
  'use strict';
  const leased = new Set();
  const tainted = new Set();
  const failure = () => Error('Background focus setup unverified; no click sent');
  async function acquire(tabId, {chrome, send}) {
    if (!Number.isInteger(tabId) || leased.has(tabId) || tainted.has(tabId)) throw failure();
    leased.add(tabId);
    let attempted = false;
    let closed = false;
    let emulated = false;
    let restoration;
    const read = async () => {
      const response = await send(tabId, 'Runtime.evaluate', {
        expression:'({focused:document.hasFocus(),visible:document.visibilityState === "visible"})',
        returnByValue:true,
      });
      const value = response?.result?.value;
      if (typeof value?.focused !== 'boolean' || typeof value?.visible !== 'boolean') throw failure();
      return value;
    };
    const restore = async () => {
      if (closed) return restoration;
      closed = true;
      let restored = true;
      try {
        if (attempted) await send(tabId,'Emulation.setFocusEmulationEnabled',{enabled:false});
      } catch { restored = false; tainted.add(tabId); }
      finally { leased.delete(tabId); }
      restoration = {emulated,restored};
      return restoration;
    };
    try {
      const tab = await chrome.tabs.get(tabId);
      const window = await chrome.windows.get(tab.windowId);
      if (tab.id !== tabId || tab.active !== true || typeof window.focused !== 'boolean'
          || window.state === 'minimized') throw failure();
      const before = await read();
      if (!before.visible) throw failure();
      if (!window.focused && !before.focused) {
        // Set page-level emulation before the original target/event guard runs.
        // No Page.bringToFront, Target.activateTarget, windows.update or DOM click.
        attempted = true;
        await send(tabId,'Emulation.setFocusEmulationEnabled',{enabled:true});
        const ready = await read();
        const current = await chrome.tabs.get(tabId);
        const unchangedWindow = await chrome.windows.get(tab.windowId);
        if (!ready.focused || !ready.visible || current.windowId !== tab.windowId
            || current.active !== true || unchangedWindow.focused !== false) throw failure();
        emulated = true;
      }
      return {restore};
    } catch {
      await restore();
      throw failure();
    }
  }
  const api = {acquire};
  if (typeof module !== 'undefined') module.exports = api;
  else root.RouterBackgroundFocus = api;
})(globalThis);
