// Builds the documentation site (GitHub Pages) from site/ into dist/site.
// Plain files in, plain files out: no framework, no dependencies, nothing loaded from other servers.
//   site/layout.html        shared page frame
//   site/pages/*.html       page bodies, each starting with a comment: title, description
//   site/assets/*           stylesheet and script, copied as they are
// Download links name the latest released version (highest vX.Y.Z git tag), not the version in
// package.json, which may be ahead of the last release. Override with SITE_VERSION.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { parsePage, renderPage, latestReleaseVersion, brokenLinks } from './site-lib.mjs';

const OUT = 'dist/site';
const NAV = [
  { slug: 'index', label: 'Overview' },
  { slug: 'how-it-works', label: 'How it works' },
  { slug: 'install', label: 'Install' },
  { slug: 'limits', label: 'Limits and privacy' },
];

function releasedVersion() {
  if (process.env.SITE_VERSION) return process.env.SITE_VERSION;
  const fallback = JSON.parse(readFileSync('package.json', 'utf8')).version;
  try {
    const tags = execFileSync('git', ['tag', '--list', 'v*'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\n');
    return latestReleaseVersion(tags, fallback);
  } catch {
    return fallback;
  }
}

const version = releasedVersion();
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Refusing odd version string: ${version}`);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/assets`, { recursive: true });

const layout = readFileSync('site/layout.html', 'utf8');
const files = new Map();
for (const { slug } of NAV) {
  const page = parsePage(readFileSync(`site/pages/${slug}.html`, 'utf8'));
  files.set(`${slug}.html`, renderPage({ layout, page, slug, nav: NAV, vars: { VERSION: version } }));
}
const extra = readdirSync('site/pages').filter((f) => f.endsWith('.html') && !NAV.some((n) => `${n.slug}.html` === f));
if (extra.length) throw new Error(`Pages missing from the navigation: ${extra.join(', ')}`);

cpSync('site/assets', `${OUT}/assets`, { recursive: true });
cpSync('docs/images/popup.png', `${OUT}/assets/popup.png`);
cpSync('docs/images/dashboard.png', `${OUT}/assets/dashboard.png`);
cpSync('src/icons/icon-32.png', `${OUT}/assets/icon-32.png`);
cpSync('src/icons/icon-48.png', `${OUT}/assets/icon-48.png`);
for (const f of readdirSync(`${OUT}/assets`)) files.set(`assets/${f}`, '');

const broken = brokenLinks(files);
if (broken.length) throw new Error(`Broken links:\n${broken.map((b) => `  ${b.from} → ${b.href}`).join('\n')}`);

for (const [path, html] of files) if (path.endsWith('.html')) writeFileSync(`${OUT}/${path}`, html);
writeFileSync(`${OUT}/.nojekyll`, '');
console.log(`built ${OUT} (${NAV.length} pages, release ${version})`);
