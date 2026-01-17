export default defineBackground(() => {
  console.log('Sherlock background script loaded');

  // Function to create context menu
  const createContextMenu = () => {
    // Remove existing menu first to avoid duplicates
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'sherlock-fact-check',
        title: 'Fact-check with Sherlock',
        contexts: ['selection'],
      });
      console.log('Context menu created');
    });
  };

  // Create context menu on install
  chrome.runtime.onInstalled.addListener(() => {
    createContextMenu();
  });

  // Also create on startup (in case it wasn't created)
  createContextMenu();

  // Handle context menu clicks
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    console.log('Context menu clicked:', info.menuItemId);

    if (info.menuItemId === 'sherlock-fact-check' && info.selectionText) {
      const claim = info.selectionText.trim();
      console.log('Selected text:', claim.substring(0, 50) + '...');

      if (!claim) return;

      // IMPORTANT: Open side panel FIRST, synchronously, before any async operations
      // This is required because sidePanel.open() must be called in direct response to user gesture
      if (tab?.windowId) {
        console.log('Opening side panel for window:', tab.windowId);
        chrome.sidePanel.open({ windowId: tab.windowId });
      }

      // Store the pending claim in storage (async, but after opening panel)
      chrome.storage.local.set({
        pendingClaim: {
          claim,
          sourceUrl: tab?.url,
          timestamp: Date.now(),
        },
      }).then(() => {
        console.log('Pending claim stored');

        // Try to send message in case panel is already open and listening
        chrome.runtime.sendMessage({
          type: 'VERIFY_CLAIM',
          payload: {
            claim,
            sourceUrl: tab?.url,
          },
        }).catch(() => {
          // Panel might not be ready yet, that's ok - it will read from storage
          console.log('Side panel not ready for message, will read from storage');
        });
      });
    }
  });

  // Handle action button click - open side panel
  chrome.action.onClicked.addListener(async (tab) => {
    if (tab.windowId) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    }
  });

  // Set side panel behavior - open on action click
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) => console.error('Error setting panel behavior:', error));
});
