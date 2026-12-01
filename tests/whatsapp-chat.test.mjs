import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const WA_URL = 'https://wa.me/447398554584?text=Hi%20Posfin%2C%20I%20have%20an%20enquiry';
const LINE = 'WhatsApp: +44 7398 554584';

describe('WhatsApp chat', () => {
  test('short links redirect to the enquiry chat with a 302', () => {
    const config = JSON.parse(read('vercel.json'));
    for (const source of ['/whatsapp', '/wa']) {
      const redirect = config.redirects.find((item) => item.source === source);
      assert.ok(redirect, source);
      assert.equal(redirect.destination, WA_URL);
      assert.equal(redirect.statusCode, 302);
      assert.notEqual(redirect.permanent, true);
    }
  });

  test('public pages load the button script once and publish the contact line', () => {
    const skip = /^(staff|admin|engine|smartlink|components)(\/|$)/;
    const noLine = new Set(['fact-find.html', 'fr/fact-find.html', 'kpc/index.html']);
    const chat = '<script src="/whatsapp-chat.js" defer></script>';
    const pixel = '<script src="/meta-pixel.js" defer></script>';
    const files = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name === '_next' || name === '.git' || name === 'smartlink' || name === 'portal') continue;
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (name.endsWith('.html')) files.push(path);
      }
    };
    walk(new URL('.', root).pathname);
    assert.ok(files.length > 10);
    for (const path of files) {
      const rel = relative(new URL('.', root).pathname, path);
      const html = readFileSync(path, 'utf8');
      const publicPage = !skip.test(rel) && html.includes(pixel);
      const count = html.split(chat).length - 1;
      assert.equal(count, publicPage ? 1 : 0, rel);
      assert.equal(html.includes('<div <p class="posfin-whatsapp-line"'), false, rel);
      const footerAt = html.toLowerCase().lastIndexOf('<footer');
      const footerEnd = footerAt >= 0 ? html.toLowerCase().indexOf('</footer>', footerAt) : -1;
      const footer = footerAt >= 0 && footerEnd > footerAt ? html.slice(footerAt, footerEnd) : '';
      if (publicPage && footer && !noLine.has(rel)) assert.ok(footer.includes(`href="/whatsapp"`) && footer.includes(LINE), rel);
      if (noLine.has(rel)) assert.equal(html.includes(`href="/whatsapp"`), false, rel);
    }
    assert.match(read('complaints.html'), /Phone: 07365 587773<\/p><p><a href="\/whatsapp">WhatsApp: \+44 7398 554584<\/a><\/p>/);
    const source = read('whatsapp-chat.js');
    assert.match(source, /#01BAB5/);
    assert.match(source, /Chat on WhatsApp/);
    assert.match(source, new RegExp(WA_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(source, /trackContact/);
    assert.match(source, /\/fact-find/);
    assert.match(source, /staff/);
  });

  test('the button is absent on fact-find, staff and the other brand, and tracks Contact when consent allows', () => {
    assert.equal(runChat({ path: '/staff/cockpit' }).mounted, false);
    assert.equal(runChat({ path: '/fact-find' }).mounted, false);
    assert.equal(runChat({ path: '/fact-find-demo' }).mounted, false);
    assert.equal(runChat({ path: '/f/alex/token' }).mounted, false);
    assert.equal(runChat({ path: '/fr/fact-find' }).mounted, false);
    assert.equal(runChat({ path: '/api/lead' }).mounted, false);
    assert.equal(runChat({ path: '/kpc' }).mounted, false);
    assert.equal(runChat({ path: '/', page: 'fact-find' }).mounted, false);

    const home = runChat({ path: '/' });
    assert.equal(home.mounted, true);
    assert.equal(home.button.href, WA_URL);
    assert.equal(home.button.target, '_blank');
    assert.equal(home.button.rel, 'noopener noreferrer');
    assert.match(home.button.innerHTML, /Chat on WhatsApp/);
    const tracked = [];
    home.window.PosfinMeta = { trackContact: (params) => tracked.push(params) };
    home.button.listeners.click();
    assert.equal(tracked.length, 1);
    assert.equal(tracked[0].content_name, 'WhatsApp');
    assert.equal(tracked[0].content_category, 'contact');

    const complaints = runChat({ path: '/complaints' });
    assert.equal(complaints.mounted, true);
    const product = runChat({ path: '/speed-loan' });
    assert.equal(product.mounted, true);
  });
});

function runChat({ path = '/', page = null } = {}) {
  const elements = [];
  const el = (tag) => {
    const node = {
      tag,
      id: '',
      className: '',
      href: '',
      target: '',
      rel: '',
      textContent: '',
      innerHTML: '',
      style: {},
      children: [],
      attrs: {},
      listeners: {},
      setAttribute(name, value) { this.attrs[name] = value; },
      getAttribute(name) { return this.attrs[name] || null; },
      addEventListener(name, fn) { this.listeners[name] = fn; },
      appendChild(child) { this.children.push(child); return child; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      closest() { return null; },
      matches() { return false; },
      getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
    };
    elements.push(node);
    return node;
  };
  const head = el('head');
  const body = el('body');
  let mounted = false;
  const realAppend = body.appendChild.bind(body);
  body.appendChild = (child) => {
    mounted = true;
    return realAppend(child);
  };
  const document = {
    readyState: 'complete',
    documentElement: { getAttribute: (name) => (name === 'data-posfin-page' ? page : null) },
    head,
    body,
    createElement: (tag) => el(tag),
    getElementById: (id) => elements.find((node) => node.id === id) || null,
    querySelectorAll: () => [],
    addEventListener() {},
  };
  const sandbox = {
    document,
    location: { pathname: path },
    window: null,
  };
  sandbox.window = {
    document,
    location: sandbox.location,
    addEventListener() {},
    setTimeout(fn) { return 1; },
  };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(read('whatsapp-chat.js'), sandbox);
  return {
    mounted,
    window: sandbox.window,
    button: elements.find((node) => node.id === 'posfin-whatsapp-chat') || null,
  };
}
