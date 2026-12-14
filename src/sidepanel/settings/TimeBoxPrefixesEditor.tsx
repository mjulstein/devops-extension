import { useEffect, useState } from 'react';
import type { Settings, TimeBoxPrefix } from '@/types';
import { Button } from '@/sidepanel/atoms/Button';
import {
  expectRuntimeResponse,
  type RuntimeResponse
} from '@/sidepanel/tabMessaging/runtimeResponse';
import type { MeetingTask } from '@/devops/meetingTasks';
import { MEETING_TAG } from '@/workday/meetings';
import { suggestPrefixes } from '@/workday/timeBoxPrefixes';
import settingsClasses from './SettingsCard.module.css';
import classes from './TimeBoxPrefixesEditor.module.css';

const FALLBACK_COLOR = '#808080';

/** The default time-box colour as `#rrggbb`, for the colour picker. */
function defaultColor(): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-text-secondary')
    .trim();
  return /^#[0-9a-f]{6}$/i.test(value) ? value : FALLBACK_COLOR;
}

async function fetchTitles(settings: Settings): Promise<string[]> {
  const response: RuntimeResponse<MeetingTask[]> = expectRuntimeResponse<
    MeetingTask[]
  >(
    await chrome.runtime.sendMessage({
      type: 'FETCH_MEETINGS',
      payload: { settings, tag: MEETING_TAG }
    }),
    'FETCH_MEETINGS'
  );
  return response.ok ? response.result.map((t) => t.title) : [];
}

/**
 * The time-box prefixes, each with a colour square, plus the prefixes already
 * used in time-box task titles as suggestions to add.
 */
export function TimeBoxPrefixesEditor({
  settings,
  onChange
}: {
  settings: Settings;
  onChange: (prefixes: TimeBoxPrefix[]) => void;
}) {
  const prefixes = settings.timeBoxPrefixes;
  const [titles, setTitles] = useState<string[]>([]);
  const [fallback] = useState(defaultColor);
  const [atOpen] = useState(settings);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    if (atOpen.quickTaskParentId.trim() === '') {
      return;
    }
    let isCurrent = true;
    void fetchTitles(atOpen)
      .then((found) => {
        if (isCurrent) {
          setTitles(found);
        }
      })
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [atOpen]);

  const add = (prefix: string) => {
    const clean = prefix.replace(/:/g, '').trim();
    if (
      clean === '' ||
      prefixes.some((p) => p.prefix.toLowerCase() === clean.toLowerCase())
    ) {
      return;
    }
    onChange([...prefixes, { prefix: clean, color: '' }]);
  };
  const setColor = (prefix: string, color: string) => {
    onChange(prefixes.map((p) => (p.prefix === prefix ? { ...p, color } : p)));
  };
  const suggestions = suggestPrefixes(titles, prefixes);

  return (
    <div className={settingsClasses.fieldLabel}>
      Time-box prefixes
      <ul className={classes.list}>
        {prefixes.map((entry) => (
          <li key={entry.prefix} className={classes.row}>
            <input
              className={classes.color}
              type="color"
              aria-label={`Colour for ${entry.prefix}`}
              value={entry.color || fallback}
              onChange={(event) => {
                setColor(entry.prefix, event.target.value);
              }}
            />
            <span className={classes.prefix}>{entry.prefix}</span>
            {entry.color !== '' && (
              <Button
                size="compact"
                variant="quiet"
                onClick={() => {
                  setColor(entry.prefix, '');
                }}
                description="Use the default colour"
              >
                ↺
              </Button>
            )}
            <Button
              size="compact"
              variant="quiet"
              onClick={() => {
                onChange(prefixes.filter((p) => p.prefix !== entry.prefix));
              }}
              description={`Remove ${entry.prefix}`}
            >
              ✕
            </Button>
          </li>
        ))}
      </ul>
      <div className={classes.actions}>
        <input
          className={classes.prefix}
          aria-label="New prefix"
          placeholder="New prefix"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              add(typed);
              setTyped('');
            }
          }}
        />
        <Button
          size="compact"
          disabled={typed.trim() === ''}
          onClick={() => {
            add(typed);
            setTyped('');
          }}
        >
          Add
        </Button>
      </div>
      <div className={classes.actions}>
        {suggestions.map((prefix) => (
          <Button
            key={prefix}
            size="compact"
            variant="quiet"
            onClick={() => {
              add(prefix);
            }}
            description={`Add ${prefix}, used in your time-box titles`}
          >
            + {prefix}
          </Button>
        ))}
      </div>
      <span className={settingsClasses.helperText}>
        A time box&apos;s title starts with its prefix and a colon. Its colour
        marks it on the timeline; unlisted prefixes use the default.
      </span>
    </div>
  );
}
