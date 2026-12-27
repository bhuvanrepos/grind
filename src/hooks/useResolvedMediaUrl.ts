import { useEffect, useState } from 'react';
import { resolveMediaUrl } from '../services/storageService';

export function useResolvedMediaUrl(rawUrl?: string): string | undefined {
  const isDirect =
    !rawUrl || (!rawUrl.startsWith('fschunk://') && !rawUrl.startsWith('idb://'));

  const [resolved, setResolved] = useState<string | undefined>(() =>
    isDirect ? rawUrl : undefined
  );

  useEffect(() => {
    if (isDirect) {
      setResolved(rawUrl);
      return;
    }

    let cancelled = false;
    setResolved(undefined);
    void resolveMediaUrl(rawUrl).then((url) => {
      if (!cancelled) {
        setResolved(url);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [rawUrl, isDirect]);

  return resolved;
}
