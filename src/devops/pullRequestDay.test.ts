import { myCommitTimes, pullRequestDayItem } from './pullRequestDay';

const ME = { id: 'me', displayName: 'Me Person', uniqueName: 'me@x' };
const RANGE = {
  from: Date.parse('2026-11-10T00:00:00Z'),
  to: Date.parse('2026-11-11T00:00:00Z')
};

const pr = (createdBy: string, creationDate: string) => ({
  pullRequestId: 45,
  title: 'Fix',
  status: 'active',
  creationDate,
  createdBy: { id: createdBy },
  repository: { id: 'r', name: 'repo' }
});

const threads = (
  ...comments: { author: string; at: string; system?: boolean }[]
) => ({
  value: [
    {
      status: 'fixed',
      comments: comments.map((c) => ({
        author: { id: c.author },
        publishedDate: c.at,
        ...(c.system ? { commentType: 'system' } : {})
      }))
    }
  ]
});

describe('pullRequestDayItem', () => {
  it('collects my comments inside the range, resolved threads included', () => {
    const item = pullRequestDayItem(
      pr('other', '2026-11-01T00:00:00Z'),
      threads(
        { author: 'me', at: '2026-11-10T09:00:00Z' },
        { author: 'other', at: '2026-11-10T10:00:00Z' },
        { author: 'me', at: '2026-11-12T09:00:00Z' },
        { author: 'me', at: '2026-11-10T11:00:00Z', system: true }
      ),
      ME,
      RANGE,
      'u'
    );
    expect(item?.commentTimes).toEqual([Date.parse('2026-11-10T09:00:00Z')]);
    expect(item?.created).toBe(false);
  });

  it('counts a PR I created inside the range', () => {
    const item = pullRequestDayItem(
      pr('me', '2026-11-10T08:00:00Z'),
      threads(),
      ME,
      RANGE,
      'u'
    );
    expect(item).toMatchObject({
      created: true,
      createdAt: Date.parse('2026-11-10T08:00:00Z')
    });
  });

  it('returns null when I did nothing there in the range', () => {
    expect(
      pullRequestDayItem(
        pr('me', '2026-11-01T00:00:00Z'),
        threads({ author: 'other', at: '2026-11-10T09:00:00Z' }),
        ME,
        RANGE,
        'u'
      )
    ).toBeNull();
  });
});

describe('myCommitTimes', () => {
  it('keeps my commits inside the range by author date', () => {
    const commits = {
      value: [
        {
          author: {
            name: 'Me Person',
            email: 'ME@x',
            date: '2026-11-10T09:00:00Z'
          }
        },
        {
          author: { name: 'Other', email: 'o@x', date: '2026-11-10T10:00:00Z' }
        },
        {
          author: {
            name: 'Me Person',
            email: 'me@x',
            date: '2026-11-12T09:00:00Z'
          }
        }
      ]
    };
    expect(myCommitTimes(commits, ME, RANGE)).toEqual([
      Date.parse('2026-11-10T09:00:00Z')
    ]);
  });

  it('reads commits only for my own pull requests', () => {
    const commits = {
      value: [{ author: { email: 'me@x', date: '2026-11-10T09:00:00Z' } }]
    };
    const mine = pullRequestDayItem(
      pr('me', '2026-11-01T00:00:00Z'),
      threads(),
      ME,
      RANGE,
      'u',
      commits
    );
    expect(mine).toMatchObject({ ownedByMe: true, created: false });
    expect(mine?.commitTimes).toHaveLength(1);
    expect(
      pullRequestDayItem(
        pr('other', '2026-11-01T00:00:00Z'),
        threads(),
        ME,
        RANGE,
        'u',
        commits
      )
    ).toBeNull();
  });
});
