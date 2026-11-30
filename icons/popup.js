// WhatsApp Translator — popup logic
// Settings shown here are for the CURRENT chat only — each conversation
// keeps its own languages and toggles.
const DEFAULTS = { myLang: "en", partnerLang: "ar", autoTranslate: true, autoSendTranslate: false, enabled: true, perChat: {}, perChatSettings: {} };

const $ = (id) => document.getElementById(id);
const statusEl = $("status");

function setStatus(text) { statusEl.textContent = text; setTimeout(() => { if (statusEl.textContent === text) statusEl.textContent = ""; }, 3000); }

function fillSelect(select, value) {
  for (const [code, name] of (window.WA_TRANSLATOR_LANGS || [])) {
    const opt = document.createElement("option");
    opt.value = code; opt.textContent = name;
    if (code === value) opt.selected = true;
    select.appendChild(opt);
  }
}

async function getWhatsAppTab() {
  const tabs = await chrome.tabs.query({ url: "https://web.whatsapp.com/*", active: true, currentWindow: true });
  if (tabs.length) return tabs[0];
  const any = await chrome.tabs.query({ url: "https://web.whatsapp.com/*" });
  return any[0] || null;
}

async function saveChatSetting(key, value) {
  const tab = await getWhatsAppTab();
  if (tab) {
    try { await chrome.tabs.sendMessage(tab.id, { type: "WA_TR_SET_CHAT_SETTING", key, value }); return true; } catch (_) { /* fall through to global */ }
  }
  await chrome.storage.sync.set({ [key]: value });
  return false;
}

async function refresh() {
  const stored = await chrome.storage.sync.get(DEFAULTS);
  const tab = await getWhatsAppTab();
  let effective = stored;
  let chatName = "";
  if (tab) {
    try {
      const res = await chrome.tabs.sendMessage(tab.id, { type: "WA_TR_GET_CHAT" });
      chatName = res.chat || "";
      if (res.settings) effective = res.settings;
    } catch (e) { /* use global defaults */ }
  }
  fillSelect($("myLang"), effective.myLang);
  fillSelect($("partnerLang"), effective.partnerLang);
  $("autoTranslate").checked = !!effective.autoTranslate;
  $("chatName").textContent = chatName || (tab ? "No chat open" : "— open WhatsApp Web —");
  $("chatEnabled").checked = effective.enabled !== false;
}

$("myLang").addEventListener("change", async (e) => {
  await saveChatSetting("myLang", e.target.value);
  setStatus("Saved for this chat — incoming will translate to " + e.target.selectedOptions[0].text);
});
$("partnerLang").addEventListener("change", async (e) => {
  await saveChatSetting("partnerLang", e.target.value);
  setStatus("Saved for this chat — outgoing will translate to " + e.target.selectedOptions[0].text);
});
$("swapLang").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  btn.classList.add("swapping");
  setTimeout(() => btn.classList.remove("swapping"), 300);
  const oldMy = $("myLang").value;
  const oldPartner = $("partnerLang").value;
  await saveChatSetting("myLang", oldPartner);
  await saveChatSetting("partnerLang", oldMy);
  $("myLang").value = oldPartner;
  $("partnerLang").value = oldMy;
  setStatus("Languages swapped for this chat");
});
$("autoTranslate").addEventListener("change", async (e) => {
  await saveChatSetting("autoTranslate", e.target.checked);
  setStatus(e.target.checked ? "Automatic translation on for this chat" : "Automatic translation off for this chat");
});
$("chatEnabled").addEventListener("change", async (e) => {
  const tab = await getWhatsAppTab();
  if (!tab) { await chrome.storage.sync.set({ enabled: e.target.checked }); setStatus("Saved"); return; }
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "WA_TR_SET_CHAT_ENABLED", enabled: e.target.checked });
    setStatus(e.target.checked ? "Translation enabled for this chat" : "Translation disabled for this chat");
  } catch (err) {
    await chrome.storage.sync.set({ enabled: e.target.checked });
    setStatus("Saved — reload WhatsApp Web to apply");
  }
});
$("translateAll").addEventListener("click", async () => {
  const tab = await getWhatsAppTab();
  if (!tab) { setStatus("Open WhatsApp Web first"); return; }
  $("translateAll").disabled = true;
  $("translateAll").textContent = "Translating…";
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "WA_TR_TRANSLATE_ALL" });
    setStatus("Done");
  } catch (e) { setStatus("Reload WhatsApp Web and try again"); }
  $("translateAll").disabled = false;
  $("translateAll").textContent = "Translate all visible messages";
});
$("openOptions").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

refresh();
