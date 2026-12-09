import {
  colorFor,
  normalizeTimeBoxPrefixes,
  splitTitle,
  suggestPrefixes
} from './timeBoxPrefixes';

describe('time-box prefixes', () => {
  it('splits a title at its first colon', () => {
    expect(splitTitle('Review: 12 spec: notes')).toEqual({
      prefix: 'Review',
      name: '12 spec: notes'
    });
    expect(splitTitle('no prefix')).toEqual({ prefix: '', name: 'no prefix' });
  });

  it('normalizes the list', () => {
    expect(
      normalizeTimeBoxPrefixes([
        { prefix: ' Meeting ', color: '' },
        { prefix: 'meeting', color: '#123456' },
        { prefix: 'Review:', color: 'red' },
        { prefix: ' ', color: '' }
      ])
    ).toEqual([
      { prefix: 'Meeting', color: '' },
      { prefix: 'Review', color: '' }
    ]);
  });

  it('finds a colour ignoring case', () => {
    expect(colorFor([{ prefix: 'Review', color: '#abcdef' }], 'review')).toBe(
      '#abcdef'
    );
    expect(colorFor([], 'Review')).toBe('');
  });

  it('suggests unknown prefixes, most used first', () => {
    expect(
      suggestPrefixes(
        ['Meeting: a', 'Review: a', 'Focus: b', 'Review: c', 'plain'],
        [{ prefix: 'Meeting', color: '' }]
      )
    ).toEqual(['Review', 'Focus']);
  });
});
