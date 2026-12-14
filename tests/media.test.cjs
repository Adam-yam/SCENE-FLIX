const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
function between(start, end) {
  const from = html.indexOf(start);
  assert(from >= 0, start);
  const to = html.indexOf(end, from);
  assert(to > from, end);
  return html.slice(from, to);
}

(async () => {
  const widths = new Map();
  class FakeImage {
    set src(url) {
      this._src = url;
      setImmediate(() => {
        this.naturalWidth = widths.get(url) ?? 480;
        this.onload && this.onload();
      });
    }
    get src() { return this._src; }
  }
  const context = { Image: FakeImage, setTimeout, clearTimeout, encodeURIComponent };
  vm.createContext(context);
  vm.runInContext(between('      const THUMBNAIL_QUALITIES', '      const _shortsThumbSizes'), context);
  const vid = 'aaaaaaaaaaa';
  const webp = q => `https://i.ytimg.com/vi_webp/${vid}/${q}.webp`;
  const jpg = q => `https://img.youtube.com/vi/${vid}/${q}.jpg`;
  function makeImage(src, srcset = true) {
    const attributes = new Map(srcset ? [['srcset', 'x'], ['sizes', 'y']] : []);
    return {
      src, currentSrc: '', naturalWidth: 480, dataset: {}, style: { visibility: 'hidden' },
      hasAttribute: name => attributes.has(name),
      removeAttribute: name => attributes.delete(name),
      attributes
    };
  }

  const good = makeImage(webp('hqdefault'));
  good.currentSrc = webp('hqdefault');
  await context._thumbnailLoaded(good);
  assert.equal(good.src, webp('hqdefault'));
  assert.equal(good.dataset.thumbGood, webp('hqdefault'));
  assert.equal(good.style.visibility, '');

  widths.set(webp('sddefault'), 120);
  const img = makeImage(webp('sddefault'));
  img.currentSrc = webp('sddefault');
  await context._thumbnailLoaded(img);
  assert.equal(img.src, jpg('sddefault'));
  assert.equal(img.attributes.size, 0);

  img.currentSrc = '';
  img.naturalWidth = 120;
  await context._thumbnailLoaded(img);
  assert.equal(img.src, jpg('hqdefault'));
  await context._thumbnailLoaded(img);
  assert.equal(img.src, jpg('mqdefault'));
  await context._thumbnailLoaded(img);
  assert.equal(img.src, vm.runInContext('THUMBNAIL_PLACEHOLDER', context));

  const errored = makeImage(webp('sddefault'));
  errored.currentSrc = webp('sddefault');
  context._thumbnailFallback(errored);
  assert.equal(errored.src, jpg('sddefault'));
  errored.currentSrc = '';
  context._thumbnailFallback(errored);
  assert.equal(errored.src, jpg('hqdefault'));

  const thumbs = vm.runInNewContext(
    between('      function _videoThumbAttributes(vid) {', '      const THUMBNAIL_QUALITIES') + '_videoThumbAttributes',
    { _saveData: () => false, encodeURIComponent, window: { matchMedia: () => ({ matches: true }) } }
  );
  const attributes = thumbs(vid);
  assert(attributes.includes(`src="${webp('hqdefault')}"`));
  assert(!/\.jpg/.test(attributes));
  assert(attributes.includes('480w') && attributes.includes('1280w'));

  console.log('PASS: webp thumbnail fallback ladder');
})().catch(error => { console.error(error); process.exitCode = 1; });
