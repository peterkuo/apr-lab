import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fixedHTML } from './history.mjs';
import { offlineHTML } from './offline.mjs';
import { isAllowedPreviewFile } from './preview.mjs';
import { validateDirectoryNames } from './directory-names.mjs';
import { loadProfile } from './test-profile.mjs';

const { messages, detectLanguage } = createRequire(import.meta.url)('../locales.js');
const read = file => readFileSync(file,'utf8').replaceAll('\r\n','\n');

test('R219 test scope is versioned, linked and distinguishes draft from verified coverage', t => {
  const plan = loadProfile(process.cwd());
  assert.ok(!plan.reasons.includes('missing'),'Restore tools/test-profile.json');
  assert.match(read('docs/HANDOFF.md'), /\]\(\.\.\/tools\/test-profile\.json\)/);
  if (plan.status !== 'planned') t.diagnostic('R219 scope pending. Structural verification only. Run test-profile.mjs --require-confirmed before delivery.');
});

test('manual update instructions require a visible update control', () => {
  const page = read('index.html');
  assert.match(page, /id="update"[^>]*hidden[^>]*>[^<]*<\/button>\s*<p data-text="browserUpdates"/);
  assert.match(read('style.css'), /#update\[hidden\]\s*\{\s*display:\s*none/);
  assert.match(page, /id="offline"[\s\S]*?<\/a>\s*<p data-text="downloadHelp"/);
  assert.doesNotMatch(read('offline.html'), /data-text="(?:updates|browserUpdates|downloadHelp)"/);
});

test('18 languages, complete labels and primary language fallback', () => {
  assert.equal(Object.keys(messages).length,18);
  for (const [lang, t] of Object.entries(messages)) {
    assert.equal(detectLanguage([lang]),lang);
    for (const field of Object.keys(messages.en)) assert.ok(t[field]?.trim(),lang+' '+field);
    for (const [,field] of read('index.html').matchAll(/data-text="([^"]+)"/g)) assert.ok(t[field],field);
  }
  assert.equal(detectLanguage(['pl-PL','pt-BR']),'en');
  assert.equal(detectLanguage(['zh-Hant-CN']),'zh-TW');
  assert.equal(detectLanguage(['zh-Hans-HK']),'zh-CN');
  assert.equal(detectLanguage([], 'fr-CA'),'fr');
});

test('one portable file with same version and full license', () => {
  const html = read('offline.html');
  assert.equal(html,offlineHTML(),'Rebuild with node tools/offline.mjs');
  assert.ok(html.includes(read('LICENSE').trimEnd()));
  const release = read('version.js').trim().match(/^const RELEASE = '(v(?:\d{3}|[1-9]\d{3,}))';$/)?.[1];
  assert.ok(release, 'Unrecognized version.js');
  assert.ok(html.includes(read('version.js').trim()));
  // Tag-aware HTML attribute check (R136/R147): ignores JS comments, strings, variable names (src) & Blob a.href = url.
  const homeUrlRe = /^https:\/\/peterkuo\.github\.io\/webApps\/?$/;
  const feedbackUrlRe = /^https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?/;
  const staticHtml = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, m => m.slice(0, m.indexOf('>') + 1))
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
  const badRefs = [];
  for (const m of staticHtml.matchAll(/<([a-zA-Z][\w:-]*)\b([^>]*)>/g)) {
    const tag = m[1].toLowerCase();
    for (const am of m[2].matchAll(/\b(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi)) {
      const val = (am[2] ?? am[3] ?? am[4] ?? '').trim();
      if (!val || val.startsWith('#') || val.startsWith('data:') || val.startsWith('blob:')) continue;
      if (tag === 'a' && am[1].toLowerCase() === 'href' && (homeUrlRe.test(val) || feedbackUrlRe.test(val))) continue;
      badRefs.push(`${tag}[${am[1]}=${val}]`);
    }
  }
  assert.deepEqual(badRefs, [], 'Unexpected external/local href or src in offline.html');
  assert.doesNotMatch(staticHtml, /google-site-verification/i);
  assert.doesNotMatch(html, /goatcounter/i);
  assert.match(html, /id="moreApps" href="https:\/\/peterkuo\.github\.io\/webApps\/" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /id="feedback" href="https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?app=[^"&]+&amp;lang=en"/);
  const indexHtml = read('index.html');
  const fbVerMatch = /https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?[^"'<>]*?(?:\?|&amp;|&)v=(v\d{3,})/.exec(indexHtml);
  if (fbVerMatch) assert.equal(fbVerMatch[1], release, 'feedback ?v= must match version.js (R142)');
  assert.match(indexHtml, /<dialog\b[^>]*aria-labelledby="guide"[\s\S]*?id="moreApps"[\s\S]*?<\/dialog>/);
  assert.doesNotMatch(indexHtml.replace(/<dialog\b[\s\S]*?<\/dialog>/, ''), /id="moreApps"|https:\/\/peterkuo\.github\.io\/webApps\//);
  assert.doesNotMatch(read('style.css'),/@import\b|url\(/i);
  assert.match(indexHtml, /href="\.\/offline.html" download=/);
});

test('keyboard shortcuts trigger the download link', () => {
  let keydown, calls = 0;
  runInNewContext(read('download.js'), {document:{
    addEventListener(type,fn) { if (type==='keydown') keydown=fn; },
    getElementById(id) { assert.equal(id,'offline');return {click(){calls++;}}; }
  }});
  for (const [ctrlKey,metaKey] of [[false,true],[true,false],[false,false]]) {
    keydown({ctrlKey,metaKey,key:'s',cancelable:true,preventDefault(){}});
  }
  assert.equal(calls,2);
});

test('cache and home screen assets are local', () => {
  const files = new Set();
  const self = {registration:{scope:'https://example.org/project/'},addEventListener(){}};
  runInNewContext(read('sw.js')+'\nfor (const f of files) seen.add(f);',
    { self, seen:files, importScripts(){}, RELEASE:'test' });
  for (const f of files) assert.ok(f.startsWith('./') && existsSync(f), f);
  for (const [,url] of read('index.html').matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) assert.ok(files.has(url),url);
  const manifest=JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.scope,'./');
  assert.equal(manifest.start_url,'./');
  for (const icon of manifest.icons) assert.ok(files.has(icon.src), icon.src);
});

test('Help distinguishes browser and installed updates from fixed offline files', () => {
  const page = read('index.html');
  const file = read('offline.html');
  assert.match(page, /id="update".*data-text="checkUpdate"/);
  assert.match(page, /id="update"[\s\S]*?data-text="browserUpdates"[\s\S]*?id="offline"[\s\S]*?data-text="downloadHelp"/);
  assert.match(file, /data-text="fixedVersion"/);
  assert.doesNotMatch(file, /data-text="updates"|serviceWorker|location\.reload|id="offline"|id="update"|\bfetch\(/);
  for (const t of Object.values(messages)) {
    for (const key of ['checking','latest','updated','updateFailed','checkUpdate']) assert.ok(t[key]?.trim());
    assert.ok(t.updates.includes(t.checkUpdate) && t.downloadHelp.includes('HTML'));
    assert.ok(t.updates && t.browserUpdates && t.updates !== t.browserUpdates && t.fixedVersion.includes('HTML'));
  }
  assert.equal(messages['zh-TW'].checkUpdate,'檢查更新並安裝');
  assert.match(page, /<dialog\b(?:(?!<\/dialog>)[\s\S])*id="update"/);
  assert.match(messages['zh-TW'].fixedVersion, /即使連網也不會自動更新/);
});

test('a download keeps the blank HTML for the displayed release', async () => {
  const file = read('offline.html');
  for (const match of [true,false]) {
    const link = {href:'./offline.html'};
    const urls = [];
    runInNewContext(read('version.js')+'\n'+read('download.js'), {
      document:{getElementById:()=>link,addEventListener(){}},
      installedMode:true, window:{caches:{}}, navigator:{serviceWorker:{ready:Promise.resolve({scope:'https://example.org/app/'})}},
      caches:{match:async (url, options) => {
        assert.equal(options.cacheName, 'webapp:https://example.org/app/:manual');
        return new Response(match ? file : file.replace(read('version.js').trim(), "const RELEASE = 'other';"));
      }},
      URL:{createObjectURL(blob) { urls.push(blob); return 'blob:snapshot'; }}
    });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(link.href, match ? 'blob:snapshot' : './offline.html');
    if (match) assert.equal(await urls[0].text(), file);
  }
});

test('opening and worker replacement keep the installed release until a manual request', async () => {
  const events = {}, calls = [], replies = [];
  let online = 2, installed = 2;
  const version = n => new Response("const RELEASE = 'v00" + n + "';");
  const cache = {
    match:async () => version(installed),
    addAll:async requests => {
      calls.push('install');
      assert.ok(requests.length > 5);
      if (online === 4) throw Error('incomplete download');
      installed = online;
    }
  };
  const self = {registration:{scope:'https://example.org/app/'},
    addEventListener(type, fn) { events[type] = fn; }, skipWaiting(){}, clients:{claim(){}}};
  runInNewContext(read('sw.js'), {self, Request:class {},
    caches:{open:async () => cache, keys:async () => ['webapp:https://example.org/other/:manual']},
    fetch:async url => { calls.push(url); return version(online); }});
  let ready;
  const event = {waitUntil(p) { ready = p; }, ports:[{postMessage:n => replies.push(n)}]};
  for (const stage of ['install','activate']) {
    events[stage](event);
    await ready;
  }
  assert.deepEqual(calls, []);
  for (online of [2,3,4]) {
    events.message({...event, data:'check-and-update'});
    await ready;
  }
  assert.deepEqual(calls,['./version.js','./version.js','install','./version.js','install']);
  assert.deepEqual(replies,[2,3,null]);
  assert.equal(installed,3);
});

test('only a click checks for updates and work in progress prevents a reload', async () => {
  for (const [guard,expected] of [[undefined,0],[()=>true,1],[()=>false,0],[()=>{throw Error('busy')},0]]) {
    let checks = 0, reloads = 0;
    const hint = {dataset:{text:"browserUpdates"}};
    const elements = {update:{}, updateStatus:{dataset:{}}, language:{addEventListener(){}}};
    const document = {documentElement:{lang:'en'}, visibilityState:'visible',
      getElementById:id => elements[id], querySelector:q => q==='[data-text="browserUpdates"]' ? hint : q==='dialog' ? {open:true} : null};
    const active = {postMessage(message,[port]) {
      assert.equal(message,'check-and-update');
      checks++;
      port.postMessage(10);
    }};
    const navigator = {standalone:true,serviceWorker:{controller:active,register:async () => ({}), ready:Promise.resolve({active})}};
    runInNewContext(read('site.js'), {document, navigator, messages, RELEASE:'v009', webAppCanReload:guard,
      matchLanguage:() => null, URLSearchParams, MessageChannel, setTimeout, clearTimeout,
      location:{protocol:'https:', search:'', reload:() => reloads++}});
    assert.equal(hint.dataset.text,'updates');
    assert.equal(hint.textContent,messages.en.updates);
    assert.equal(checks,0);
    await elements.update.onclick();
    assert.equal(checks,1);
    assert.equal(reloads,expected);
    assert.equal(elements.updateStatus.textContent,messages.en.updated);
  }
});

test('reserve extra space below the top inset', () => {
  assert.match(read('index.html'), /viewport-fit=cover/);
  const css = read('style.css');
  assert.match(css, /calc\(env\(safe-area-inset-top,\s*0px\) \+ var\(--top-gap\)\)/);
  assert.match(css, /--top-gap:\s*[1-9]\d*px/);
});

test('localized public directory names', t => {
  const names = JSON.parse(read('tools/directory-names.json'));
  assert.deepEqual(Object.keys(names).sort(), Object.keys(messages).sort());
  if (Object.values(names).every(name => name === '')) {
    return t.skip('Starter only. Fill all 18 names in tools/directory-names.json before publishing.');
  }
  validateDirectoryNames(names);
});

test('browser launches advance independently from installed windows, including offline retries',async()=>{
  const scope='https://example.org/app/';
  const events={}, state={manual:1,browser:1};
  let online=2, checks=0, broken=false;
  const version = n => new Response("const RELEASE = 'v00" + n + "';");
  const mode = key => key.split(':').at(-1);
  const caches = {
    open: async key=>({
      match:async()=>version(state[mode(key)]),
      addAll:async()=>{if(broken)throw Error('offline');state[mode(key)]=online;}
    }),
    match:async(file,{cacheName})=>new Response('<head></head><script src="./app.js"></script>'+state[mode(cacheName)])
  };
  const self={registration:{scope},addEventListener(k,fn){events[k]=fn;}};
  runInNewContext(read('sw.js'),{self,caches,Request:class {}, Response,URL,setTimeout,clearTimeout,
    fetch:async()=>{checks++;return version(online);}});
  async function open(search){
    let result;
    events.fetch({request:{url:scope+search,mode:'navigate',method:'GET'},respondWith(p){result=p;}});
    return (await result).text();
  }
  assert.match(await open('?lang=ja'),/navigator.standalone/);
  assert.match(await open('?__launch=installed'),/__assets=installed.*1$/);
  assert.equal(checks,0);
  assert.match(await open('?__launch=browser'),/__assets=browser.*2$/);
  assert.equal(checks,1);
  online=3;broken=true;
  assert.match(await open('?__launch=browser'),/__assets=browser.*2$/);
  assert.equal(checks,2);
  broken=false;
  assert.match(await open('?__launch=installed'),/__assets=installed.*1$/);
  assert.equal(checks,2);
  assert.match(await open('?__launch=browser'),/__assets=browser.*3$/);
  assert.deepEqual(state,{manual:1,browser:3});
});

test('one public GoatCounter visit, isolated from private URLs and offline use', () => {
  const entry = 'https://peterkuo.github.io/apr-lab/';
  const code = read('site.js').split('// Count public page visits only.')[1].split('// End page count.')[0];
  function simulate(url, online = true, frame = false) {
    const hits = [], handlers = new Set();
    const document = {
      visibilityState: 'hidden', title: 'private',
      addEventListener: (_, fn) => handlers.add(fn),
      removeEventListener: (_, fn) => handlers.delete(fn)
    };
    const self = {};
    runInNewContext(code.slice(code.indexOf('\n')), {
      location:new URL(url), navigator:{onLine:online}, window:{self,top:frame ? {} : self},
      document, fetch:(u,options) => { hits.push([new URL(u),options]); return Promise.reject(Error('blocked')); }
    });
    assert.equal(hits.length,0);
    document.visibilityState = 'visible';
    for (let i=0; i<2; i++) for (const fn of handlers) fn();
    return hits;
  }
  for (const suffix of ['?lang=ja&room=private#private','index.html']) {
    const hits = simulate(entry+suffix);
    assert.equal(hits.length,1);
    const [[u,options]] = hits;
    assert.equal(u.origin+u.pathname,'https://taione.goatcounter.com/count');
    assert.deepEqual([...u.searchParams.keys()],['p','t','rnd']);
    assert.equal(u.searchParams.get('p'),'/apr-lab/');
    assert.equal(u.searchParams.get('t'),'apr-lab');
    assert.equal(options.credentials,'omit');
    assert.equal(options.referrerPolicy,'origin');
  }
  for (const addr of ['file:///apr-lab/index.html','http://localhost/apr-lab/',
    'https://example.org/apr-lab/',entry+'other.html',entry+'offline.html',entry+'nested/']) {
    assert.equal(simulate(addr).length,0);
  }
  assert.equal(simulate(entry,false).length,0);
  assert.equal(simulate(entry,true,true).length,0);
});

test('history stays on demand, separate from offline files and automatic upgrades', () => {
  const page = read('index.html'), worker = read('sw.js');
  assert.match(page, /<dialog\b[^>]*aria-labelledby="guide"[\s\S]*?id="versions"[\s\S]*?<\/dialog>/);
  assert.match(page,/src="\.\/versions\.js"/);
  assert.ok(worker.includes("'./versions.js'"));
  assert.doesNotMatch(worker,/\.\/history\//);
  assert.doesNotMatch(read('offline.html'),/id="versions"|\.\/history\/|src="\.\/versions\.js"/);
  for (const t of Object.values(messages)) {
    for (const key of ['pastTitle','pastCurrent','pastHint','openPast','savePast','pastAll',
        'pastLoading','pastEmpty','pastUnavailable']) assert.ok(t[key]?.trim(),key);
  }
});

test('archive index is complete, newest first, with isolated, fixed, licensed copies', () => {
  const rows = JSON.parse(read('history/index.json'));
  const blocked = JSON.parse(read('tools/blocked-versions.json'));
  assert.ok(Array.isArray(rows) && Array.isArray(blocked));
  const files = ['index.json'];
  let previous = Infinity;
  for (const version of blocked) assert.match(version,/^v\d{3,}$/);
  for (const {version,date,commit} of rows) {
    assert.match(version,/^v\d{3,}$/);
    assert.ok(!blocked.includes(version),version+' is blocked');
    assert.match(date,/^\d{4}-\d{2}-\d{2}$/);
    assert.match(commit,/^[0-9a-f]{40}$/);
    const number = Number(version.slice(1));
    assert.ok(number>0 && number<previous);
    previous = number;
    const file = version+'.html';
    files.push(file);
    const html = read('history/'+file);
    assert.ok(html.includes("const RELEASE = '"+version+"';"));
    assert.match(html,/Content-Security-Policy.*default-src 'none'/);
    assert.match(html,/MIT License/);
    assert.doesNotMatch(html,/serviceWorker|goatcounter|sessionStorage|\bfetch\s*\(/i);
    for (const call of html.matchAll(/(?:localStorage\.\w+|indexedDB\.open)\((.*)/g)) {
      assert.ok(call[1].startsWith("'archive:apr-lab:"+version+":' + "),file);
    }
  }
  assert.deepEqual(readdirSync('history').sort(),files.sort());
});

test('archive builder refuses networked, unlicensed or unsupported storage copies', () => {
  const html = read('offline.html'), license = read('LICENSE');
  const version = html.match(/const RELEASE = '(v\d+)';/)[1];
  assert.match(fixedHTML(html,version,license),/Content-Security-Policy/);
  assert.throws(()=>fixedHTML(html.replace('</body>','<script>fetch(url)</script></body>'),version,license));
  assert.throws(()=>fixedHTML(html,version,''));
  assert.throws(()=>fixedHTML(html.replace('</body>','<script>localStorage.clear()</script></body>'),version,license));
});

test('preview server allows every local asset referenced by index.html and sw.js', () => {
  const files = new Set();
  const self = {registration:{scope:'https://example.org/project/'},addEventListener(){}};
  runInNewContext(read('sw.js')+'\nfor (const f of files) seen.add(f);',
    { self, seen:files, importScripts(){}, RELEASE:'test' });
  for (const [,url] of read('index.html').matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) files.add(url);
  for (const tag of read('index.html').replace(/<!--[\s\S]*?-->/g,'').matchAll(/<script\b[^>]*>/gi)) {
    const src = /\ssrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(tag[0]);
    if (!src) continue;
    const url = src[1] || src[2] || src[3];
    if (/^(?:https?:|data:|\/\/)/i.test(url)) continue;
    const rel = decodeURIComponent(url.split(/[?#]/)[0]).replace(/^\.\//,'');
    assert.ok(isAllowedPreviewFile(rel) && existsSync(rel), 'Missing or blocked local script: ' + rel);
  }
  for (const f of files) {
    if (f === './') continue;
    const rel = f.split(/[?#]/)[0].replace(/^\.\//, '');
    assert.ok(isAllowedPreviewFile(rel), 'preview.mjs must allow ' + rel);
  }
});

test('qr.js helper must be called directly instead of QrEncode.encodeQR', () => {
  if (!existsSync('qr.js')) return;
  const targets = ['index.html', ...readdirSync('.').filter(f => f.endsWith('.js') && f !== 'qr.js')];
  for (const file of targets) {
    assert.doesNotMatch(read(file), /\bQrEncode\.encodeQR\b/, file + ' must call QrEncode(url, ...) directly');
  }
});

test('interactive controls with ids in index.html are wired in scripts', () => {
  const html = read('index.html');
  const scripts = readdirSync('.').filter(f => f.endsWith('.js') && f !== 'sw.js').map(read).join('\n');
  const dialogFormCloseIds = new Set(
    [...html.matchAll(/<form[^>]*method="dialog"[^>]*>[\s\S]*?<\/form>/gi)]
      .flatMap(m => [...m[0].matchAll(/<button\b[^>]*\bid="([^"]+)"/gi)].map(b => b[1]))
  );
  for (const [, tag, id] of html.matchAll(/<(button|select|input)\b[^>]*\bid="([^"]+)"/gi)) {
    if (dialogFormCloseIds.has(id)) continue;
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wired = new RegExp(`(['"\`#])${escaped}\\b`).test(scripts);
    assert.ok(wired, `Orphan <${tag} id="${id}"> in index.html is never referenced by any script`);
  }
});

test('domain math: all 8 independent Oracles match AprLabCalc adapter & BigInt engine identically', () => {
  const AprLabCalc = createRequire(import.meta.url)('../calc.js');
  const oracleDoc = JSON.parse(read('tools/oracles/index.json'));
  assert.ok(oracleDoc.cases.length >= 7, 'Expected at least 7 independent Oracles');

  for (const oc of oracleDoc.cases) {
    const strict = AprLabCalc.evaluateStrictRaw(oc.input);
    assert.equal(strict.ok, true, `Oracle ${oc.id} failed strict evaluation: ${strict.error}`);
    const out = strict.evalRes.snapshot.outputs;
    for (const [k, expected] of Object.entries(oc.expected)) {
      const actual = typeof out[k] === 'bigint' ? out[k].toString() : out[k];
      assert.deepEqual(actual, expected, `Oracle ${oc.id} mismatch on ${k}`);
    }
    const proj = AprLabCalc.projectAprFromStrict(strict);
    assert.equal(proj.ok, true);
  }
});

test('domain closed-form & NPV sign-bracket proof at solved monthly IRR across all positive-cost Oracles', () => {
  const AprLabCalc = createRequire(import.meta.url)('../calc.js');
  const CK = createRequire(import.meta.url)('../calc-kit.js');
  const oracleDoc = JSON.parse(read('tools/oracles/index.json'));
  const SCALE = 10n ** 18n;

  // 1-month exact closed-form check: NetProceeds = 1000, Payment_1 = 1020 -> r_m = 2.00% -> APR = 24.00%, EAR = (1.02)^12 - 1 = 26.82%
  const oneMonth = AprLabCalc.calculateAprLab({
    scenarioMode: 'zeroInstallment',
    loanPrincipal: '1020',
    termMonths: '1',
    forfeitedCashDiscount: '20',
    installmentHandlingFee: '0',
    monthlyFee: '0'
  });
  assert.equal(oneMonth.ok, true);
  assert.equal(oneMonth.netProceedsCents, 100000);
  assert.equal(oneMonth.regPaymentCents, 102000);
  assert.equal(oneMonth.monthlyRateMicroPct, 20000);
  assert.equal(oneMonth.trueAprBps, 2400);
  assert.equal(oneMonth.trueEarBps, 2682);
  assert.equal(AprLabCalc.evaluateExactScheduleBorrowerNpv(oneMonth.config, 2n * (10n ** 16n)), 0n);

  // NPV Sign-Bracket Proof across all Oracles: NPV_borrower(r_low) <= 0 <= NPV_borrower(r_high) within ±1 micro-pct (±0.0001% monthly)
  for (const oc of oracleDoc.cases) {
    const proj = AprLabCalc.calculateAprLab(oc.input);
    assert.equal(proj.ok, true);
    if (proj.totalCostCents === 0) {
      assert.equal(proj.trueAprBps, 0);
      assert.equal(proj.trueEarBps, 0);
      assert.equal(AprLabCalc.evaluateExactScheduleBorrowerNpv(proj.config, 0n), 0n);
      continue;
    }
    // trueAprMicroPct is 12 * r_m * 10^6 -> r_m * 10^18 = trueAprMicroPct * 10^12 / 12
    // Bracket within ±1 micro-basis-point (±10^-7 = 0.00001% monthly = 10^11 in 10^18 scale!)
    const rCenter = CK.divRoundBigInt(BigInt(proj.trueAprMicroPct) * (10n ** 12n), 12n, 'HALF_EVEN');
    const tol = 10n ** 11n; // 1 micro-basis-point (10^-7)
    const rLow = rCenter > tol ? rCenter - tol : 0n;
    const rHigh = rCenter + tol;
    const npvLow = AprLabCalc.evaluateExactScheduleBorrowerNpv(proj.config, rLow);
    const npvHigh = AprLabCalc.evaluateExactScheduleBorrowerNpv(proj.config, rHigh);
    assert.ok(npvLow <= 0n, `Oracle ${oc.id}: expected NPV(r_low) <= 0, got ${npvLow}`);
    assert.ok(npvHigh >= 0n, `Oracle ${oc.id}: expected NPV(r_high) >= 0, got ${npvHigh}`);
  }
});

test('domain cross-field retraction & non-persistence when upfrontFee or forfeitedDiscount >= loanPrincipal', () => {
  const AprLabCalc = createRequire(import.meta.url)('../calc.js');
  const CK = createRequire(import.meta.url)('../calc-kit.js');

  const stateSchema = CK.createStrictStateSchema({
    scenarioMode: { type: 'enum', options: [...AprLabCalc.SCENARIO_MODES], default: 'feeLoan' },
    currencySymbol: { type: 'enum', options: [...AprLabCalc.CURRENCY_OPTIONS], default: '$', optionalInV1: true },
    loanPrincipal: { type: 'int', min: 100, max: 100000000, default: 10000, v2String: true },
    statedRateBps: { type: 'int', min: 0, max: 6000, default: 600, v2String: false },
    termMonths: { type: 'int', min: 1, max: 360, default: 24, v2String: false },
    upfrontFee: { type: 'int', min: 0, max: 50000000, default: 400, v2String: true },
    forfeitedCashDiscount: { type: 'int', min: 0, max: 50000000, default: 500, v2String: true, optionalInV1: true },
    installmentHandlingFee: { type: 'int', min: 0, max: 50000000, default: 0, v2String: true, optionalInV1: true },
    monthlyFee: { type: 'int', min: 0, max: 1000000, default: 10, v2String: true }
  }, {
    normalizeState: AprLabCalc.normalizeStateRuntime,
    crossCheck: AprLabCalc.isValidCrossFieldConfig
  });

  // Fee loan boundary: 9999 valid, 10000 & 10500 strictly retracted and refused by storage controller
  const validEdge = AprLabCalc.calculateAprLab({ scenarioMode: 'feeLoan', loanPrincipal: '10000', upfrontFee: '9999' });
  assert.equal(validEdge.ok, true);
  assert.equal(validEdge.netProceedsCents, 100);
  assert.equal(validEdge.earDisplayCapped, true);

  for (const badState of [
    { ...stateSchema.defaultRuntime, scenarioMode: 'feeLoan', loanPrincipal: 10000, upfrontFee: 10000 },
    { ...stateSchema.defaultRuntime, scenarioMode: 'feeLoan', loanPrincipal: 10000, upfrontFee: 12000 },
    { ...stateSchema.defaultRuntime, scenarioMode: 'zeroInstallment', loanPrincipal: 5000, forfeitedCashDiscount: 4500, installmentHandlingFee: 500 }
  ]) {
    assert.equal(AprLabCalc.isValidCrossFieldConfig(badState), false);
    assert.equal(stateSchema.isValidRuntime(badState), false);
    const evalBad = AprLabCalc.evaluateStrictRaw(badState);
    assert.equal(evalBad.ok, false);

    // Prove createRevisionSafeStorage refuses to persist invalid cross-field state
    const mem = new Map();
    const storage = CK.createRevisionSafeStorage({
      appId: 'apr-lab',
      defaultState: stateSchema.defaultV2,
      validateV2: stateSchema.isValidV2,
      transformV1ToV2: stateSchema.transformV1ToV2,
      projectV2ToV1: stateSchema.projectV2ToV1,
      adapter: {
        get: k => (mem.has(k) ? mem.get(k) : null),
        set: (k, v) => { mem.set(k, v); return true; },
        remove: k => { mem.delete(k); return true; }
      }
    });
    const saveRes = storage.save(stateSchema.runtimeToV2(badState));
    assert.equal(saveRes.saved, false);
    assert.equal(mem.has('apr-lab.state.v2'), false);
  }
});

test('domain input hygiene: comma/dot rate equivalence, malformed separator rejection & scenario hash tamper defense', () => {
  const AprLabCalc = createRequire(import.meta.url)('../calc.js');
  const dotRate = AprLabCalc.calculateAprLab({ statedRatePct: '7.25' });
  const commaRate = AprLabCalc.calculateAprLab({ statedRatePct: '7,25' });
  assert.equal(dotRate.ok, true);
  assert.equal(commaRate.ok, true);
  assert.equal(dotRate.trueAprBps, commaRate.trueAprBps);
  assert.equal(dotRate.trueEarBps, commaRate.trueEarBps);

  // Reject hundred-fold separator inflation traps & excess decimals
  for (const [field, badVal] of [
    ['loanPrincipal', '10,000'],
    ['loanPrincipal', '10000.50'],
    ['loanPrincipal', '10000,50'],
    ['loanPrincipal', '1,2,3'],
    ['upfrontFee', '400,50'],
    ['statedRatePct', '6.125'],
    ['statedRatePct', '60.01'],
    ['termMonths', '24.5'],
    ['termMonths', '0']
  ]) {
    const check = AprLabCalc.evaluateStrictRaw({ [field]: badVal });
    assert.equal(check.ok, false, `Expected ${field}="${badVal}" to be rejected`);
  }

  // Scenario hash round-trip & tamper rejection
  const cleanSt = AprLabCalc.normalizeStateRuntime({ ...AprLabCalc.PRESET_SCENARIOS.zeroCashOff, currencySymbol: '€' });
  const hash = AprLabCalc.encodeScenarioHash(cleanSt);
  assert.ok(hash.startsWith('#s='));
  assert.deepEqual(AprLabCalc.parseScenarioHash(hash), cleanSt);
  assert.equal(AprLabCalc.parseScenarioHash('#s=bad|payload'), null);
  // Tampering discount >= stickerPrice in hash must be rejected
  const tamperedHash = AprLabCalc.encodeScenarioHash({ ...cleanSt, forfeitedCashDiscount: 10000 });
  assert.equal(AprLabCalc.parseScenarioHash(tamperedHash), null);

  // Zero-fee minor-unit rounding drift case (100 / 360m / 40.00%) reflects non-zero hiddenMarkupBps
  const driftLoan = AprLabCalc.calculateAprLab({
    scenarioMode: 'feeLoan',
    loanPrincipal: '100',
    statedRatePct: '40.00',
    termMonths: '360',
    upfrontFee: '0',
    monthlyFee: '0'
  });
  assert.equal(driftLoan.ok, true);
  assert.equal(driftLoan.totalFeesAndDiscountCents, 0);
  assert.notEqual(driftLoan.hiddenMarkupBps, 0);

  // UI formatting & single-month audit display hygiene checks in app.js
  const appSrc = read('app.js');
  assert.match(appSrc, /res\.totalFeesAndDiscountCents === 0 && res\.hiddenMarkupBps === 0/);
  assert.match(appSrc, /t\.insightRoundingDriftFmt/);
  assert.match(appSrc, /if \(res\.periodsActual === 1\) \{\s*el\('auditRegPayOut'\)\.textContent = '—';/);
  assert.match(appSrc, /const mag = Math\.round\(Math\.abs\(n\) \* \(10 \*\* decimals\)\);\s*const neg = n < 0 && mag > 0 \? '−' : '';/);
});
