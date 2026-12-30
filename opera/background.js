"use strict";

// The menu entries. The panel does the work: what was chosen waits in the session storage, which is kept
// in memory only, until the panel takes it. An add-on cannot open the sidebar of Opera itself, so without
// an open sidebar the same panel opens under the toolbar button.

const WEB = ["http://*/*", "https://*/*"];
const MENUS = [
  { id: "selection", title: "Ask Automatio about this text", contexts: ["selection"], documentUrlPatterns: WEB },
  { id: "page", title: "Ask Automatio about this page", contexts: ["page"], documentUrlPatterns: WEB },
  { id: "link", title: "Read this link in Automatio", contexts: ["link"], targetUrlPatterns: WEB },
];

chrome.runtime.onInstalled.addListener(() => {
  for (const menu of MENUS) chrome.contextMenus.create(menu);
});

chrome.contextMenus.onClicked.addListener(async (info) => {
  const chosen =
    info.menuItemId === "link" ? { kind: "read", text: info.linkUrl }
    : info.menuItemId === "page" ? { kind: "ask", page: info.pageUrl }
    : { kind: "ask", page: info.pageUrl, selection: info.selectionText };
  const panels = await chrome.runtime.getContexts({ documentUrls: [chrome.runtime.getURL("panel.html"), chrome.runtime.getURL("panel.html#panel")] });
  await chrome.storage.session.set({ chosen: { ...chosen, at: Date.now() } });
  if (!panels.length) await chrome.action.openPopup();
});
