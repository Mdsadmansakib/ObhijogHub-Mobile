import { useEffect, useRef, useState } from 'react';
import { deleteCachedFile } from '@/storage/privateFiles';

/** Tracks revealed evidence image URIs per evidence id, cleaning up cached files on hide/unmount. */
export function useEvidenceReveal() {
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const urisRef = useRef<Record<string, string>>({});

  useEffect(
    () => () => {
      Object.values(urisRef.current).forEach(deleteCachedFile);
    },
    [],
  );

  function reveal(id: string, uri: string) {
    urisRef.current = { ...urisRef.current, [id]: uri };
    setRevealed((current) => ({ ...current, [id]: uri }));
  }

  function hide(id: string) {
    const uri = urisRef.current[id];
    if (uri) deleteCachedFile(uri);
    const { [id]: _removed, ...rest } = urisRef.current;
    urisRef.current = rest;
    setRevealed((current) => {
      const { [id]: _unused, ...others } = current;
      return others;
    });
  }

  function clear() {
    Object.values(urisRef.current).forEach(deleteCachedFile);
    urisRef.current = {};
    setRevealed({});
  }

  return { revealed, reveal, hide, clear };
}
