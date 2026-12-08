const RENDERHUB_FILTER = { urls: ['https://*.renderhub.com/*'] };
chrome.webRequest.onBeforeRedirect.addListener((details) => {
  if (!details.url.includes('/dl/') || !details.redirectUrl || details.statusCode < 300 || details.statusCode >= 400) return;
  chrome.storage.session.set({ pendingRenderHubDownload: { sourceUrl: details.url, redirectUrl: details.redirectUrl, capturedAt: Date.now() } });
}, RENDERHUB_FILTER);

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'FLYWORLD_SET_BRIDGE_TOKEN' && typeof message.token === 'string') {
    chrome.storage.session.set({ flyWorldBridgeToken: message.token, flyWorldApiUrl: message.apiUrl || 'https://fly-world-api.onrender.com' }).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message?.type === 'FLYWORLD_GET_STATUS') {
    chrome.storage.session.get(['pendingRenderHubDownload', 'flyWorldBridgeToken', 'flyWorldApiUrl']).then(data => {
      sendResponse({ pending: data.pendingRenderHubDownload || null, connected: Boolean(data.flyWorldBridgeToken), token: data.flyWorldBridgeToken || null, apiUrl: data.flyWorldApiUrl || null });
    });
    return true;
  }
  if (message?.type === 'FLYWORLD_CLEAR_PENDING') {
    chrome.storage.session.remove('pendingRenderHubDownload').then(() => sendResponse({ ok: true }));
    return true;
  }
});
