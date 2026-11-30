const DEFAULTS = { myLang: "en", partnerLang: "ar", autoTranslate: true, autoSendTranslate: false, enabled: true, perChat: {}, perChatSettings: {} };
const $ = (id) => document.getElementById(id);

function fill(select, value) {
  for (const [code, name] of (window.WA_TRANSLATOR_LANGS || [])) {
    const o = document.createElement("option");
    o.value = code; o.textContent = name;
    if (code === value) o.selected = true;
    select.appendChild(o);
  }
}
async function load() {
  const s = await chrome.storage.sync.get(DEFAULTS);
  fill($("myLang"), s.myLang);
  fill($("partnerLang"), s.partnerLang);
  $("autoTranslate").checked = !!s.autoTranslate;
  $("enabled").checked = !!s.enabled;
}
function saved() { $("status").textContent = "Saved ✓"; setTimeout(() => $("status").textContent = "", 2000); }
$("myLang").addEventListener("change", async e => { await chrome.storage.sync.set({ myLang: e.target.value }); saved(); });
$("partnerLang").addEventListener("change", async e => { await chrome.storage.sync.set({ partnerLang: e.target.value }); saved(); });
$("autoTranslate").addEventListener("change", async e => { await chrome.storage.sync.set({ autoTranslate: e.target.checked }); saved(); });
$("enabled").addEventListener("change", async e => { await chrome.storage.sync.set({ enabled: e.target.checked }); saved(); });
load();
