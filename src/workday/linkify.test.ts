import { splitUrls } from './linkify';

describe('splitUrls', () => {
  it('finds addresses among text', () => {
    expect(splitUrls('see https://a.example/x?y=1 now')).toEqual([
      { text: 'see ', url: false },
      { text: 'https://a.example/x?y=1', url: true },
      { text: ' now', url: false }
    ]);
  });

  it('leaves trailing punctuation out', () => {
    expect(splitUrls('(at http://a.example/b).')).toEqual([
      { text: '(at ', url: false },
      { text: 'http://a.example/b', url: true },
      { text: ').', url: false }
    ]);
  });

  it('returns plain text whole', () => {
    expect(splitUrls('no link')).toEqual([{ text: 'no link', url: false }]);
  });
});
