import { parseQuickTaskDetails } from './quickTaskDetails';

describe('parseQuickTaskDetails', () => {
  it('reads title, state and description', () => {
    expect(
      parseQuickTaskDetails({
        id: 7,
        fields: {
          'System.Title': 'T',
          'System.State': 'In Progress',
          'System.Description': '<p>x</p>'
        }
      })
    ).toEqual({
      id: 7,
      title: 'T',
      state: 'In Progress',
      description: '<p>x</p>'
    });
  });

  it('takes a missing description as empty', () => {
    expect(
      parseQuickTaskDetails({ id: 7, fields: { 'System.Title': 'T' } })
        .description
    ).toBe('');
  });

  it('rejects an unexpected shape', () => {
    expect(() => parseQuickTaskDetails({})).toThrow();
  });
});
