import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const HIGHLIGHTS_TS = path.join(ROOT_DIR, 'src', 'constants', 'highlights.ts');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'highlight-thumbs');
const BASE_URL = process.argv[2] || 'http://127.0.0.1:4173/';

fs.mkdirSync(OUT_DIR, { recursive: true });

const highlightsSrc = fs.readFileSync(HIGHLIGHTS_TS, 'utf8');
const pinsSection = highlightsSrc.slice(highlightsSrc.indexOf('export const HIGHLIGHT_PINS'));
const highlightIds = Array.from(pinsSection.matchAll(/id:\s*'([^']+)'/g), (m) => m[1]);

if (highlightIds.length === 0) {
  throw new Error('No highlight IDs found in src/constants/highlights.ts');
}

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-thumbs-'));
const chrome = spawn(
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  [
    '--headless=new',
    '--remote-debugging-port=9240',
    `--user-data-dir=${userDataDir}`,
    '--window-size=1440,900',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ],
  { stdio: 'ignore' }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDevTools() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch('http://127.0.0.1:9240/json');
      const pages = await res.json();
      const page = pages.find((p) => p.type === 'page');
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(250);
  }
  throw new Error('Chrome DevTools failed to start');
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.openPromise = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  async send(method, params = {}) {
    await this.openPromise;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', {
      expression: expr,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(JSON.stringify(res.exceptionDetails));
    }
    return res.result?.value;
  }
  close() {
    this.ws.close();
  }
}

async function waitFor(fn, timeoutMs = 45000, label = 'condition') {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = await fn();
    if (val) return val;
    await sleep(350);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

let cdp;
try {
  const wsUrl = await waitForDevTools();
  cdp = new CDP(wsUrl);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  for (const id of highlightIds) {
    const url = `${BASE_URL}?highlight=${encodeURIComponent(id)}`;
    await cdp.send('Page.navigate', { url });

    await waitFor(
      async () =>
        cdp.eval(`(() => {
          const txt = document.body.innerText || '';
          if (/Downloading|Streaming|Loading shared/.test(txt)) return false;
          return /\\d+×\\d+ px/.test(txt);
        })()`),
      45000,
      `render ${id}`
    );

    // Clear AOI box / outlines so thumbnail shows clean satellite imagery
    await cdp.eval(`(() => {
      const aoiBtn = document.querySelector('button[aria-label="AOI Tool"]');
      if (aoiBtn && aoiBtn.getAttribute('title') === 'Clear AOI box') {
        aoiBtn.click();
      }
    })()`);

    await sleep(1100);

    const clip = await cdp.eval(`(() => {
      const c = document.querySelector('canvas.maplibregl-canvas');
      if (!c) return null;
      const r = c.getBoundingClientRect();
      const size = Math.min(440, r.width * 0.6, r.height * 0.65);
      return {
        x: Math.round(r.left + (r.width - size) / 2),
        y: Math.round(r.top + (r.height - size) / 2),
        width: Math.round(size),
        height: Math.round(size),
        scale: 0.5,
      };
    })()`);

    if (!clip) throw new Error(`Map canvas missing for ${id}`);

    const shot = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 84,
      clip,
    });
    const outPath = path.join(OUT_DIR, `${id}.jpg`);
    fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
    const bytes = fs.statSync(outPath).size;
    console.log(`Captured ${id}.jpg (${bytes} bytes)`);
  }

  cdp.close();
} finally {
  chrome.kill('SIGKILL');
  await sleep(300);
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch {}
}
