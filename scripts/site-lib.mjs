// Pure helpers for the documentation site build (scripts/build-site.mjs). No file or network access here.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A page source starts with an HTML comment holding "key: value" lines (title, description). */
export function parsePage(source) {
  const m = source.match(/^\s*<!--([\s\S]*?)-->/);
  const meta = {};
  if (m) {
    for (const line of m[1].split('\n')) {
      const i = line.indexOf(':');
      if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  if (!meta.title) throw new Error('page has no title in its leading comment');
  return { title: meta.title, description: meta.description ?? '', body: m ? source.slice(m[0].length) : source };
}

/** The home page is linked as the folder itself, so the address stays clean. */
const hrefOf = (slug) => (slug === 'index' ? './' : `${slug}.html`);

export function renderPage({ layout, page, slug, nav, vars }) {
  const navHtml = nav
    .map((n) => `<a href="${hrefOf(n.slug)}"${n.slug === slug ? ' aria-current="page"' : ''}>${esc(n.label)}</a>`)
    .join('');
  const values = { ...vars, TITLE: esc(page.title), DESCRIPTION: esc(page.description), NAV: navHtml };
  const fill = (text) => text.replace(/\{\{([A-Z_]+)\}\}/g, (whole, key) => (key in values ? values[key] : whole));
  const html = fill(layout.replace('{{CONTENT}}', () => page.body));
  const left = html.match(/\{\{[A-Z_]+\}\}/);
  if (left) throw new Error(`unfilled placeholder ${left[0]} in page "${slug}"`);
  return html;
}

/** Highest plain vX.Y.Z tag (pre-releases and other tags are not releases people can download). */
export function latestReleaseVersion(tags, fallback) {
  const versions = tags
    .map((t) => /^v(\d+)\.(\d+)\.(\d+)$/.exec(t.trim()))
    .filter(Boolean)
    .map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
  if (!versions.length) return fallback;
  versions.sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]);
  return versions[0].join('.');
}

/** Local href/src targets that are not among the built files. `files` maps output path → content. */
export function brokenLinks(files) {
  const out = [];
  for (const [from, html] of files) {
    if (!from.endsWith('.html')) continue;
    const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '';
    for (const m of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
      const href = m[1];
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(href)) continue; // external, mailto:, or in-page anchor
      let target = (dir + href.split('#')[0].split('?')[0]).replace(/(^|\/)\.\//g, '$1');
      if (target === '' || target.endsWith('/')) target += 'index.html';
      if (!files.has(target)) out.push({ from, href });
    }
  }
  return out;
}
