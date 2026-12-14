import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Button } from '@/sidepanel/atoms/Button';
import { isFavoritesShortcut, isPanelShortcut } from './dashboardKeys';
import { isReloadShortcut } from './extensionReload';
import { keepLinksOutOf } from './browsingWindowLinks';
import classes from './PanelDock.module.css';

const DOCKED_KEY = 'workDayPanelDocked';

/** The dashboard's own keys, passed up from the docked panel's frame. */
function forwardDashboardKeys(event: KeyboardEvent) {
  if (
    isPanelShortcut(event) ||
    isFavoritesShortcut(event) ||
    isReloadShortcut(event)
  ) {
    event.preventDefault();
    event.stopPropagation();
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey
      })
    );
  }
}

/**
 * The side panel docked along the dashboard's right edge: the real panel page
 * in a frame, as in its pop-out window. Loaded on first open and kept after,
 * so closing and reopening it keeps its place.
 */
export function PanelDock() {
  const [isOpen, setIsOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const [isRestored, setIsRestored] = useState(false);

  useEffect(() => {
    void chrome.storage.local
      .get(DOCKED_KEY)
      .then((stored) => {
        if (stored[DOCKED_KEY] === true) {
          setIsOpen(true);
          setHasOpened(true);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        setIsRestored(true);
      });
  }, []);

  useEffect(() => {
    if (isRestored) {
      void chrome.storage.local
        .set({ [DOCKED_KEY]: isOpen })
        .catch(() => undefined);
    }
  }, [isOpen, isRestored]);

  const toggle = () => {
    setIsOpen((open) => !open);
    setHasOpened(true);
  };

  // Ctrl+P, in place of printing the dashboard.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isPanelShortcut(event)) {
        event.preventDefault();
        setIsOpen((open) => !open);
        setHasOpened(true);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  return (
    <aside className={classes.dock}>
      <div className={classes.rail}>
        <Button
          size="compact"
          variant="quiet"
          isExpanded={isOpen}
          controls="docked-panel"
          onClick={toggle}
          description={
            isOpen
              ? 'Close the side panel docked here (Ctrl+P)'
              : 'Open the side panel here, docked on the right (Ctrl+P)'
          }
        >
          {isOpen ? '⇥' : '⇤'}
        </Button>
      </div>
      {hasOpened && (
        <iframe
          id="docked-panel"
          className={clsx(classes.frame, !isOpen && classes.hidden)}
          src={chrome.runtime.getURL('sidepanel.html')}
          title="Side panel"
          onLoad={(event) => {
            const frameDocument = event.currentTarget.contentDocument;
            if (frameDocument) {
              keepLinksOutOf(frameDocument);
            }
            event.currentTarget.contentWindow?.addEventListener(
              'keydown',
              forwardDashboardKeys,
              true
            );
          }}
        />
      )}
    </aside>
  );
}
