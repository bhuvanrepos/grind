import { useEffect, useState } from 'react';
import { resolveMediaUrl } from '../services/storageService';

export function useResolvedMediaUrl(rawUrl?: string): string | undefined {
  const isDirect =
    !rawUrl || (!rawUrl.startsWith('fschunk://') && !rawUrl.startsWith('idb://'));

  const [state, setState] = useState<{ rawUrl?: string; resolved?: string }>(() => ({
    rawUrl,
    resolved: isDirect ? rawUrl : undefined,
  }));

  useEffect(() => {
    if (isDirect) {
      setState({ rawUrl, resolved: rawUrl });
      return;
    }

    let cancelled = false;
    setState({ rawUrl, resolved: undefined });
    void resolveMediaUrl(rawUrl).then((url) => {
      if (!cancelled) {
        setState({ rawUrl, resolved: url });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [rawUrl, isDirect]);

  if (isDirect) return rawUrl;
  return state.rawUrl === rawUrl ? state.resolved : undefined;
}
