// Generates one real HTML file per route (site/index.html, site/<route>/index.html) from content/.
// The pages carry their full text, so they work without JS and on any static host; main.js then turns
// link clicks into camera flights and swaps #panel. Run by `npm run dev` / `npm run build`.
// Optional: `node scripts/build-pages.mjs --github` refreshes content/github.cache.json from the GitHub API.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const C = f => path.join(root, 'content', f);
async function json(f) {
  const text = await readFile(C(f), 'utf8');
  try { return JSON.parse(text); } catch (e) {
    const at = /position (\d+)/.exec(e.message) ?? /,\s*[\]}]/.exec(text), pos = at ? (at.index !== undefined && !at[1] ? at.index : +at[1]) : -1;
    const line = pos >= 0 ? text.slice(0, pos).split('\n').length : null;
    console.error(`content/${f}${line ? `, line ${line}` : ''}: ${e.message}\n(often a missing or extra comma, or a missing quote)`);
    process.exit(1);
  }
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

if (process.argv.includes('--github')) {
  const r = await fetch('https://api.github.com/users/balthazarschmitt/repos?per_page=100', { headers: { 'User-Agent': 'site-build' } });
  if (r.ok) {
    const all = await r.json();
    const keep = all.filter(x => !x.fork).map(({ name, description, language, html_url, homepage, stargazers_count, pushed_at, topics }) =>
      ({ name, description, language, html_url, homepage, stargazers_count, pushed_at, topics }));
    await writeFile(C('github.cache.json'), JSON.stringify(keep));
    console.log(`github: ${keep.length} repos cached`);
  } else console.warn(`github: ${r.status}, keeping the cache`);
}

const site = await json('site.json');
const exp = await json('experience.json');
const projects = await json('projects.json');
const gh = await json('github.cache.json').catch(() => []);
const music = await json('music.json');
const photos = await json('photos.built.json');
const bio = (await readFile(C('bio.md'), 'utf8')).replace(/<!--[\s\S]*?-->/g, '').trim();

const ROUTES = [
  { id: 'bio', title: 'bio', body: 'earth' },
  { id: 'experience', title: 'experience', body: 'jupiter' },
  { id: 'projects', title: 'projects', body: 'mars' },
  { id: 'photography', title: 'photography', body: 'moon' },
  { id: 'music', title: 'music', body: 'saturn' },
  { id: 'contact', title: 'contact', body: 'voyager 1' },
];

let B = './';   // relative prefix to the site root from the page being written
const para = md => md.split(/\n\s*\n/).map(p => `<p>${esc(p.trim()).replace(/\n/g, ' ')}</p>`).join('\n');
const ext = (href, label, cls = '') => `<a href="${esc(href)}" target="_blank" rel="noopener"${cls ? ` class="${cls}"` : ''}>${esc(label)}</a>`;
const head = (t, body) => `<header class="ph"><p class="where" aria-hidden="true">${esc(body)}</p><h1>${esc(t)}</h1></header>`;

function entries(list) {
  return list.map(e => `<li class="job">
  <div class="jt"><span class="org">${esc(e.org)}</span><span class="when">${esc(e.when)}</span></div>
  <div class="role">${esc(e.role)}${e.where ? `<span class="dim">, ${esc(e.where)}</span>` : ''}</div>
  ${e.notes?.length ? `<ul class="notes">${e.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
</li>`).join('\n');
}

const PANELS = {
  home: () => `<div class="hero">
  <nav class="hero-menu" aria-label="pages"><ul>${ROUTES.map(x => `<li><a href="${B}${x.id}/" data-route="${x.id}">${x.title}</a></li>`).join('')}</ul></nav>
  <h1 class="name">${esc(site.name)}</h1>
  <p class="tag">${esc(site.tagline)}</p>
  <p class="today dim">the planets are where they really are today. drag to look around.</p>
</div>`,

  bio: () => `${head('bio', 'earth')}<div class="prose">${para(bio)}</div>
<p class="links">${site.links.map(l => ext(l.href, l.label)).join(' ')}</p>`,

  experience: () => `${head('experience', 'jupiter')}
${Object.entries(exp).map(([name, list]) => `<h2>${esc(name)}</h2>${name === 'skills'
    ? `<dl class="skills">${list.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`
    : `<ul class="jobs">${entries(list)}</ul>`}`).join('\n')}`,

  projects: () => `${head('projects', 'mars')}<ul class="projects">${projects.map(p => {
    const r = gh.find(x => x.name === p.repo);
    const links = [r && ext(r.html_url, 'code'), p.live && ext(p.live, 'live')].filter(Boolean).join(' ');
    return `<li class="proj"><div class="jt"><span class="org">${esc(p.title)}</span><span class="when">${esc(p.kind)}</span></div>
  <p>${esc(p.text || r?.description || '')}</p>${links ? `<p class="links">${links}</p>` : ''}</li>`;
  }).join('\n')}</ul>
<p class="links">${ext('https://github.com/balthazarschmitt', 'all repositories')}</p>`,

  photography: () => `${head('photography', 'the moon')}
<ul class="photos">${photos.map((p, i) => `<li><a href="${B}${p.large}" class="ph-a" data-i="${i}" data-w="${p.w}" data-h="${p.h}" style="--c:${p.color};aspect-ratio:${p.w}/${p.h}">
  <img src="${B}${p.small}" alt="${esc(p.alt)}" width="${p.w}" height="${p.h}" loading="lazy" decoding="async"></a></li>`).join('\n')}</ul>`,

  music: () => `${head('music', 'saturn')}<p class="dim">${esc(music.note)}</p>
<pre class="spectrum" aria-hidden="true"></pre>
<ol class="tracks">${music.tracks.map((t, i) => `<li><button class="track" data-i="${i}"${t.src ? ` data-src="${esc(t.src)}"` : ' disabled'}>
  <span class="tn">${String(i + 1).padStart(2, '0')}</span><span class="tt">${esc(t.title)}</span><span class="tl">${t.src ? esc(t.length) : 'soon'}</span></button></li>`).join('\n')}</ol>`,

  contact: () => `${head('contact', 'voyager 1')}
<p>voyager 1 is <span data-voy="au">about 173</span> au from the sun, the farthest thing people have built.
a message sent now would take <span data-voy="light">about a day</span> to reach it.</p>
<form class="tx" onsubmit="return false" aria-describedby="tx-off">
  <label>name<input name="name" autocomplete="name"></label>
  <label>your email<input name="email" type="email" autocomplete="email"></label>
  <label>message<textarea name="message" rows="5"></textarea></label>
  <button type="submit" disabled>send</button>
  <p id="tx-off" class="dim">this form isn't connected yet. for now, find me on ${site.links.map(l => ext(l.href, l.label)).join(' or ')}.</p>
</form>`,
};

const CREDITS = `planet maps: <a href="https://www.solarsystemscope.com/textures/" target="_blank" rel="noopener">solar system scope</a> (cc by 4.0), usgs / nasa / jpl.
stars: yale bright star catalogue. orbits: jpl. type: jetbrains mono (ofl).`;

function page(id) {
  const r = ROUTES.find(x => x.id === id), title = r ? `${r.title} · ${site.name}` : site.name;
  const base = id === 'home' ? './' : '../'; B = base;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(site.name)}: ${esc(site.tagline)}">
<meta name="theme-color" content="#0f0c0b" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#fff5ef" media="(prefers-color-scheme: light)">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Ccircle cx='8' cy='8' r='5' fill='%23007a68'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/src/style.css">
</head>
<body data-route="${id}">
<canvas id="sky" aria-hidden="true"></canvas>
<a class="skip" href="#panel">skip to content</a>
<nav class="menu" aria-label="main">
  <a href="${base}" class="home" data-route="home">${esc(site.name)}</a>
  <ul>${ROUTES.map(x => `<li><a href="${base}${x.id}/" data-route="${x.id}"${x.id === id ? ' aria-current="page"' : ''}>${x.title}</a></li>`).join('')}</ul>
  <button class="roam-btn" type="button" aria-pressed="false">free roam</button>
</nav>
<main id="panel" class="panel panel-${id}" tabindex="-1">
${PANELS[id]()}
</main>
<footer class="credits"><details><summary>credits</summary><p>${CREDITS}</p></details></footer>
<div class="roam-ui" hidden>
  <p class="roam-hint">drag to turn, pinch or scroll to zoom, tap a body to follow it</p>
  <div class="roam-keys" role="toolbar" aria-label="free roam">
    <button type="button" data-act="slower" aria-label="slower">−</button>
    <button type="button" data-act="today">today</button>
    <button type="button" data-act="faster" aria-label="faster">+</button>
    <button type="button" data-act="orbit" aria-pressed="false">orbit</button>
    <button type="button" data-act="exit">exit</button>
  </div>
</div>
<dialog class="viewer" aria-label="photo">
  <img alt=""><p class="vcap"></p>
  <button type="button" class="vprev" aria-label="previous photo">‹</button>
  <button type="button" class="vnext" aria-label="next photo">›</button>
  <button type="button" class="vclose" aria-label="close">×</button>
</dialog>
<script type="module" src="/src/main.js"></script>
</body>
</html>
`;
}

const siteDir = path.join(root, 'site');
await writeFile(path.join(siteDir, 'index.html'), page('home'));
for (const r of ROUTES) {
  await mkdir(path.join(siteDir, r.id), { recursive: true });
  await writeFile(path.join(siteDir, r.id, 'index.html'), page(r.id));
}
console.log(`pages: home + ${ROUTES.map(r => r.id).join(', ')}`);
