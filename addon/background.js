"use strict";

// The menu entries and the toolbar button. The sidebar does the work: what was chosen waits in the
// session storage, which Firefox keeps in memory only, until the panel takes it.

const WEB = ["http://*/*", "https://*/*"];
const MENUS = [
  { id: "selection", title: "Ask Automatio about this text", contexts: ["selection"], documentUrlPatterns: WEB },
  { id: "page", title: "Ask Automatio about this page", contexts: ["page"], documentUrlPatterns: WEB },
  { id: "link", title: "Read this link in Automatio", contexts: ["link"], targetUrlPatterns: WEB },
];

browser.runtime.onInstalled.addListener(() => {
  for (const menu of MENUS) browser.menus.create(menu);
});

browser.menus.onClicked.addListener((info) => {
  // Opening the sidebar must come first: Firefox allows it only while it handles the click
  browser.sidebarAction.open();
  const chosen =
    info.menuItemId === "link" ? { kind: "read", text: info.linkUrl }
    : info.menuItemId === "page" ? { kind: "ask", page: info.pageUrl }
    : { kind: "ask", page: info.pageUrl, selection: info.selectionText };
  browser.storage.session.set({ chosen: { ...chosen, at: Date.now() } });
});

browser.action.onClicked.addListener(() => browser.sidebarAction.toggle());
