import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Button } from '@/sidepanel/atoms/Button';
import classes from './PanelDock.module.css';

const DOCKED_KEY = 'workDayPanelDocked';

/**
 * The side panel docked along the dashboard's right edge: the real panel page
 * in a frame, as in its pop-out window. Loaded on first open and kept after,
 * so closing and reopening it keeps its place.
 */
export function PanelDock() {
  const [isOpen, setIsOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);

  useEffect(() => {
    void chrome.storage.local
      .get(DOCKED_KEY)
      .then((stored) => {
        if (stored[DOCKED_KEY] === true) {
          setIsOpen(true);
          setHasOpened(true);
        }
      })
      .catch(() => undefined);
  }, []);

  const toggle = () => {
    const next = !isOpen;
    setIsOpen(next);
    setHasOpened(true);
    void chrome.storage.local
      .set({ [DOCKED_KEY]: next })
      .catch(() => undefined);
  };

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
              ? 'Close the side panel docked here'
              : 'Open the side panel here, docked on the right'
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
        />
      )}
    </aside>
  );
}
