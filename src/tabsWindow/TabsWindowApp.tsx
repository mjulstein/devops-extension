import { useEffect, useState } from 'react';
import type { Settings } from '@/types';
import { addAppEnvironment } from '@/sidepanel/apps/appsFolder';
import { loadSettings } from '@/sidepanel/chromeStorage';
import { defaultSettings } from '@/sidepanel/defaultSettings';
import { resolveStaleTabDays } from '@/sidepanel/staleTabs';
import { TabsPane } from '@/sidepanel/tabs/TabsPane';
import { applyTheme, loadLastKnownTheme } from '@/sidepanel/theme';
import { useTabGroupOrder, useTabGroups } from '@/sidepanel/useTabGroups';
import { useLeftEdge } from './useLeftEdge';
import classes from './TabsWindowApp.module.css';

/** The panel's Tabs tab, in a window held at the left edge of the screen. */
export function TabsWindowApp() {
  useLeftEdge();

  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const [order, setOrder] = useTabGroupOrder();
  const { groups } = useTabGroups(settings.bookmarkFolderName, order);

  // This window stays open for days, so it follows the settings and the theme
  // rather than reading them once.
  useEffect(() => {
    const load = () => {
      void loadSettings().then(setSettings);
      void loadLastKnownTheme().then(applyTheme);
    };
    const onChanged = (_changes: unknown, area: string) => {
      if (area === 'local') {
        load();
      }
    };
    load();
    chrome.storage.onChanged.addListener(onChanged);
    return () => {
      chrome.storage.onChanged.removeListener(onChanged);
    };
  }, []);

  return (
    <main className={classes.wrap}>
      <TabsPane
        groups={groups}
        staleTabDays={resolveStaleTabDays(settings.staleTabDays)}
        onPromoteGroup={(domain) => {
          void addAppEnvironment(
            settings.bookmarkFolderName,
            domain,
            domain,
            `https://${domain}/`
          ).then((result) => {
            if ('error' in result) {
              window.alert(result.error);
            }
          });
        }}
        onReorderGroups={setOrder}
      />
    </main>
  );
}
