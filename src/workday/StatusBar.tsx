import { useEffect, useState } from 'react';
import { Button } from '@/sidepanel/atoms/Button';
import {
  describeLoadedAt,
  LOADED_AT_KEY,
  reloadExtension
} from './extensionReload';
import classes from './StatusBar.module.css';

/** When the extension last loaded, which build, and a reload button. */
export function StatusBar() {
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const [now] = useState(Date.now);

  useEffect(() => {
    let isCurrent = true;
    void chrome.storage.session
      .get(LOADED_AT_KEY)
      .then((stored) => {
        const at: unknown = stored[LOADED_AT_KEY];
        if (isCurrent && typeof at === 'number') {
          setLoadedAt(at);
        }
      })
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, []);

  return (
    <footer className={classes.bar}>
      <span className={classes.text}>
        Extension loaded{' '}
        {loadedAt === null ? '—' : describeLoadedAt(loadedAt, now)} · build{' '}
        {__BUILD_SHA__}
      </span>
      <Button
        size="compact"
        variant="quiet"
        onClick={() => {
          reloadExtension('workDay');
        }}
        description="Reload the extension to pick up a new build, then reopen this dashboard (Ctrl+Shift+R)"
      >
        ⟳ Reload extension
      </Button>
    </footer>
  );
}
