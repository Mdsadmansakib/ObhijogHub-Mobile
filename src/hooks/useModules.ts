import { useEffect, useState } from 'react';
import { publicApi } from '@/api';
import type { ModuleStates } from '@/api/types';

let latest: Partial<ModuleStates> = {};

/** Which optional modules this server offers. Nothing optional is shown until the server answers. */
export function useModules(): Partial<ModuleStates> {
  const [states, setStates] = useState(latest);

  useEffect(() => {
    let active = true;
    publicApi
      .modules()
      .then((data) => {
        latest = data;
        if (active) setStates(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return states;
}
