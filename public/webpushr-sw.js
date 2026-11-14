// Loaded by the PWA worker and available at Webpushr's fallback URL.
(() => {
  const addEventListener = self.addEventListener;

  try {
    // Webpushr's install handler calls skipWaiting(). The PWA owns activation
    // and deliberately applies updates on next launch, not during a session.
    self.addEventListener = function (type, listener, options) {
      if (type !== 'install') {
        return addEventListener.call(this, type, listener, options);
      }
    };

    importScripts('https://cdn.webpushr.com/sw-server.min.js');
  } finally {
    self.addEventListener = addEventListener;
  }
})();
