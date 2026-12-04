import type { PullRequestDayItem } from '@/devops/pullRequestDay';
import type { HeadspacePoint, OwnPullRequestMode } from './headspace';

/**
 * Timeline points from pull request activity.
 *
 * Comments on a pull request somebody else opened are reviews and always
 * count. The user's own pull requests count one way or the other, never both:
 * as when they were opened plus the user's comments on them, or as the user's
 * commits on them.
 */
export function pullRequestPoints(
  items: PullRequestDayItem[],
  mode: OwnPullRequestMode
): HeadspacePoint[] {
  const points: HeadspacePoint[] = [];
  for (const pr of items) {
    if (!pr.ownedByMe) {
      for (const at of pr.commentTimes) {
        points.push({ at, source: 'review' });
      }
      continue;
    }
    const times =
      mode === 'commits'
        ? pr.commitTimes
        : [
            ...(pr.createdAt === null ? [] : [pr.createdAt]),
            ...pr.commentTimes
          ];
    for (const at of times) {
      points.push({ at, source: 'ownPullRequest' });
    }
  }
  return points;
}

/** The row note for a pull request in What was done. */
export function pullRequestNote(
  pr: PullRequestDayItem,
  mode: OwnPullRequestMode
): string {
  const times = (n: number, what: string) =>
    n > 0 ? `${what} ×${String(n)}` : '';
  return [
    pr.repoName,
    pr.created ? 'opened' : '',
    times(pr.commentTimes.length, 'commented'),
    mode === 'commits' ? times(pr.commitTimes.length, 'commits') : '',
    pr.status
  ]
    .filter(Boolean)
    .join(' · ');
}
