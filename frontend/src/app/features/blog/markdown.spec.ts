import { renderMarkdown } from './markdown';

describe('blog code editor panels', () => {
  it('preserves exact source for copying without line numbers or HTML interpretation', () => {
    const source = 'public class Sample {\n    // <button> & "quotes"\n    int count = 2;\n}\n';
    const { html } = renderMarkdown('```java\n' + source + '```', 'test');
    const root = document.createElement('div');
    root.innerHTML = html;
    const panel = root.querySelector<HTMLElement>('.blog-code')!;
    expect(decodeURIComponent(panel.dataset['code']!)).toBe(source.trimEnd());
    expect(root.querySelector('code')?.textContent).toBe(source.trimEnd());
    expect(root.querySelector('code button')).toBeNull();
    expect(root.querySelector('.blog-code-numbers')?.getAttribute('aria-hidden')).toBe('true');
    expect(root.querySelector('[data-copy]')?.getAttribute('aria-label')).toBe('Copy Sample.java');
  });

  it('accepts explicit filenames and leaves short snippets uncluttered', () => {
    const { html } = renderMarkdown('```java Example.java\nint answer = 42;\n```', 'test');
    const root = document.createElement('div');
    root.innerHTML = html;
    expect(root.querySelector('.blog-code-file')?.textContent).toBe('Example.java');
    expect(root.querySelector('.blog-code-numbers')).toBeNull();
    expect(root.querySelector('pre')?.getAttribute('tabindex')).toBe('0');
  });
});

describe('blog simulations', () => {
  it('leaves a placeholder for a known simulation and explains an unknown one', () => {
    expect(renderMarkdown('```sim\ntatkal\n```', 'test').html).toContain('data-sim="tatkal"');
    const { html } = renderMarkdown('```sim\n<b>\n```', 'test');
    expect(html).not.toContain('data-sim');
    expect(html).toContain('&lt;b&gt;');
  });
});

describe('blog heading links', () => {
  it('gives each heading a labelled, focusable link to itself after its text', () => {
    const { html, toc } = renderMarkdown('## Cookies: the *leakiest* wall', 'test');
    const root = document.createElement('div');
    root.innerHTML = html;
    const heading = root.querySelector('h2')!;
    const link = heading.querySelector<HTMLAnchorElement>('[data-heading-link]')!;
    expect(heading.id).toBe('cookies-the-leakiest-wall');
    expect(link.getAttribute('href')).toBe('#cookies-the-leakiest-wall');
    expect(link.getAttribute('aria-label')).toBe('Copy link to section: Cookies: the leakiest wall');
    expect(link.hasAttribute('tabindex')).toBe(false);
    expect(heading.lastElementChild).toBe(link);
    expect(toc[0].text).toBe('Cookies: the leakiest wall');
  });

  it('shows apostrophes and ampersands in the table of contents as plain text', () => {
    const { toc } = renderMarkdown("## How to know you're at risk\n\n## Q&A", 'post');
    expect(toc.map(t => t.text)).toEqual(["How to know you're at risk", 'Q&A']);
  });
});
