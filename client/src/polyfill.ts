// Load the WebMCP polyfill only in secure contexts without native support.
// Imported first so document.modelContext exists before any tool registers.
// Dynamic import (not static) per the polyfill README: native-support browsers
// skip the download entirely.
if (window.isSecureContext && !('modelContext' in document)) {
  await import('@w3c/webmcp-polyfill/auto');
}

export {};
