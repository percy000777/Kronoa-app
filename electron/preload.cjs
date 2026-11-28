const {contextBridge} = require('electron');

contextBridge.exposeInMainWorld('kronoDesktop', {
  platform: process.platform,
  isDesktopApp: true,
});
