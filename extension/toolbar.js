// Chrome supplies the selected text directly, even if the page has replaced
// its selection by the time the student chooses the context menu item.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "margin-quote",
    title: "Ask Margin about this",
    contexts: ["selection"],
    documentUrlPatterns: ["https://chatgpt.com/*"]
  });
});

async function deliver(tab, message) {
  if (tab?.id == null) return;
  const tabId = tab.id;
  try {
    await chrome.tabs.sendMessage(tabId, message, { frameId: 0 });
    await chrome.action.setBadgeText({ tabId, text: "" });
    await chrome.action.setTitle({ tabId, title: "" });
  } catch {
    await chrome.action.setBadgeText({ tabId, text: "!" });
    await chrome.action.setTitle({ tabId, title: "Open chatgpt.com and refresh the page to use Margin" });
  }
}

chrome.action.onClicked.addListener(tab => deliver(tab, { type: "toggle" }));
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== "margin-quote" || info.editable || !info.selectionText || !info.pageUrl) return;
  const page = new URL(info.pageUrl);
  if (page.origin === "https://chatgpt.com") {
    deliver(tab, { type: "quote", text: info.selectionText, path: page.pathname });
  }
});
