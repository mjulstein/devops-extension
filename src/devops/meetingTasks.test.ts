import { buildMeetingsWiql, parseMeetingTasks } from './meetingTasks';

describe('buildMeetingsWiql', () => {
  it('looks under the parents for the tag, leaving Removed out', () => {
    expect(buildMeetingsWiql([10, 0, 20], 'meeting')).toBe(
      "SELECT [System.Id] FROM WorkItems WHERE [System.Parent] IN (10, 20) AND [System.Tags] CONTAINS 'meeting' AND [System.State] <> 'Removed'"
    );
  });
});

describe('parseMeetingTasks', () => {
  it('reads title, description and state', () => {
    expect(
      parseMeetingTasks(
        {
          value: [
            {
              id: 7,
              fields: {
                'System.Title': 'Meeting: Sync',
                'System.Description':
                  '<div>Meeting: 2026-12-01 09:00–10:00</div>',
                'System.State': 'Done'
              }
            },
            { id: 'x' }
          ]
        },
        'org',
        'proj'
      )
    ).toEqual([
      {
        id: 7,
        title: 'Meeting: Sync',
        description: '<div>Meeting: 2026-12-01 09:00–10:00</div>',
        state: 'Done',
        url: 'https://dev.azure.com/org/proj/_workitems/edit/7'
      }
    ]);
  });
});
