import { SearchDocument, searchDocument, searchWords, snippet } from './blog-search';

const doc: SearchDocument = {
  slug: 'dsql',
  sections: [
    { id: '', heading: '', text: 'An introduction about databases.' },
    { id: 'the-arithmetic', heading: 'The arithmetic', text: 'A garbage collector occasionally pauses your program.' },
    { id: 'the-mistake', heading: 'The mistake', text: 'The control plane stayed in Kotlin. Garbage in, garbage out.' }
  ]
};

describe('Blog search', () => {
  it('finds words that only appear in the body, and points at the section', () => {
    expect(searchDocument(doc, searchWords('Kotlin'))?.id).toBe('the-mistake');
    expect(searchDocument(doc, searchWords('garbage collector'))?.id).toBe('the-arithmetic');
  });

  it('needs every word, but accepts words already found in the title or tags', () => {
    expect(searchDocument(doc, searchWords('kotlin zebra'))).toBeNull();
    expect(searchDocument(doc, searchWords('kotlin amazon'), 'why amazon moved')?.id).toBe('the-mistake');
  });

  it('prefers the section that is mostly about the word', () => {
    const passing = { id: 'passing', heading: '', text: 'Kotlin was mentioned once.' };
    const about = { id: 'about', heading: '', text: 'Kotlin here. The Kotlin code called Rust from Kotlin.' };
    expect(searchDocument({ slug: 'x', sections: [passing, about] }, ['kotlin'])?.id).toBe('about');
  });

  it('ignores single letters, which would match everything', () => {
    expect(searchDocument(doc, searchWords('a'))).toBeNull();
  });

  it('marks matches and treats symbols as plain text', () => {
    expect(snippet('We use C++ (and C) here', ['c++']).filter(p => p.hit).map(p => p.text)).toEqual(['C++']);
    const long = snippet(`${'before '.repeat(40)}needle ${'after '.repeat(60)}`, ['needle']);
    expect(long.some(p => p.hit && p.text === 'needle')).toBe(true);
    const text = long.map(p => p.text).join('');
    expect(text.startsWith('…') && text.endsWith('…')).toBe(true);
    expect(text.length).toBeLessThan(180);
  });
});
