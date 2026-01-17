export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',

  main() {
    // Listen for messages from the side panel requesting selected text
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message.type === 'GET_SELECTED_TEXT') {
        const selectedText = window.getSelection()?.toString().trim() || '';

        sendResponse({
          type: 'SELECTED_TEXT_RESULT',
          payload: {
            text: selectedText,
            url: window.location.href,
          },
        });
      }
      return true; // Keep message channel open for async response
    });

    console.log('Sherlock content script loaded');
  },
});
