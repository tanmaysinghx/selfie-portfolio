export interface SearchSection {
  /** Heading id to link to; empty for the introduction. */
  id: string;
  heading: string;
  text: string;
}

export interface SearchDocument {
  slug: string;
  sections: SearchSection[];
}

export interface SnippetPart { text: string; hit: boolean; }

export interface SearchHit {
  id: string;
  heading: string;
  snippet: SnippetPart[];
}

const SNIPPET_LENGTH = 170;

export function searchWords(query: string): string[] {
  return [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
}

/**
 * Finds the section that best matches, or null unless every word appears somewhere in the post.
 * `known` is text already searched elsewhere (title, description, tags) and counts towards that.
 */
export function searchDocument(doc: SearchDocument, words: string[], known = ''): SearchHit | null {
  if (!words.length || words.some(word => word.length < 2)) return null;
  const sections = doc.sections.map(section => ({ section, text: `${section.heading} ${section.text}`.toLowerCase() }));
  if (!words.every(word => known.includes(word) || sections.some(({ text }) => text.includes(word)))) return null;

  const phrase = words.join(' ');
  let best: SearchSection | null = null;
  let bestScore = 0;
  for (const { section, text } of sections) {
    const heading = section.heading.toLowerCase();
    const found = words.filter(word => text.includes(word)).length;
    const score = found * 10 + (words.length > 1 && text.includes(phrase) ? 5 : 0) + words.filter(word => heading.includes(word)).length * 2
      // A section that keeps coming back to the words beats one that mentions them in passing.
      + Math.min(4, words.reduce((sum, word) => sum + text.split(word).length - 1, 0) - found)
      // On a tie, a named section is a more useful place to land than the introduction.
      - (section.id ? 0 : 1);
    if (found && score > bestScore) { best = section; bestScore = score; }
  }
  return best && { id: best.id, heading: best.heading, snippet: snippet(best.text, words) };
}

/** Cuts the text around the first match and marks every match in it. */
export function snippet(text: string, words: string[]): SnippetPart[] {
  const lower = text.toLowerCase();
  const phraseAt = lower.indexOf(words.join(' '));
  const first = phraseAt >= 0 ? phraseAt : Math.min(...words.map(word => lower.indexOf(word)).filter(at => at >= 0), text.length);
  let start = first === text.length ? 0 : Math.max(0, first - 50);
  if (start > 0) start = text.indexOf(' ', start) + 1 || start;
  let end = Math.min(text.length, start + SNIPPET_LENGTH);
  if (end < text.length) end = Math.max(text.lastIndexOf(' ', end), start + 1);

  const cut = (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  const pattern = new RegExp(`(${[...words].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|')})`, 'gi');
  // split() with one capture group alternates plain text and matches.
  return cut.split(pattern).map((part, i) => ({ text: part, hit: i % 2 === 1 })).filter(part => part.text);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
