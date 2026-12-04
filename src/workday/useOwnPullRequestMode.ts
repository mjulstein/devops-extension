import { useEffect, useState } from 'react';
import type { OwnPullRequestMode } from './headspace';

/** Browser-local: how this browser last chose to read your own PRs. */
const MODE_KEY = 'workDayOwnPullRequestMode';

/** The "Your PRs as opened + comments / commits" switch, remembered. */
export function useOwnPullRequestMode(): [
  OwnPullRequestMode,
  (mode: OwnPullRequestMode) => void
] {
  const [mode, setMode] = useState<OwnPullRequestMode>('opened');

  useEffect(() => {
    void chrome.storage.local.get(MODE_KEY).then((stored) => {
      if (stored[MODE_KEY] === 'commits') {
        setMode('commits');
      }
    });
  }, []);

  return [
    mode,
    (next) => {
      setMode(next);
      void chrome.storage.local.set({ [MODE_KEY]: next });
    }
  ];
}
