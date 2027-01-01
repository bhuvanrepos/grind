/**
 * Helpers for opening external URLs & PDFs safely on Desktop + Mobile (Chrome, Edge, Safari)
 * without trapping the user inside an Android Google/in-app viewer or losing app state.
 */

export function isAndroidInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (!/Android/i.test(ua)) return false;
  return /GSA\/|FBAN|FBAV|Instagram|Line\/|MicroMessenger|; wv\)/i.test(ua);
}

export function buildAndroidBrowserIntentUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const scheme = parsed.protocol.replace(':', '');
    const hostAndPath = `${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}`;
    return `intent://${hostAndPath}#Intent;scheme=${scheme};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
  } catch {
    return null;
  }
}

export function openExternalInBrowser(rawUrl: string): void {
  const trimmed = rawUrl.trim();
  if (!trimmed) return;
  const normalized =
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:')
      ? trimmed
      : `https://${trimmed}`;

  if (isAndroidInAppBrowser() && /^https?:\/\//i.test(normalized)) {
    const intentUrl = buildAndroidBrowserIntentUrl(normalized);
    if (intentUrl) {
      window.location.href = intentUrl;
      return;
    }
  }

  const win = window.open(normalized, '_blank', 'noopener,noreferrer');
  if (!win) {
    const a = document.createElement('a');
    a.href = normalized;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

function dataUrlToBlobUrl(dataUrl: string, fallbackMime: string): string {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return dataUrl;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/data:([^;]+)/i);
    const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
    const isBase64 = /;base64/i.test(header);
    const binary = isBase64 ? atob(body) : decodeURIComponent(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return URL.createObjectURL(blob);
  } catch {
    return dataUrl;
  }
}

export function openPdfInNewTab(rawUrl: string): void {
  if (!rawUrl) return;
  const targetUrl = rawUrl.startsWith('data:')
    ? dataUrlToBlobUrl(rawUrl, 'application/pdf')
    : rawUrl;

  if (isAndroidInAppBrowser() && /^https?:\/\//i.test(targetUrl)) {
    const intentUrl = buildAndroidBrowserIntentUrl(targetUrl);
    if (intentUrl) {
      window.location.href = intentUrl;
      return;
    }
  }

  const win = window.open(targetUrl, '_blank', 'noopener,noreferrer');
  if (!win) {
    const a = document.createElement('a');
    a.href = targetUrl;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}
