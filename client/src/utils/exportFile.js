/**
 * Triggers the native "Open with / Share" sheet on Android & iOS when supported,
 * and falls back to a standard browser download on desktop.
 */
export async function shareOrDownloadFile(blob, filename, title = filename) {
  const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });

  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          title,
          files: [file],
        });
        return 'shared';
      }
    } catch (err) {
      // User cancelled share sheet -> not an error
      if (err && err.name === 'AbortError') return 'cancelled';
    }
  }

  // Fallback for desktop browsers or WebViews without file-share support
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
  return 'downloaded';
}

export function isMobileWebView() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.Capacitor?.isNativePlatform?.() || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
}
