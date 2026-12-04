import type { PullRequestDayItem } from '@/devops/pullRequestDay';
import { pullRequestNote, pullRequestPoints } from './pullRequestPoints';

const item = (over: Partial<PullRequestDayItem>): PullRequestDayItem => ({
  id: 1,
  title: 'T',
  url: 'u',
  repoName: 'repo',
  status: 'active',
  ownedByMe: false,
  created: false,
  createdAt: null,
  commentTimes: [],
  commitTimes: [],
  ...over
});

describe('pullRequestPoints', () => {
  it('counts comments on others’ pull requests as reviews in either mode', () => {
    const review = item({ commentTimes: [5] });
    for (const mode of ['opened', 'commits'] as const) {
      expect(pullRequestPoints([review], mode)).toEqual([
        { at: 5, source: 'review' }
      ]);
    }
  });

  it('reads my own pull request as opened plus comments, or as commits', () => {
    const mine = item({
      ownedByMe: true,
      created: true,
      createdAt: 1,
      commentTimes: [2],
      commitTimes: [3, 4]
    });
    expect(pullRequestPoints([mine], 'opened').map((p) => p.at)).toEqual([
      1, 2
    ]);
    expect(pullRequestPoints([mine], 'commits')).toEqual([
      { at: 3, source: 'ownPullRequest' },
      { at: 4, source: 'ownPullRequest' }
    ]);
  });
});

describe('pullRequestNote', () => {
  it('names what happened', () => {
    expect(
      pullRequestNote(
        item({ created: true, commentTimes: [1, 2], commitTimes: [3] }),
        'commits'
      )
    ).toBe('repo · opened · commented ×2 · commits ×1 · active');
  });
});
