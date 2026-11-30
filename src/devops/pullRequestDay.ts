// The subject user's pull request activity inside a time range: the comments
// they wrote and the pull requests they created, with when. Feeds the headspace
// timeline and the dashboard's "Pull requests" group.
//
// Candidates are the PRs tab's own set (own + active + updated since the range
// starts), because commenting does not make you a reviewer. Every thread
// counts, resolved or not: the work was done either way.

import { fetchIdentity } from './identity';
import { buildPullRequestWebUrl } from './pullRequests';
import {
  fetchCandidatePullRequests,
  getJson,
  GIT_API_VERSION,
  valuesFrom,
  type RawPullRequest
} from './pullRequestActivity';
import { isAuthor, type ReplyIdentity } from './replies';
import { isObject } from './typeGuards';

const CONCURRENCY = 12;

export interface PullRequestDayItem {
  id: number;
  title: string;
  url: string;
  repoName: string;
  status: string;
  /** Opened by the user, whenever that was. */
  ownedByMe: boolean;
  /** Opened by the user inside the range. */
  created: boolean;
  /** Epoch ms of each of the user's comments inside the range. */
  commentTimes: number[];
  /** Epoch ms of the creation, when `created`. */
  createdAt: number | null;
  /**
   * Epoch ms of the user's commits on it inside the range, by author date
   * (when the work was done, which a rebase does not move). Only read for
   * pull requests the user opened, and only when asked for.
   */
  commitTimes: number[];
}

/** The user's commits from a pull request's `/commits`, inside the range. */
export function myCommitTimes(
  commits: unknown,
  who: ReplyIdentity,
  range: TimeRange
): number[] {
  const times: number[] = [];
  for (const commit of valuesFrom(commits)) {
    if (!isObject(commit) || !isObject(commit.author)) {
      continue;
    }
    const author = commit.author;
    const mine = isAuthor(
      {
        authorId: '',
        authorName: text(author.name),
        authorUniqueName: text(author.email),
        content: '',
        at: ''
      },
      who
    );
    const at = Date.parse(text(author.date));
    if (mine && Number.isFinite(at) && at >= range.from && at < range.to) {
      times.push(at);
    }
  }
  return times.sort((a, b) => a - b);
}

export interface TimeRange {
  /** Epoch ms, inclusive. */
  from: number;
  /** Epoch ms, exclusive. */
  to: number;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** What the user did to one pull request inside the range, or null for nothing. */
export function pullRequestDayItem(
  pr: RawPullRequest,
  threads: unknown,
  who: ReplyIdentity,
  range: TimeRange,
  url: string,
  commits: unknown = null
): PullRequestDayItem | null {
  const inRange = (at: number) =>
    Number.isFinite(at) && at >= range.from && at < range.to;

  const commentTimes: number[] = [];
  for (const thread of valuesFrom(threads)) {
    if (!isObject(thread) || !Array.isArray(thread.comments)) {
      continue;
    }
    for (const c of thread.comments) {
      if (!isObject(c) || c.commentType === 'system' || c.isDeleted === true) {
        continue;
      }
      const author = isObject(c.author) ? c.author : {};
      const mine = isAuthor(
        {
          authorId: text(author.id),
          authorName: text(author.displayName),
          authorUniqueName: text(author.uniqueName),
          content: '',
          at: ''
        },
        who
      );
      const at = Date.parse(text(c.publishedDate));
      if (mine && inRange(at)) {
        commentTimes.push(at);
      }
    }
  }

  const creator = pr.createdBy ?? {};
  const createdByMe = isAuthor(
    {
      authorId: text(creator.id),
      authorName: text(creator.displayName),
      authorUniqueName: text(creator.uniqueName),
      content: '',
      at: ''
    },
    who
  );
  const createdAt = Date.parse(text(pr.creationDate));
  const created = createdByMe && inRange(createdAt);
  const commitTimes = createdByMe ? myCommitTimes(commits, who, range) : [];

  if (!created && commentTimes.length === 0 && commitTimes.length === 0) {
    return null;
  }
  return {
    id: pr.pullRequestId,
    title: pr.title ?? '',
    url,
    repoName: pr.repository?.name ?? '',
    status: text(pr.status),
    ownedByMe: createdByMe,
    created,
    commentTimes: commentTimes.sort((a, b) => a - b),
    createdAt: created ? createdAt : null,
    commitTimes
  };
}

/** The subject user's pull request activity in the range, newest first. */
export async function fetchPullRequestDay(
  organization: string,
  project: string,
  assignedTo: string,
  range: TimeRange,
  withCommits = false
): Promise<PullRequestDayItem[]> {
  const override = assignedTo.trim();
  let who: ReplyIdentity;
  if (override === '') {
    const signedIn = await fetchIdentity(organization);
    if (!signedIn) {
      return [];
    }
    who = signedIn;
  } else {
    who = { id: '', displayName: override, uniqueName: override };
  }

  const base =
    `https://dev.azure.com/${encodeURIComponent(organization)}/` +
    `${encodeURIComponent(project)}/_apis/git`;
  const { candidates } = await fetchCandidatePullRequests(
    base,
    who.id,
    new Date(range.from).toISOString()
  );

  const items: PullRequestDayItem[] = [];
  let next = 0;
  const worker = async () => {
    while (next < candidates.length) {
      const pr = candidates[next++];
      const repoId = pr.repository?.id;
      if (!repoId) {
        continue;
      }
      try {
        const threads = await getJson(
          `${base}/repositories/${encodeURIComponent(repoId)}/pullRequests/` +
            `${String(pr.pullRequestId)}/threads?api-version=${GIT_API_VERSION}`
        );
        const repoPath =
          `${base}/repositories/${encodeURIComponent(repoId)}/pullRequests/` +
          `${String(pr.pullRequestId)}`;
        const commits =
          withCommits &&
          isAuthor(
            {
              authorId: text(pr.createdBy?.id),
              authorName: text(pr.createdBy?.displayName),
              authorUniqueName: text(pr.createdBy?.uniqueName),
              content: '',
              at: ''
            },
            who
          )
            ? await getJson(
                `${repoPath}/commits?$top=500&api-version=${GIT_API_VERSION}`
              )
            : null;
        const item = pullRequestDayItem(
          pr,
          threads,
          who,
          range,
          buildPullRequestWebUrl(
            organization,
            project,
            pr.repository?.name ?? '',
            pr.pullRequestId
          ),
          commits
        );
        if (item) {
          items.push(item);
        }
      } catch {
        // One unreadable pull request should not take the rest with it.
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const last = (item: PullRequestDayItem) =>
    Math.max(item.createdAt ?? 0, ...item.commentTimes, ...item.commitTimes);
  return items.sort((a, b) => last(b) - last(a));
}
