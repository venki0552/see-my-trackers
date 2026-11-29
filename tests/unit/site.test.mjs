import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePage, renderPage, latestReleaseVersion, brokenLinks } from '../../scripts/site-lib.mjs';

const LAYOUT = '<title>{{TITLE}}</title><meta name="description" content="{{DESCRIPTION}}"><nav>{{NAV}}</nav><main>{{CONTENT}}</main><footer>v{{VERSION}}</footer>';
const NAV = [{ slug: 'index', label: 'Overview' }, { slug: 'install', label: 'Install' }];

test('parsePage reads the title and description from the leading comment and keeps the rest as the body', () => {
  const p = parsePage('<!--\ntitle: Install\ndescription: Get it for your browser\n-->\n<h1>Install</h1>');
  assert.equal(p.title, 'Install');
  assert.equal(p.description, 'Get it for your browser');
  assert.equal(p.body.trim(), '<h1>Install</h1>');
});

test('parsePage refuses a page without a title', () => {
  assert.throws(() => parsePage('<h1>No front matter</h1>'), /title/);
});

test('renderPage fills the layout, the page body and the release version', () => {
  const html = renderPage({ layout: LAYOUT, page: { title: 'Install', description: 'Get it', body: '<a href="x-{{VERSION}}.zip">zip</a>' }, slug: 'install', nav: NAV, vars: { VERSION: '1.1.0' } });
  assert.match(html, /<title>Install<\/title>/);
  assert.match(html, /content="Get it"/);
  assert.match(html, /href="x-1\.1\.0\.zip"/);
  assert.match(html, /<footer>v1\.1\.0<\/footer>/);
});

test('renderPage marks the current page in the navigation and links the others', () => {
  const html = renderPage({ layout: LAYOUT, page: { title: 'Install', description: 'd', body: '' }, slug: 'install', nav: NAV, vars: { VERSION: '1' } });
  assert.match(html, /<a href="install\.html" aria-current="page">Install<\/a>/);
  assert.match(html, /<a href="\.\/">Overview<\/a>/);
});

test('renderPage escapes the title and description', () => {
  const html = renderPage({ layout: LAYOUT, page: { title: 'Limits & privacy', description: 'a "quoted" <b>', body: '' }, slug: 'index', nav: NAV, vars: { VERSION: '1' } });
  assert.match(html, /<title>Limits &amp; privacy<\/title>/);
  assert.match(html, /content="a &quot;quoted&quot; &lt;b&gt;"/);
});

test('renderPage refuses to ship a placeholder nobody filled', () => {
  assert.throws(
    () => renderPage({ layout: LAYOUT, page: { title: 't', description: 'd', body: 'Download {{ZIP_NAME}}' }, slug: 'index', nav: NAV, vars: { VERSION: '1' } }),
    /ZIP_NAME/,
  );
});

test('latestReleaseVersion picks the highest released version, not the last tag listed', () => {
  assert.equal(latestReleaseVersion(['v1.0.0', 'v1.1.0', 'v1.0.1'], '0.0.0'), '1.1.0');
  assert.equal(latestReleaseVersion(['v1.9.0', 'v1.10.0'], '0.0.0'), '1.10.0');
});

test('latestReleaseVersion ignores tags that are not releases and falls back when there are none', () => {
  assert.equal(latestReleaseVersion(['nightly', 'v2.0.0-beta.1', 'v1.2.3'], '0.0.0'), '1.2.3');
  assert.equal(latestReleaseVersion([], '1.1.0'), '1.1.0');
});

test('brokenLinks reports local links and images that point at files the site does not have', () => {
  const files = new Map([
    ['index.html', '<a href="install.html#firefox">ok</a> <a href="missing.html">bad</a> <img src="assets/popup.png"> <img src="assets/nope.png">'],
    ['install.html', '<a href="./">home</a> <link rel="stylesheet" href="assets/site.css">'],
    ['assets/popup.png', ''],
    ['assets/site.css', ''],
  ]);
  assert.deepEqual(brokenLinks(files), [{ from: 'index.html', href: 'missing.html' }, { from: 'index.html', href: 'assets/nope.png' }]);
});

test('brokenLinks leaves external links, mail links and in-page anchors alone', () => {
  const files = new Map([['index.html', '<a href="https://github.com/x/y">gh</a> <a href="mailto:a@b.c">m</a> <a href="#top">top</a>']]);
  assert.deepEqual(brokenLinks(files), []);
});
