import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],

  manifest: {
    name: 'Sherlock - AI Fact Checker',
    description: 'Automated fact-checking powered by AI. Select any claim to verify its accuracy.',
    version: '1.0.0',

    permissions: [
      'sidePanel',
      'activeTab',
      'scripting',
      'contextMenus',
      'storage',
    ],

    // Chrome side panel configuration
    side_panel: {
      default_path: 'sidepanel.html',
    },

    // Action button configuration
    action: {
      default_title: 'Open Sherlock Fact Checker',
      default_icon: {
        16: '/icon-16.svg',
        32: '/icon-32.svg',
        48: '/icon-48.svg',
        128: '/icon-128.svg',
      },
    },

    icons: {
      16: '/icon-16.svg',
      32: '/icon-32.svg',
      48: '/icon-48.svg',
      128: '/icon-128.svg',
    },
  },

  // Target Chrome with Manifest V3
  browser: 'chrome',
  manifestVersion: 3,
});
