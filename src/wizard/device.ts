/**
 * This device's Wizard id: the capability for undoing your own wishes and
 * wishing into your own remixes. Its own file so Ask Vibey can send designs
 * without pulling three.js in with the controller.
 */
const DEVICE_KEY = "wizard.device";

export function deviceId(): string {
  let id = "";
  try {
    id = localStorage.getItem(DEVICE_KEY) ?? "";
    if (!id) {
      id = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, "");
      localStorage.setItem(DEVICE_KEY, id);
    }
  } catch {
    id = "ephemeral" + Math.random().toString(36).slice(2);
  }
  return id;
}
