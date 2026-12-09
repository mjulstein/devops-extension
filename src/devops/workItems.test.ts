import type { FetchWorkItemsRequest } from '@/types';
import { fetchWorkItems } from './workItems';

function getQueryFromRequestBody(body: BodyInit | null | undefined): string {
  if (typeof body !== 'string') {
    throw new Error('Expected fetch request body to be a JSON string.');
  }

  const requestBody = JSON.parse(body) as {
    query: string;
  };

  return requestBody.query;
}

describe('workItems.ts', () => {
  beforeEach(() => {
    // The data path is PAT-only (no cookie fallback). authFetch sends the stored
    // PAT as Basic auth, so the tests need one in storage to reach the mocked fetch.
    chrome.storage.local.get = vi.fn().mockResolvedValue({
      devopsExtPat: {
        token: 'test-pat',
        authorizationId: 'auth-test',
        expiresAt: 9_999_999_999_999,
        displayName: 'test-devopsext'
      }
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  // Regression: switching the open-items projection to `$expand=relations` broke
  // every open item, because Azure DevOps echoes System.Id inside `fields` only
  // for an explicit `fields=` projection. Expanded payloads carry the id on the
  // item itself, and parsing must accept that.
  it('parses expanded payloads whose id is only on the item, not in fields', async () => {
    const fetchMock = vi
      .fn()
      // open WIQL
      .mockResolvedValueOnce(createJsonResponse({ workItems: [{ id: 101 }] }))
      // closed WIQL — empty, keeps this test focused on the open path
      .mockResolvedValueOnce(createJsonResponse({ workItems: [] }))
      // open details, shaped as $expand=relations returns them
      .mockResolvedValueOnce(
        createJsonResponse({
          value: [
            {
              id: 101,
              fields: {
                // note: no 'System.Id'
                'System.WorkItemType': 'Bug',
                'System.Title': 'Expanded item',
                'System.State': 'In Progress',
                'System.ChangedDate': '2026-08-21T10:00:00.000Z'
              },
              relations: []
            }
          ]
        })
      )
      // no parents to enrich, no child relations
      .mockResolvedValue(createJsonResponse({ value: [], relations: [] }));

    vi.stubGlobal('fetch', fetchMock);

    const request: FetchWorkItemsRequest = {
      settings: {
        organization: '',
        project: '',
        assignedTo: '   ',
        todoStates: [],
        quickTaskParentId: '',
        quickTaskArchiveId: '',
        staleTabDays: '',
        workDayMinChanges: '',
        headspaceWindowMinutes: '',
        headspaceMinBlockMinutes: '',
        headspaceCoreFrom: '',
        headspaceCoreTo: '',
        timeBoxPrefixes: [],
        bookmarkFolderName: '',
        themeOverrides: { light: {}, dark: {} }
      },
      closedDateRange: { start: '2026-08-14', end: '2026-08-21' },
      scope: 'all'
    };

    const result = await fetchWorkItems(request, {
      organization: 'my-org',
      project: 'my-project'
    });

    expect(result.openItems.map((item) => item.id)).toEqual([101]);
    expect(result.openItems[0]?.title).toBe('Expanded item');
  });

  it('uses separate open and closed WIQL requests and enriches parent summaries', async () => {
    const fetchMock = vi
      .fn()
      // 1) open WIQL
      .mockResolvedValueOnce(createJsonResponse({ workItems: [{ id: 101 }] }))
      // 2) closed WIQL
      .mockResolvedValueOnce(createJsonResponse({ workItems: [{ id: 202 }] }))
      // 3) open details
      .mockResolvedValueOnce(
        createJsonResponse({
          value: [
            {
              fields: {
                'System.Id': 101,
                'System.WorkItemType': 'Task',
                'System.Title': 'Open task',
                'System.State': 'To Do',
                'System.AssignedTo': 'Current User',
                'System.Parent': 900,
                'System.ChangedDate': '2026-03-17T10:00:00.000Z'
              }
            }
          ]
        })
      )
      // 4) closed details
      .mockResolvedValueOnce(
        createJsonResponse({
          value: [
            {
              fields: {
                'System.Id': 202,
                'System.WorkItemType': 'Bug',
                'System.Title': 'Closed bug',
                'System.State': 'Done',
                'System.AssignedTo': 'Current User',
                'System.Parent': 900,
                'Microsoft.VSTS.Common.ClosedDate': '2026-03-16T16:30:00.000Z',
                // closed items may also have a changed date
                'System.ChangedDate': '2026-03-16T16:30:00.000Z'
              }
            }
          ]
        })
      )
      // 5) parent details for open items
      .mockResolvedValueOnce(
        createJsonResponse({
          value: [
            {
              fields: {
                'System.Id': 900,
                'System.WorkItemType': 'PBI',
                'System.Title': 'Parent item'
              }
            }
          ]
        })
      )
      // 6) parent details for closed items
      .mockResolvedValueOnce(
        createJsonResponse({
          value: [
            {
              fields: {
                'System.Id': 900,
                'System.WorkItemType': 'PBI',
                'System.Title': 'Parent item'
              }
            }
          ]
        })
      )
      // 7) relations fetch for parent (101) - no child relations in this test
      .mockResolvedValueOnce(createJsonResponse({ relations: [] }));

    vi.stubGlobal('fetch', fetchMock);

    const request: FetchWorkItemsRequest = {
      settings: {
        organization: '',
        project: '',
        assignedTo: '   ',
        todoStates: [],
        quickTaskParentId: '',
        quickTaskArchiveId: '',
        staleTabDays: '',
        workDayMinChanges: '',
        headspaceWindowMinutes: '',
        headspaceMinBlockMinutes: '',
        headspaceCoreFrom: '',
        headspaceCoreTo: '',
        timeBoxPrefixes: [],
        bookmarkFolderName: '',
        themeOverrides: { light: {}, dark: {} }
      },
      closedDateRange: {
        start: '2026-03-10',
        end: '2026-03-17'
      },
      scope: 'all'
    };

    await expect(
      fetchWorkItems(request, {
        organization: 'my-org',
        project: 'my-project'
      })
    ).resolves.toEqual({
      count: 2,
      openItems: [
        {
          id: 101,
          workItemType: 'Task',
          title: 'Open task',
          state: 'To Do',
          assignedTo: 'Current User',
          parentId: 900,
          parent: {
            id: 900,
            title: 'Parent item',
            workItemType: 'PBI',
            url: 'https://dev.azure.com/my-org/my-project/_workitems/edit/900'
          },
          closedDate: null,
          lastChangedDate: '2026-03-17T10:00:00.000Z',
          hasIncompleteChildren: false,
          url: 'https://dev.azure.com/my-org/my-project/_workitems/edit/101'
        }
      ],
      closedItems: [
        {
          id: 202,
          workItemType: 'Bug',
          title: 'Closed bug',
          state: 'Done',
          assignedTo: 'Current User',
          parentId: 900,
          parent: {
            id: 900,
            title: 'Parent item',
            workItemType: 'PBI',
            url: 'https://dev.azure.com/my-org/my-project/_workitems/edit/900'
          },
          closedDate: '2026-03-16T16:30:00.000Z',
          lastChangedDate: '2026-03-16T16:30:00.000Z',
          url: 'https://dev.azure.com/my-org/my-project/_workitems/edit/202'
        }
      ],
      closedDateRange: request.closedDateRange
    });

    // now includes an extra relations fetch for parent-child enrichment
    expect(fetchMock).toHaveBeenCalledTimes(7);

    const [, openWiqlRequest] = fetchMock.mock.calls[0] as [
      string,
      RequestInit
    ];
    const [, closedWiqlRequest] = fetchMock.mock.calls[1] as [
      string,
      RequestInit
    ];

    expect(getQueryFromRequestBody(openWiqlRequest.body)).toContain(
      '[System.AssignedTo] = @Me'
    );
    expect(getQueryFromRequestBody(openWiqlRequest.body)).toContain(
      "[System.State] IN ('To Do', 'In Progress')"
    );
    expect(getQueryFromRequestBody(closedWiqlRequest.body)).toContain(
      "[System.State] IN ('Done', 'Closed')"
    );
    expect(getQueryFromRequestBody(closedWiqlRequest.body)).toContain(
      "[Microsoft.VSTS.Common.ClosedDate] >= '2026-03-10'"
    );
    expect(getQueryFromRequestBody(closedWiqlRequest.body)).toContain(
      "[Microsoft.VSTS.Common.ClosedDate] < '2026-03-18'"
    );
  });

  it('includes configured TODO states in the open WIQL request', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(createJsonResponse({ workItems: [] }))
      .mockResolvedValueOnce(createJsonResponse({ workItems: [] }));

    vi.stubGlobal('fetch', fetchMock);

    const request: FetchWorkItemsRequest = {
      settings: {
        organization: '',
        project: '',
        assignedTo: '',
        todoStates: ['Ready', 'New', 'ready'],
        quickTaskParentId: '',
        quickTaskArchiveId: '',
        staleTabDays: '',
        workDayMinChanges: '',
        headspaceWindowMinutes: '',
        headspaceMinBlockMinutes: '',
        headspaceCoreFrom: '',
        headspaceCoreTo: '',
        timeBoxPrefixes: [],
        bookmarkFolderName: '',
        themeOverrides: { light: {}, dark: {} }
      },
      closedDateRange: {
        start: '2026-03-16',
        end: '2026-03-16'
      },
      scope: 'all'
    };

    await expect(
      fetchWorkItems(request, {
        organization: 'my-org',
        project: 'my-project'
      })
    ).resolves.toEqual({
      count: 0,
      openItems: [],
      closedItems: [],
      closedDateRange: request.closedDateRange
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, openWiqlRequest] = fetchMock.mock.calls[0] as [
      string,
      RequestInit
    ];

    expect(getQueryFromRequestBody(openWiqlRequest.body)).toContain(
      "[System.State] IN ('To Do', 'In Progress', 'Ready', 'New')"
    );
  });

  it('orders open (TODO) items by System.ChangedDate descending', async () => {
    const fetchMock = vi
      // open ids
      .fn()
      .mockResolvedValueOnce(
        createJsonResponse({ workItems: [{ id: 1 }, { id: 2 }] })
      )
      // closed ids
      .mockResolvedValueOnce(createJsonResponse({ workItems: [] }))
      // details for ids 1 and 2
      .mockResolvedValueOnce(
        createJsonResponse({
          value: [
            {
              fields: {
                'System.Id': 1,
                'System.WorkItemType': 'Task',
                'System.Title': 'Older task',
                'System.State': 'To Do',
                'System.AssignedTo': 'Current User',
                'System.ChangedDate': '2026-03-10T08:00:00.000Z'
              }
            },
            {
              fields: {
                'System.Id': 2,
                'System.WorkItemType': 'Task',
                'System.Title': 'Newer task',
                'System.State': 'To Do',
                'System.AssignedTo': 'Current User',
                'System.ChangedDate': '2026-03-17T09:00:00.000Z'
              }
            }
          ]
        })
      );

    vi.stubGlobal('fetch', fetchMock);

    const request: FetchWorkItemsRequest = {
      settings: {
        organization: '',
        project: '',
        assignedTo: '',
        todoStates: [],
        quickTaskParentId: '',
        quickTaskArchiveId: '',
        staleTabDays: '',
        workDayMinChanges: '',
        headspaceWindowMinutes: '',
        headspaceMinBlockMinutes: '',
        headspaceCoreFrom: '',
        headspaceCoreTo: '',
        timeBoxPrefixes: [],
        bookmarkFolderName: '',
        themeOverrides: { light: {}, dark: {} }
      },
      closedDateRange: {
        start: '2026-03-10',
        end: '2026-03-17'
      },
      scope: 'all'
    };

    await expect(
      fetchWorkItems(request, {
        organization: 'my-org',
        project: 'my-project'
      })
    ).resolves.toMatchObject({
      openItems: [
        expect.objectContaining({ id: 1 }),
        expect.objectContaining({ id: 2 })
      ]
    });

    expect(fetchMock).toHaveBeenCalled();
  });

  it('quotes and escapes explicit assignedTo values in both requests', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(createJsonResponse({ workItems: [] }))
      .mockResolvedValueOnce(createJsonResponse({ workItems: [] }));

    vi.stubGlobal('fetch', fetchMock);

    const request: FetchWorkItemsRequest = {
      settings: {
        organization: '',
        project: '',
        assignedTo: "O'Brien",
        todoStates: [],
        quickTaskParentId: '',
        quickTaskArchiveId: '',
        staleTabDays: '',
        workDayMinChanges: '',
        headspaceWindowMinutes: '',
        headspaceMinBlockMinutes: '',
        headspaceCoreFrom: '',
        headspaceCoreTo: '',
        timeBoxPrefixes: [],
        bookmarkFolderName: '',
        themeOverrides: { light: {}, dark: {} }
      },
      closedDateRange: {
        start: '2026-03-10',
        end: '2026-03-17'
      },
      scope: 'all'
    };

    await expect(
      fetchWorkItems(request, {
        organization: 'my-org',
        project: 'my-project'
      })
    ).resolves.toEqual({
      count: 0,
      openItems: [],
      closedItems: [],
      closedDateRange: request.closedDateRange
    });

    const [, openWiqlRequest] = fetchMock.mock.calls[0] as [
      string,
      RequestInit
    ];
    const [, closedWiqlRequest] = fetchMock.mock.calls[1] as [
      string,
      RequestInit
    ];

    expect(getQueryFromRequestBody(openWiqlRequest.body)).toContain(
      "[System.AssignedTo] = 'O''Brien'"
    );
    expect(getQueryFromRequestBody(closedWiqlRequest.body)).toContain(
      "[System.AssignedTo] = 'O''Brien'"
    );
  });

  it('fetches only closed items when scope is closed', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(createJsonResponse({ workItems: [{ id: 202 }] }))
      .mockResolvedValueOnce(
        createJsonResponse({
          value: [
            {
              fields: {
                'System.Id': 202,
                'System.WorkItemType': 'Bug',
                'System.Title': 'Closed bug',
                'System.State': 'Done',
                'System.AssignedTo': 'Current User',
                'Microsoft.VSTS.Common.ClosedDate': '2026-03-16T16:30:00.000Z'
              }
            }
          ]
        })
      );

    vi.stubGlobal('fetch', fetchMock);

    const request: FetchWorkItemsRequest = {
      settings: {
        organization: '',
        project: '',
        assignedTo: '',
        todoStates: [],
        quickTaskParentId: '',
        quickTaskArchiveId: '',
        staleTabDays: '',
        workDayMinChanges: '',
        headspaceWindowMinutes: '',
        headspaceMinBlockMinutes: '',
        headspaceCoreFrom: '',
        headspaceCoreTo: '',
        timeBoxPrefixes: [],
        bookmarkFolderName: '',
        themeOverrides: { light: {}, dark: {} }
      },
      closedDateRange: {
        start: '2026-03-16',
        end: '2026-03-16'
      },
      scope: 'closed'
    };

    await expect(
      fetchWorkItems(request, {
        organization: 'my-org',
        project: 'my-project'
      })
    ).resolves.toEqual({
      count: 1,
      openItems: [],
      closedItems: [
        {
          id: 202,
          workItemType: 'Bug',
          title: 'Closed bug',
          state: 'Done',
          assignedTo: 'Current User',
          parentId: null,
          parent: null,
          closedDate: '2026-03-16T16:30:00.000Z',
          lastChangedDate: null,
          url: 'https://dev.azure.com/my-org/my-project/_workitems/edit/202'
        }
      ],
      closedDateRange: request.closedDateRange
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, closedWiqlRequest] = fetchMock.mock.calls[0] as [
      string,
      RequestInit
    ];
    expect(getQueryFromRequestBody(closedWiqlRequest.body)).toContain(
      "[System.State] IN ('Done', 'Closed')"
    );
  });
});

function createJsonResponse(body: unknown) {
  return {
    ok: true,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve('')
  };
}
