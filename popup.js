// WhatsApp Translator — popup logic
// The popup is only a signpost: all settings live inside WhatsApp Web
// (the in-page Translation Settings panel) and the options page.

async function getWhatsAppTab() {
  const tabs = await chrome.tabs.query({ url: "https://web.whatsapp.com/*", active: true, currentWindow: true });
  if (tabs.length) return tabs[0];
  const any = await chrome.tabs.query({ url: "https://web.whatsapp.com/*" });
  return any[0] || null;
}

document.getElementById("openWhatsApp").addEventListener("click", async () => {
  const tab = await getWhatsAppTab();
  if (tab) {
    try { await chrome.tabs.update(tab.id, { active: true }); }
    catch (_) { await chrome.tabs.create({ url: "https://web.whatsapp.com/" }); }
  } else {
    await chrome.tabs.create({ url: "https://web.whatsapp.com/" });
  }
  window.close();
});
