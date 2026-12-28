/**
 * KidSafe TV — Bộ Kiểm thử Tự động E2E + Chaos/Stress Test 3 Thiết bị Thật
 *
 * Kiến trúc:
 * - Thiết bị 1 (TV — Màn hình Xiaomi 27" DISPLAY5): Chrome CDP port 9223 -> /tv
 * - Thiết bị 2 (Phụ huynh #1 — Xiaomi Mi 9T ec134612, cùng Wi-Fi): Android Chrome CDP port 9222 -> /parent
 * - Thiết bị 3 (Phụ huynh #2 — Samsung Note20 Ultra R5CN707CKVL, khác Wi-Fi): Android Chrome CDP port 9224 -> /parent
 *
 * Chạy:
 *   node scripts/e2e-dual-device-test.mjs --round=round1 --out="C:\path\to\scratch\round1" [--cleanup]
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [k, ...rest] = arg.replace(/^--/, '').split('=');
    return [k, rest.length ? rest.join('=') : 'true'];
  }),
);

const ROUND = args.round || 'round1';
const OUT_DIR = path.resolve(args.out || path.join(process.cwd(), '.tmp-qa', ROUND));
const DO_CLEANUP = args.cleanup !== 'false';
const BASE_URL = (args.url || process.env.KIDSAFE_TEST_URL || 'http://localhost:5173').replace(/\/+$/, '');
const MEDIA_URL = (args.mediaUrl || process.env.KIDSAFE_MEDIA_URL || '').replace(/\/+$/, '');
const MI9T_SERIAL = args.phone1 || process.env.KIDSAFE_PHONE1_SERIAL || '';
const NOTE20_SERIAL = args.phone2 || process.env.KIDSAFE_PHONE2_SERIAL || '';

fs.mkdirSync(OUT_DIR, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ============================================================================
// Minimal zero-dependency Chrome DevTools Protocol (CDP) Client (Node 24 WS)
// ============================================================================
class CdpClient {
  constructor(name, port, wsUrl) {
    this.name = name;
    this.port = port;
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.failedRequests = [];
    this.ws = null;
  }

  static async connect(name, port, urlHint) {
    const res = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = await res.json();
    const pages = targets.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    let target =
      pages.find((t) => urlHint && t.url && t.url.includes(urlHint)) ||
      pages.find((t) => t.url && !t.url.startsWith('devtools://')) ||
      pages[0];
    if (!target) {
      throw new Error(`[${name}] Không tìm thấy tab trình duyệt trên CDP port ${port}`);
    }
    const client = new CdpClient(name, port, target.webSocketDebuggerUrl);
    await client.open();
    return client;
  }

  async open() {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (err) => reject(err));
      ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
          else res(msg.result);
          return;
        }
        this.onEvent(msg);
      });
    });

    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    await this.send('Network.setCacheDisabled', { cacheDisabled: true }).catch(() => undefined);
    await this.send('Log.enable').catch(() => undefined);
  }

  onEvent(msg) {
    const { method, params } = msg;
    if (method === 'Runtime.exceptionThrown') {
      const ex = params?.exceptionDetails;
      const text =
        ex?.exception?.description || ex?.text || 'Unknown runtime exception';
      this.pageErrors.push({ ts: Date.now(), text });
    } else if (method === 'Runtime.consoleAPICalled' && params?.type === 'error') {
      const text = (params.args || [])
        .map((a) => a.value ?? a.description ?? '')
        .join(' ');
      this.consoleErrors.push({ ts: Date.now(), text });
    } else if (method === 'Log.entryAdded' && params?.entry?.level === 'error') {
      this.consoleErrors.push({
        ts: Date.now(),
        text: `${params.entry.source}: ${params.entry.text}`,
      });
    } else if (method === 'Network.responseReceived') {
      const status = params?.response?.status ?? 0;
      const url = params?.response?.url ?? '';
      if (status >= 400 && !url.includes('favicon')) {
        this.failedRequests.push({ ts: Date.now(), status, url });
      }
    }
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`[${this.name}] CDP timeout: ${method}`));
        }
      }, 20000);
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res?.exceptionDetails) {
      throw new Error(
        `[${this.name}] JS eval error: ${
          res.exceptionDetails.exception?.description || res.exceptionDetails.text
        }`,
      );
    }
    return res?.result?.value;
  }

  async goto(url) {
    await this.send('Page.navigate', { url });
    await this.waitFor(() => this.eval('document.readyState === "complete"'), 15000);
    await sleep(600);
  }

  async reload() {
    await this.send('Page.reload', { ignoreCache: true });
    await this.waitFor(() => this.eval('document.readyState === "complete"'), 15000);
    await sleep(800);
  }

  async pressKey(key, code, keyCode) {
    const def = {
      ArrowUp: ['ArrowUp', 38],
      ArrowDown: ['ArrowDown', 40],
      ArrowLeft: ['ArrowLeft', 37],
      ArrowRight: ['ArrowRight', 39],
      Enter: ['Enter', 13],
      Escape: ['Escape', 27],
      Backspace: ['Backspace', 8],
      F2: ['F2', 113],
      F3: ['F3', 114],
    };
    const [resolvedCode, resolvedKeyCode] = def[key] || [
      code || (/^[0-9]$/.test(key) ? `Digit${key}` : key),
      keyCode || (/^[0-9]$/.test(key) ? 48 + Number(key) : 0),
    ];

    await this.send('Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key,
      code: resolvedCode,
      windowsVirtualKeyCode: resolvedKeyCode,
      nativeVirtualKeyCode: resolvedKeyCode,
    });
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code: resolvedCode,
      windowsVirtualKeyCode: resolvedKeyCode,
      nativeVirtualKeyCode: resolvedKeyCode,
    });
  }

  async screenshot(fileName) {
    try {
      const res = await Promise.race([
        this.send('Page.captureScreenshot', { format: 'png' }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('screenshot timeout')), 7000)),
      ]);
      const full = path.join(OUT_DIR, fileName);
      fs.writeFileSync(full, Buffer.from(res.data, 'base64'));
      return full;
    } catch (err) {
      console.log(`[${this.name}] Screenshot skipped (${fileName}): ${err.message}`);
      return null;
    }
  }

  async waitFor(predicateFn, timeoutMs = 12000, pollMs = 250) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        const val = await predicateFn();
        if (val) return val;
      } catch {
        // retry
      }
      await sleep(pollMs);
    }
    return null;
  }

  close() {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
  }
}

// ============================================================================
// Helper UI interactions for React controlled inputs & button clicks on phones
// ============================================================================
async function reactSetInput(client, selector, value) {
  return client.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.focus();
    const proto = el.tagName === 'TEXTAREA'
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, ${JSON.stringify(value)});
    else el.value = ${JSON.stringify(value)};
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return el.value;
  })()`);
}

async function clickButtonByText(client, textSubstring) {
  return client.eval(`(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const match = btns.find(b => !b.disabled && (b.innerText || '').toLowerCase().includes(${JSON.stringify(
      textSubstring.toLowerCase(),
    )}));
    if (!match) return null;
    match.scrollIntoView({ block: 'center' });
    match.click();
    return (match.innerText || '').trim().slice(0, 60);
  })()`);
}

function adbScreencap(serial, fileName) {
  try {
    const buf = execFileSync('adb', ['-s', serial, 'exec-out', 'screencap', '-p'], {
      maxBuffer: 25 * 1024 * 1024,
    });
    const full = path.join(OUT_DIR, fileName);
    fs.writeFileSync(full, buf);
    return full;
  } catch {
    return null;
  }
}

// ============================================================================
// Test Result Collector
// ============================================================================
const results = [];
const bugsFound = [];
const latencies = [];

function record(id, group, name, passed, detail, severityIfFail = 'P1') {
  results.push({ id, group, name, passed, detail });
  const icon = passed ? 'PASS' : `FAIL(${severityIfFail})`;
  console.log(`[${icon}] ${id} - ${name}: ${detail}`);
  if (!passed) {
    bugsFound.push({ id, severity: severityIfFail, name, detail });
  }
}

// Đọc Supabase env cục bộ để dọn sạch bản ghi hộ gia đình Test ở cuối phiên
function readLocalSupabaseEnv() {
  try {
    const envPath = path.resolve('apps/web/.env');
    const raw = fs.readFileSync(envPath, 'utf-8');
    const map = {};
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) map[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
    return {
      url: (map.VITE_SUPABASE_URL || '').replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, ''),
      anonKey: map.VITE_SUPABASE_ANON_KEY || '',
    };
  } catch {
    return { url: '', anonKey: '' };
  }
}

async function deleteTestHousehold(householdId) {
  const { url, anonKey } = readLocalSupabaseEnv();
  if (!url || !anonKey || !householdId) return false;
  const headers = {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
  };
  const r = await fetch(
    `${url}/rest/v1/households?id=eq.${encodeURIComponent(householdId)}`,
    { method: 'DELETE', headers },
  );
  return r.ok;
}

// ============================================================================
// MAIN TEST EXECUTION
// ============================================================================
async function main() {
  console.log(`=== KIDSAFE TV LIVE 3-DEVICE E2E & CHAOS TEST (${ROUND}) ===`);
  console.log(`Output dir: ${OUT_DIR}`);

  const tv = await CdpClient.connect('TV-Xiaomi27', 9223, 't-limited');
  const mi9t = await CdpClient.connect('Parent-Mi9T', 9222, 't-limited');
  const note20 = await CdpClient.connect('Parent-Note20', 9224, '');

  // Đảm bảo cửa sổ Chrome TV nằm trọn trên màn hình rời Xiaomi 27" (DISPLAY5: X=-303, Y=-1440, 2560x1440)
  try {
    const winInfo = await tv.send('Browser.getWindowForTarget');
    if (winInfo?.windowId) {
      await tv.send('Browser.setWindowBounds', {
        windowId: winInfo.windowId,
        bounds: { left: -303, top: -1440, width: 2560, height: 1440, windowState: 'normal' },
      });
      await sleep(300);
      await tv.send('Browser.setWindowBounds', {
        windowId: winInfo.windowId,
        bounds: { windowState: 'fullscreen' },
      });
      await sleep(400);
    }
  } catch (e) {
    console.log('Note: Browser.setWindowBounds skipped:', e.message);
  }

  let testHouseholdId = null;
  let pairingCode = null;

  try {
    // ------------------------------------------------------------------------
    // NHÓM A: KHỞI TẠO, GHÉP ĐÔI, PIN SAI, BỀN VỮNG PHIÊN & ĐA PHỤ HUYNH CHÉO MẠNG
    // ------------------------------------------------------------------------
    await tv.eval('localStorage.clear(); sessionStorage.clear();');
    await tv.goto(`${BASE_URL}/tv`);

    const pairingInfo = await tv.waitFor(async () => {
      return tv.eval(`(() => {
        const txt = document.body.innerText || '';
        const m = txt.match(/(\\d{3})\\s*[-\\s]\\s*(\\d{3})/);
        const svg = document.querySelector('svg');
        const hasQr = Boolean(svg && txt.includes('Quét mã QR'));
        if (!m) return null;
        return { code: m[1] + m[2], hasQr };
      })()`);
    }, 15000);

    pairingCode = pairingInfo?.code || null;
    record(
      'A1',
      'A',
      'Khởi tạo TvPairing (Mã 6 số + QR)',
      Boolean(pairingCode && pairingInfo?.hasQr),
      pairingCode ? `Mã ghép đôi: ${pairingCode}, QR SVG hiển thị tốt` : 'Không sinh được mã ghép đôi',
      'P0',
    );
    await tv.screenshot('01_tv_pairing.png');

    // Mở /parent?pair=<CODE> trên Xiaomi Mi 9T (Wi-Fi cùng mạng 192.168.1.44)
    await mi9t.eval('localStorage.clear(); sessionStorage.clear();');
    await mi9t.goto(`${BASE_URL}/parent?pair=${pairingCode}`);

    const prefilledCode = await mi9t.waitFor(
      () => mi9t.eval(`document.querySelector('input')?.value || ''`),
      10000,
    );
    const digitsOnly = String(prefilledCode || '').replace(/\D/g, '');
    record(
      'A2',
      'A',
      'Mi 9T mở ?pair=<CODE> tự điền mã 6 số',
      digitsOnly === pairingCode,
      `Giá trị ô nhập trên Mi 9T: "${prefilledCode}"`,
      'P1',
    );

    // Thử nhập PIN sai 9999 trên Mi 9T
    await reactSetInput(mi9t, 'input[type="password"], input[maxlength="4"]', '9999');
    await sleep(200);
    await clickButtonByText(mi9t, 'Kết nối');
    const badPinMsg = await mi9t.waitFor(
      () =>
        mi9t.eval(`(() => {
          const t = (document.body.innerText || '').toLowerCase();
          return t.includes('pin') && (t.includes('chưa chính xác') || t.includes('không đúng') || t.includes('sai'))
            ? (document.body.innerText || '').match(/[^\\n]*PIN[^\\n]*/i)?.[0]
            : null;
        })()`),
      6000,
    );
    record(
      'A3',
      'A',
      'Mi 9T từ chối mã PIN sai (9999)',
      Boolean(badPinMsg),
      badPinMsg ? `Báo lỗi chuẩn: "${badPinMsg}"` : 'Không báo lỗi khi nhập PIN sai',
      'P0',
    );

    // Nhập PIN đúng 1234 trên Mi 9T -> đo độ trễ TV tự vào TvHome
    await reactSetInput(mi9t, 'input[type="password"], input[maxlength="4"]', '1234');
    await sleep(200);
    const tLoginStart = Date.now();
    await clickButtonByText(mi9t, 'Kết nối');

    const mi9tLoggedIn = await mi9t.waitFor(
      () => mi9t.eval(`(document.body.innerText || '').toLowerCase().includes('thời gian xem hôm nay')`),
      12000,
    );
    // TV auto-transition sau khi parent đăng nhập hoặc kiểm tra nếu cần bấm nút
    const tvEnteredHome = await tv.waitFor(
      () =>
        tv.eval(`(() => {
          const hid = localStorage.getItem('kidsafe_tv_household_id_v1');
          const txt = document.body.innerText || '';
          return (hid && (txt.includes('Thời khóa biểu') || txt.includes('Thư viện'))) ? hid : null;
        })()`),
      10000,
    );
    testHouseholdId =
      tvEnteredHome ||
      (await mi9t.eval(`localStorage.getItem('kidsafe_parent_household_id_v1')`));

    const loginLatency = Date.now() - tLoginStart;
    record(
      'A4',
      'A',
      'Mi 9T đăng nhập PIN 1234 & TV tự đồng bộ vào TvHome',
      Boolean(mi9tLoggedIn && tvEnteredHome),
      `Mi9T=${Boolean(mi9tLoggedIn)}, TVAutoEntered=${Boolean(tvEnteredHome)} (${loginLatency}ms), HID=${testHouseholdId}`,
      'P0',
    );

    if (!tvEnteredHome) {
      await tv.eval(`(() => {
        const b = Array.from(document.querySelectorAll('button')).find(x => (x.innerText || '').includes('Vào màn hình TV ngay'));
        if (b) b.click();
      })()`);
      await sleep(1500);
    }

    await sleep(500);
    await mi9t.screenshot('02_mi9t_dashboard.png');
    adbScreencap(MI9T_SERIAL, '02b_mi9t_real_screen.png');
    await tv.screenshot('03_tv_home_initial.png');

    // A5: Đăng nhập Phụ huynh #2 trên Samsung Note20 Ultra (KHÁC MẠNG WI-FI Stuxnet02 192.168.0.106)
    await note20.goto(`${BASE_URL}/parent?pair=${pairingCode}`);
    await note20.eval('localStorage.clear(); sessionStorage.clear();');
    await note20.goto(`${BASE_URL}/parent?pair=${pairingCode}`);
    await note20.waitFor(() => note20.eval(`Boolean(document.querySelector('input'))`), 10000);
    await reactSetInput(note20, 'input[type="password"], input[maxlength="4"]', '1234');
    await sleep(200);
    await clickButtonByText(note20, 'Kết nối');
    const note20LoggedIn = await note20.waitFor(
      () => note20.eval(`(document.body.innerText || '').toLowerCase().includes('thời gian xem hôm nay')`),
      12000,
    );
    record(
      'A5',
      'A',
      'Note20 Ultra (khác Wi-Fi 192.168.0.106) đăng nhập cùng hộ gia đình',
      Boolean(note20LoggedIn),
      note20LoggedIn ? 'Đồng bộ chéo mạng Wi-Fi thành công' : 'Note20 Ultra không đăng nhập được',
      'P0',
    );
    await note20.screenshot('04_note20_cross_wifi_dashboard.png');
    adbScreencap(NOTE20_SERIAL, '04b_note20_real_screen.png');

    // A6: F5 giữ phiên trên cả TV và Mi 9T
    await tv.reload();
    await mi9t.reload();
    const tvPersisted = await tv.waitFor(
      () => tv.eval(`(document.body.innerText || '').includes('Thời khóa biểu')`),
      10000,
    );
    const mi9tPersisted = await mi9t.waitFor(
      () => mi9t.eval(`(document.body.innerText || '').toLowerCase().includes('thời gian xem hôm nay')`),
      10000,
    );
    record(
      'A6',
      'A',
      'F5 / Reload giữ nguyên phiên trên cả TV & Mi 9T',
      Boolean(tvPersisted && mi9tPersisted),
      `TV=${Boolean(tvPersisted)}, Mi9T=${Boolean(mi9tPersisted)}`,
      'P0',
    );

    // ------------------------------------------------------------------------
    // NHÓM B: ĐIỀU HƯỚNG D-PAD 100% & FOCUS STRESS (XIAOMI 27" 2560x1440)
    // ------------------------------------------------------------------------
    const layoutMetrics = await tv.eval(`(() => ({
      innerW: window.innerWidth,
      innerH: window.innerHeight,
      scrollW: document.documentElement.scrollWidth,
      hasSearchInput: Boolean(document.querySelector('input[type="search"], input[placeholder*="Tìm"], input[placeholder*="Search"]')),
      focusCount: document.querySelectorAll('[data-focus-id]').length,
    }))()`);
    record(
      'B1',
      'B',
      'Bố cục 10-foot Xiaomi 27" không tràn ngang & 0 ô tìm kiếm',
      layoutMetrics.scrollW <= layoutMetrics.innerW + 2 && !layoutMetrics.hasSearchInput,
      `Viewport ${layoutMetrics.innerW}x${layoutMetrics.innerH}, scrollW=${layoutMetrics.scrollW}, searchInput=${layoutMetrics.hasSearchInput}, focusables=${layoutMetrics.focusCount}`,
      'P1',
    );

    // B2: Spam 40 phím D-Pad nhanh trên TvHome -> không bao giờ mất focus
    const spamKeys = ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowDown'];
    let nullFocusHits = 0;
    const seenFocusIds = new Set();
    for (let i = 0; i < 40; i++) {
      await tv.pressKey(spamKeys[i % spamKeys.length]);
      await sleep(35);
      const fid = await tv.eval(`document.querySelector('.ring-yellow-400')?.getAttribute('data-focus-id') || null`);
      if (!fid) nullFocusHits++;
      else seenFocusIds.add(fid);
    }
    record(
      'B2',
      'B',
      'Stress Spam 40 phím D-Pad liên tục không mất focus',
      nullFocusHits === 0 && seenFocusIds.size >= 3,
      `nullFocusHits=${nullFocusHits}, đi qua ${seenFocusIds.size} phần tử focus khác nhau`,
      'P1',
    );

    // B3: Khôi phục đúng vị trí Focus sau khi đóng SoftWarnOverlay (F2)
    const beforeWarnFocus = await tv.eval(
      `document.querySelector('.ring-yellow-400')?.getAttribute('data-focus-id') || null`,
    );
    await tv.pressKey('F2');
    const softWarnShown = await tv.waitFor(
      () => tv.eval(`(document.body.innerText || '').includes('Xem ít thôi')`),
      4000,
    );
    await tv.screenshot('05_tv_soft_warn.png');
    await tv.pressKey('Enter');
    await sleep(350);
    const afterWarnFocus = await tv.eval(
      `document.querySelector('.ring-yellow-400')?.getAttribute('data-focus-id') || null`,
    );
    record(
      'B3',
      'B',
      'Mở SoftWarn (F2), đóng bằng Enter & khôi phục đúng vị trí focus',
      Boolean(softWarnShown) && beforeWarnFocus === afterWarnFocus && Boolean(afterWarnFocus),
      `shown=${Boolean(softWarnShown)}, before="${beforeWarnFocus}", after="${afterWarnFocus}"`,
      'P1',
    );

    // ------------------------------------------------------------------------
    // NHÓM C: KÊNH YOUTUBE WHITELIST, CHỐNG SHORTS, PLAYER & LITTLE FOX
    // ------------------------------------------------------------------------
    await clickButtonByText(mi9t, 'Kênh');
    await sleep(500);

    // C1a: Dán link rác -> báo lỗi thân thiện
    await reactSetInput(mi9t, '#youtube-channel-url', 'https://example.com/not-youtube');
    await sleep(250);
    await clickButtonByText(mi9t, 'Tìm & Thêm vào Whitelist');
    const badUrlErr = await mi9t.waitFor(
      () => mi9t.eval(`(document.body.innerText || '').toLowerCase().includes('youtube') && Boolean(document.querySelector('.bg-red-600, .text-red-600, .text-red-700'))`),
      6000,
    );
    // Đợi nút submit sẵn sàng trở lại sau khi request lỗi hoàn tất
    await mi9t.waitFor(
      () => mi9t.eval(`!document.querySelector('form button[type="submit"]')?.disabled`),
      5000,
    );

    // C1b: Thêm kênh thật @SuperSimpleSongs từ Mi 9T -> TV nhận Realtime & tải video qua Worker
    await reactSetInput(mi9t, '#youtube-channel-url', 'https://www.youtube.com/@SuperSimpleSongs');
    await sleep(300);
    const tChanStart = Date.now();
    await clickButtonByText(mi9t, 'Tìm & Thêm vào Whitelist');

    const channelAddedOnPhone = await mi9t.waitFor(
      () => mi9t.eval(`(document.body.innerText || '').includes('Super Simple Songs')`),
      15000,
    );
    const videosLoadedOnTv = await tv.waitFor(async () => {
      return tv.eval(`(() => {
        const cards = Array.from(document.querySelectorAll('[data-focus-id^="video-"]'));
        if (cards.length === 0) return null;
        const titles = cards.map(c => (c.innerText || '').trim());
        const hasShorts = titles.some(t => /#shorts/i.test(t));
        return { count: cards.length, hasShorts, firstTitle: titles[0]?.split('\\n')[0] || '' };
      })()`);
    }, 15000);
    const chanLatency = Date.now() - tChanStart;
    if (videosLoadedOnTv) latencies.push({ label: 'AddChannel->TvFeed', ms: chanLatency });

    record(
      'C1',
      'C',
      'Mi 9T thêm kênh @SuperSimpleSongs -> Worker lọc Shorts -> TV tự hiện video',
      Boolean(badUrlErr && channelAddedOnPhone && videosLoadedOnTv && !videosLoadedOnTv.hasShorts),
      `badUrlRejected=${Boolean(badUrlErr)}, phoneAdded=${Boolean(channelAddedOnPhone)}, tvVideos=${videosLoadedOnTv?.count ?? 0}, hasShorts=${videosLoadedOnTv?.hasShorts}, ${chanLatency}ms`,
      'P0',
    );
    await tv.screenshot('06_tv_youtube_whitelist.png');
    await mi9t.screenshot('07_mi9t_channels_tab.png');

    // C2: Mở video YouTube bằng D-Pad, kiểm tra iframe khóa chuột, đếm giờ, Pause -> Anti-Rec Overlay
    await tv.eval(`(() => {
      const first = document.querySelector('[data-focus-id^="video-"]');
      if (first) first.click();
    })()`);

    // Chờ YouTube IFrame API tải xong & hết trạng thái "Đang tải video an toàn..."
    await tv.waitFor(
      () =>
        tv.eval(`Boolean(document.querySelector('iframe')) && !(document.body.innerText || '').includes('Đang tải video an toàn')`),
      15000,
    );

    const playerCheck = await tv.eval(`(() => {
      const iframe = document.querySelector('iframe');
      const pe = iframe ? getComputedStyle(iframe).pointerEvents : null;
      const ti = iframe ? iframe.getAttribute('tabindex') : null;
      return { hasIframe: Boolean(iframe), pointerEvents: pe, tabIndex: ti };
    })()`);

    // Nếu trình duyệt vẫn đứng ở nút "Bắt đầu phát" -> nhấn Enter để phát
    const needsPlay = await tv.eval(`(document.body.innerText || '').includes('Bắt đầu phát')`);
    if (needsPlay) {
      await tv.pressKey('Enter');
      await sleep(2000);
    }

    // Chờ bộ đếm giây thực sự tăng >= 2 giây khi video đang phát
    await tv.waitFor(
      () =>
        tv.eval(`(() => {
          const k = 'kidsafe_tv_daily_usage_v1_' + ${JSON.stringify(testHouseholdId)};
          const raw = localStorage.getItem(k);
          return raw && JSON.parse(raw).watchedSeconds >= 2;
        })()`),
      12000,
    );

    // Kiểm tra tên video đang xem đã hiện lên Note20 Ultra (khác Wi-Fi!) hay chưa
    const note20SeesVideo = await note20.waitFor(
      () =>
        note20.eval(`(() => {
          const txt = (document.body.innerText || '').toLowerCase();
          return !txt.includes('bé đang ở màn hình chọn video') && txt.includes('video bé đang xem');
        })()`),
      8000,
    );

    // Bấm Enter tạm dừng -> kiểm tra Anti-Rec Overlay & đếm giờ đứng im
    await tv.pressKey('Enter');
    await sleep(1000);
    const antiRecVisible = await tv.waitFor(
      () =>
        tv.eval(`(() => {
          const t = document.body.innerText || '';
          return t.includes('Xem tiếp') && t.includes('Video tiếp theo') && t.includes('Về danh sách');
        })()`),
      5000,
    );
    await tv.screenshot('08_tv_player_paused_antirec.png');

    const watchedAtPause1 = await tv.eval(`(() => {
      const k = 'kidsafe_tv_daily_usage_v1_' + ${JSON.stringify(testHouseholdId)};
      const raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw).watchedSeconds : -1;
    })()`);
    await sleep(3500);
    const watchedAtPause2 = await tv.eval(`(() => {
      const k = 'kidsafe_tv_daily_usage_v1_' + ${JSON.stringify(testHouseholdId)};
      const raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw).watchedSeconds : -1;
    })()`);

    record(
      'C2',
      'C',
      'YouTube Player khóa iframe, Anti-Rec che kín khi Pause & dừng đếm giờ tuyệt đối',
      Boolean(
        playerCheck.hasIframe &&
          playerCheck.pointerEvents === 'none' &&
          antiRecVisible &&
          watchedAtPause1 > 0 &&
          watchedAtPause1 === watchedAtPause2 &&
          note20SeesVideo,
      ),
      `iframe=${playerCheck.hasIframe}, pe=${playerCheck.pointerEvents}, antiRec=${Boolean(antiRecVisible)}, pauseFreeze=${watchedAtPause1}->${watchedAtPause2}s, note20SeesVideo=${Boolean(note20SeesVideo)}`,
      'P0',
    );

    // Thoát Player về Home bằng nút "Về danh sách" hoặc Escape
    await tv.pressKey('Escape');
    await sleep(700);

    // C3: Kho Little Fox (Media Server live + Library-Only Mode chuyển trực tiếp từ Mi 9T)
    await clickButtonByText(mi9t, 'Cài đặt');
    await sleep(600);
    await reactSetInput(mi9t, 'input[placeholder*="media."]', MEDIA_URL);
    await clickButtonByText(mi9t, 'Kiểm tra kết nối');
    const mediaHealthOk = await mi9t.waitFor(
      () => mi9t.eval(`(document.body.innerText || '').includes('Phát hiện 4 Level') || (document.body.innerText || '').includes('Kết nối thành công')`),
      10000,
    );

    // Bật công tắc "Chỉ cho xem Thư viện" + Lưu cấu hình Thư viện & LAN
    await mi9t.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('button[role="switch"]'));
      const libToggle = btns.find(b => (b.closest('div')?.innerText || '').includes('Chỉ cho xem Thư viện'));
      if (libToggle && libToggle.getAttribute('aria-checked') !== 'true') libToggle.click();
    })()`);
    await sleep(350);
    await clickButtonByText(mi9t, 'Lưu cấu hình Thư viện');

    const tvForcedToLibrary = await tv.waitFor(
      () =>
        tv.eval(`(() => {
          const txt = document.body.innerText || '';
          const hasYtBtn = Boolean(document.querySelector('[data-focus-id="lib-header-youtube"]'));
          return txt.includes('Little Fox') && !hasYtBtn;
        })()`),
      10000,
    );
    await tv.screenshot('09_tv_little_fox_library_only.png');

    // Tắt lại "Chỉ cho xem Thư viện" (đợi nút Lưu hết bận trước khi bấm)
    await mi9t.waitFor(
      () =>
        mi9t.eval(`(() => {
          const b = Array.from(document.querySelectorAll('button')).find(x => (x.innerText || '').includes('Lưu cấu hình Thư viện'));
          return Boolean(b && !b.disabled);
        })()`),
      6000,
    );
    await mi9t.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('button[role="switch"]'));
      const libToggle = btns.find(b => (b.closest('div')?.innerText || '').includes('Chỉ cho xem Thư viện'));
      if (libToggle && libToggle.getAttribute('aria-checked') === 'true') libToggle.click();
    })()`);
    await mi9t.waitFor(
      () =>
        mi9t.eval(`(() => {
          const btns = Array.from(document.querySelectorAll('button[role="switch"]'));
          const libToggle = btns.find(b => (b.closest('div')?.innerText || '').includes('Chỉ cho xem Thư viện'));
          return libToggle?.getAttribute('aria-checked') === 'false';
        })()`),
      4000,
    );
    await clickButtonByText(mi9t, 'Lưu cấu hình Thư viện');
    const ytBtnRestored = await tv.waitFor(
      () => tv.eval(`Boolean(document.querySelector('[data-focus-id="lib-header-youtube"]'))`),
      10000,
    );
    // Quay lại YouTube trên TV
    await tv.eval(`document.querySelector('[data-focus-id="lib-header-youtube"]')?.click()`);
    await sleep(600);

    record(
      'C3',
      'C',
      'Little Fox Media Server health + Bật/Tắt Library-Only Mode Realtime (thư mục trống không crash)',
      Boolean(mediaHealthOk && tvForcedToLibrary && ytBtnRestored),
      `mediaHealth=${Boolean(mediaHealthOk)}, tvLockedToLibraryOnly=${Boolean(tvForcedToLibrary)}, ytRestored=${Boolean(ytBtnRestored)}`,
      'P1',
    );

    // ------------------------------------------------------------------------
    // NHÓM D: REALTIME CHÉO MẠNG (NOTE20 ULTRA 192.168.0.106 <-> TV 192.168.1.23) & CHAOS
    // ------------------------------------------------------------------------
    // D1: Gửi tin nhắn dài tiếng Việt có dấu từ Note20 Ultra (KHÁC WI-FI!)
    const longMsg = 'Bố nhắn từ mạng khác: Nghỉ mắt uống nước đi con ơi, 5 phút nữa ôn bài Toán & Tiếng Anh nhé!';
    await reactSetInput(note20, 'input[placeholder*="Nhập lời nhắn"]', longMsg);
    const tMsgStart = Date.now();
    await clickButtonByText(note20, 'Gửi');
    const tvGotCrossMsg = await tv.waitFor(
      () => tv.eval(`(document.body.innerText || '').includes('Bố nhắn từ mạng khác')`),
      8000,
    );
    const msgLatency = Date.now() - tMsgStart;
    if (tvGotCrossMsg) latencies.push({ label: 'CrossWiFi-Note20->TV-Message', ms: msgLatency });
    await tv.screenshot('10_tv_cross_wifi_message.png');
    record(
      'D1',
      'D',
      'Tin nhắn tiếng Việt từ Note20 Ultra (khác Wi-Fi) -> PC TV Realtime',
      Boolean(tvGotCrossMsg && msgLatency < 4000),
      `received=${Boolean(tvGotCrossMsg)}, latency=${msgLatency}ms`,
      'P0',
    );

    // D2: ĐÁNH THẲNG VÀO BUG B2 (Hết hạn mức + Bấm "Mở khóa màn hình đỏ" từ Note20 Ultra!)
    // Đặt hạn mức 1 phút trên Mi 9T, đẩy watched_seconds = 65s lên DB để kích hoạt khóa limit thật
    const { url: sbUrl, anonKey: sbKey } = readLocalSupabaseEnv();
    await fetch(`${sbUrl}/rest/v1/households?id=eq.${testHouseholdId}`, {
      method: 'PATCH',
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ daily_limit_minutes: 1 }),
    });
    const todayKey = await tv.eval(`(() => {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
      return parts.find(p=>p.type==='year').value + '-' + parts.find(p=>p.type==='month').value + '-' + parts.find(p=>p.type==='day').value;
    })()`);
    await fetch(`${sbUrl}/rest/v1/rpc/increment_watch_time`, {
      method: 'POST',
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_household_id: testHouseholdId,
        p_usage_date: todayKey,
        p_delta_seconds: 65,
        p_video_title: 'Stress Test Limit',
      }),
    });

    const lockedByLimit = await tv.waitFor(
      () => tv.eval(`(document.body.innerText || '').includes('HẾT THỜI GIAN XEM HÔM NAY')`),
      8000,
    );
    await tv.screenshot('11_tv_hard_lock_limit.png');

    // Bấm nút mở khóa từ Note20 Ultra (khi hết giờ nút hiển thị "Mở khóa & cộng +15 phút") -> XÁC NHẬN FIX BUG B2!
    await clickButtonByText(note20, 'Mở khóa');
    const unlockedByRemoteFix = await tv.waitFor(
      () => tv.eval(`!(document.body.innerText || '').includes('Đã xem quá thời gian quy định')`),
      8000,
    );
    await sleep(1200);
    const stayedUnlocked = await tv.eval(
      `!(document.body.innerText || '').includes('Đã xem quá thời gian quy định')`,
    );
    record(
      'D2',
      'D',
      '[Verify Fix B2] Hết hạn mức -> Bấm "Mở khóa" từ Note20 Ultra mở khóa sạch & tự cộng +15p không tự khóa lại',
      Boolean(lockedByLimit && unlockedByRemoteFix && stayedUnlocked),
      `lockedByLimit=${Boolean(lockedByLimit)}, unlocked=${Boolean(unlockedByRemoteFix)}, stayedUnlocked=${Boolean(stayedUnlocked)}`,
      'P1',
    );

    // Sau đó bấm +15 phút từ Mi 9T -> xác nhận tổng hạn mức tăng lên 31 phút (+30p thưởng) đồng bộ trên Note20 Ultra
    await clickButtonByText(mi9t, 'Điều khiển');
    await sleep(500);
    await clickButtonByText(mi9t, '+15 phút');
    const limitOnNote20 = await note20.waitFor(
      () => note20.eval(`(document.body.innerText || '').includes('/ 31 phút') || (document.body.innerText || '').includes('+30p')`),
      8000,
    );
    record(
      'D2b',
      'D',
      'Mi 9T bấm +15 phút -> Note20 Ultra (khác Wi-Fi) đồng bộ tổng hạn mức 31 phút',
      Boolean(limitOnNote20),
      `note20Synced=${Boolean(limitOnNote20)}`,
      'P0',
    );

    // D3: Chaos — SoftWarn (F2) + Khóa TV ngay đồng thời từ Note20 Ultra + Spam 5 tin nhắn + Tắt TV 2 bước
    await tv.pressKey('F2');
    await sleep(400);
    const tLockStart = Date.now();
    await clickButtonByText(note20, 'Khóa TV ngay');
    const redOverBlue = await tv.waitFor(
      () =>
        tv.eval(`(() => {
          const txt = document.body.innerText || '';
          return txt.includes('PHỤ HUYNH ĐÃ KHÓA TỪ ĐIỆN THOẠI') && !txt.includes('Xem ít thôi');
        })()`),
      8000,
    );
    const lockLatency = Date.now() - tLockStart;
    if (redOverBlue) latencies.push({ label: 'CrossWiFi-Note20->TV-LockNow', ms: lockLatency });

    // Mở khóa lại bằng nút Mở khóa từ Note20 Ultra (lúc này chưa hết hạn mức -> phải mở ngon)
    await clickButtonByText(note20, 'Mở khóa màn hình đỏ');
    const unlockedRemote = await tv.waitFor(
      () => tv.eval(`!(document.body.innerText || '').includes('PHỤ HUYNH ĐÃ KHÓA')`),
      8000,
    );

    // Test lệnh Tắt TV (2 bước xác nhận) từ Note20 Ultra -> kiểm tra nút OK/Enter SolarCell trên PowerOffOverlay & hủy bằng mở khóa
    await clickButtonByText(note20, 'Tắt TV');
    await sleep(300);
    await clickButtonByText(note20, 'Bấm lại để tắt');
    const powerOffShown = await tv.waitFor(
      () =>
        tv.eval(`(() => {
          const txt = document.body.innerText || '';
          return txt.includes('Chuẩn bị tắt nguồn TV') || txt.includes('TV đã chuyển sang chế độ tắt');
        })()`),
      6000,
    );
    const powerOffHasEnterBtn = await tv.eval(
      `(document.body.innerText || '').includes('Mở khóa bằng') || (document.body.innerText || '').includes('Hủy tắt')`,
    );
    await tv.screenshot('12_tv_poweroff_countdown.png');
    // Hủy tắt nguồn bằng mở khóa từ Note20 Ultra
    await clickButtonByText(note20, 'Mở khóa');
    const powerOffCancelled = await tv.waitFor(
      () => tv.eval(`!document.querySelector('[role="alertdialog"]')`),
      6000,
    );

    record(
      'D3',
      'D',
      'Chaos: Khóa đỏ đè cảnh báo xanh + Mở khóa remote + Lệnh Tắt TV 2 bước (có nút OK SolarCell) & hủy an toàn',
      Boolean(redOverBlue && unlockedRemote && powerOffShown && powerOffHasEnterBtn && powerOffCancelled),
      `redOverBlue=${Boolean(redOverBlue)} (${lockLatency}ms), unlockedRemote=${Boolean(unlockedRemote)}, powerOffShown=${Boolean(powerOffShown)}, enterBtn=${Boolean(powerOffHasEnterBtn)}, cancelled=${Boolean(powerOffCancelled)}`,
      'P0',
    );

    // D4: Đổi PIN 1234 -> 5678 + Sửa Thời khóa biểu trên Mi 9T -> TV cập nhật Realtime
    await clickButtonByText(mi9t, 'Cài đặt');
    await sleep(600);
    await reactSetInput(mi9t, 'input[placeholder="1234"]', '5678');
    await sleep(250);
    await clickButtonByText(mi9t, 'Lưu cài đặt chung');
    await sleep(1200);

    // Sửa Tên trường trong mục Thời khóa biểu
    await reactSetInput(mi9t, 'input[placeholder*="Tiểu học"]', 'Trường Test KidSafe 27');
    await sleep(250);
    await clickButtonByText(mi9t, 'Lưu Thời khóa biểu');
    await sleep(1200);

    // Mở Thời khóa biểu trên TV và kiểm tra tên trường mới
    await tv.eval(`document.querySelector('[data-focus-id="header-timetable"]')?.click()`);
    const ttUpdated = await tv.waitFor(
      () => tv.eval(`(document.body.innerText || '').includes('Trường Test KidSafe 27')`),
      8000,
    );
    await tv.screenshot('13_tv_timetable_synced.png');
    await tv.pressKey('Escape');
    await sleep(500);

    record(
      'D4',
      'D',
      'Mi 9T đổi PIN (5678) & sửa Thời khóa biểu -> TV đồng bộ tức thì',
      Boolean(ttUpdated),
      `timetableSynced=${Boolean(ttUpdated)}`,
      'P1',
    );

    // ------------------------------------------------------------------------
    // NHÓM E: KHUNG GIỜ CẤM XEM (SĂN LỖI B1) & CHAOS RỚT MẠNG (OFFLINE RECOVERY)
    // ------------------------------------------------------------------------
    // E1 & E2: Bật khung giờ cấm xem trùng giờ hiện tại qua Supabase PATCH (giống SettingsTab)
    const vnHour = Number(
      await tv.eval(
        `new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hour12: false }).format(new Date())`,
      ),
    );
    const startH = String((vnHour + 23) % 24).padStart(2, '0');
    const endH = String((vnHour + 2) % 24).padStart(2, '0');
    await fetch(`${sbUrl}/rest/v1/households?id=eq.${testHouseholdId}`, {
      method: 'PATCH',
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        quiet_hours_enabled: true,
        quiet_start_time: `${startH}:00`,
        quiet_end_time: `${endH}:59`,
        quiet_label: 'Giờ học bài Stress Test',
      }),
    });

    const quietLocked = await tv.waitFor(
      () => tv.eval(`(document.body.innerText || '').includes('KHUNG GIỜ CẤM XEM')`),
      8000,
    );
    await tv.screenshot('14_tv_quiet_hours_lock.png');

    // SĂN LỖI B1: Trong khi đang khóa quiet, kích hoạt 1 cập nhật daily_usage từ server -> xem TV có nháy mở khóa không!
    await tv.eval(`(() => {
      window.__quietFlickerDetected = false;
      const obs = new MutationObserver(() => {
        if (!(document.body.innerText || '').includes('KHUNG GIỜ CẤM XEM')) {
          window.__quietFlickerDetected = true;
        }
      });
      obs.observe(document.body, { childList: true, subtree: true });
      window.__quietObs = obs;
    })()`);
    await fetch(`${sbUrl}/rest/v1/rpc/increment_watch_time`, {
      method: 'POST',
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_household_id: testHouseholdId,
        p_usage_date: todayKey,
        p_delta_seconds: 5,
        p_video_title: 'Late Heartbeat During Quiet',
      }),
    });
    await sleep(2200);
    const quietFlickered = await tv.eval(`(() => {
      window.__quietObs?.disconnect();
      return Boolean(window.__quietFlickerDetected);
    })()`);

    record(
      'E1_E2',
      'E',
      '[Săn lỗi B1] Khung giờ cấm xem tự khóa + không bị nháy mở khi có RPC daily_usage trễ',
      Boolean(quietLocked && !quietFlickered),
      `quietLocked=${Boolean(quietLocked)}, quietFlickered=${Boolean(quietFlickered)} (${quietFlickered ? 'XÁC NHẬN BUG B1: syncUsageFromServer đã nháy gỡ khóa quiet!' : 'OK'})`,
      'P1',
    );

    // Tắt khung giờ cấm xem -> xác nhận TV tự mở khóa lại
    await fetch(`${sbUrl}/rest/v1/households?id=eq.${testHouseholdId}`, {
      method: 'PATCH',
      headers: {
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ quiet_hours_enabled: false }),
    });
    const quietAutoUnlocked = await tv.waitFor(
      () => tv.eval(`!(document.body.innerText || '').includes('KHUNG GIỜ CẤM XEM')`),
      8000,
    );
    record(
      'E2b',
      'E',
      'Tắt Khung giờ cấm xem -> TV tự mở khóa lại tức thì',
      Boolean(quietAutoUnlocked),
      `autoUnlocked=${Boolean(quietAutoUnlocked)}`,
      'P1',
    );

    // E3: Chaos Offline Recovery trên TV
    await tv.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await sleep(4000);
    const aliveWhileOffline = await tv.eval(`(document.body.innerText || '').length > 50`);
    await tv.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    await sleep(4500);
    // Gửi tin nhắn mới từ Note20 Ultra sau khi TV có mạng trở lại
    await reactSetInput(note20, 'input[placeholder*="Nhập lời nhắn"]', 'Kiểm tra nối lại mạng thành công!');
    await sleep(250);
    await clickButtonByText(note20, 'Gửi');
    const realtimeRecovered = await tv.waitFor(
      () => tv.eval(`(document.body.innerText || '').includes('Kiểm tra nối lại mạng thành công!')`),
      10000,
    );
    record(
      'E3',
      'E',
      'Chaos Rớt mạng 4 giây -> TV không crash & Supabase Realtime tự nối lại nhận lệnh',
      Boolean(aliveWhileOffline && realtimeRecovered),
      `aliveOffline=${Boolean(aliveWhileOffline)}, realtimeRecovered=${Boolean(realtimeRecovered)}`,
      'P1',
    );

    // ------------------------------------------------------------------------
    // NHÓM F: BẢO MẬT PIN (SĂN LỖI B3), CHẶN THOÁT & KIỂM TRA LỖI CONSOLE
    // ------------------------------------------------------------------------
    // F1: Nhấn F3 -> nhấn Enter mở PinModal -> kiểm tra không rò số 1 + thử PIN cũ 1234 (phải sai!) + thử PIN mới 5678 + nhấn nhanh OK (săn lỗi B3 cộng đúp +30p!)
    const bonusBeforePin = await tv.eval(`(() => {
      const k = 'kidsafe_tv_daily_usage_v1_' + ${JSON.stringify(testHouseholdId)};
      const raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw).bonusMinutes : 0;
    })()`);

    await tv.pressKey('F3');
    await sleep(400);
    // Nhấn Escape 3 lần trên HardLockOverlay -> phải bị chặn cứng
    await tv.pressKey('Escape');
    await sleep(150);
    await tv.pressKey('Escape');
    await sleep(150);
    const lockBlockedEsc = await tv.eval(`(document.body.innerText || '').includes('bị khóa cứng')`);

    // Nhấn Enter trên HardLockOverlay để mở PinModal -> kiểm tra không rò chữ số đầu tiên
    await tv.pressKey('Enter');
    await sleep(300);
    const pinModalOpened = await tv.waitFor(
      () => tv.eval(`(document.body.innerText || '').includes('Nhập mã PIN Phụ huynh')`),
      4000,
    );
    const initialDotsCount = await tv.eval(
      `(document.body.innerText.match(/●/g) || []).length`,
    );
    await tv.screenshot('15_tv_pin_modal.png');

    // Nhập PIN cũ 1234 -> phải bị từ chối (vì đã đổi thành 5678 ở D4!)
    for (const d of ['1', '2', '3', '4']) {
      await tv.pressKey(d);
      await sleep(80);
    }
    const oldPinRejected = await tv.waitFor(
      () => tv.eval(`(document.body.innerText || '').includes('Mã PIN không đúng')`),
      3000,
    );
    await sleep(750);

    // SĂN LỖI B3: Nhập PIN mới 5678 VÀ lập tức bấm nút OK trong vòng 20ms -> xem có bị cộng đúp +30p không!
    for (const d of ['5', '6', '7', '8']) {
      await tv.pressKey(d);
      await sleep(50);
    }
    await tv.eval(`document.querySelector('[data-focus-id="pin-key-ok"]')?.click()`);
    await sleep(1200);

    const unlockedByNewPin = await tv.eval(
      `!(document.body.innerText || '').includes('Đã xem quá thời gian quy định')`,
    );
    const bonusAfterPin = await tv.eval(`(() => {
      const k = 'kidsafe_tv_daily_usage_v1_' + ${JSON.stringify(testHouseholdId)};
      const raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw).bonusMinutes : 0;
    })()`);
    const bonusDelta = bonusAfterPin - bonusBeforePin;

    record(
      'F1',
      'F',
      '[Săn lỗi B3] Enter mở PinModal không rò số, từ chối PIN cũ 1234, PIN mới 5678 + nhấn đúp OK chỉ cộng đúng +15p',
      Boolean(
        lockBlockedEsc &&
          pinModalOpened &&
          initialDotsCount === 0 &&
          oldPinRejected &&
          unlockedByNewPin &&
          bonusDelta === 15,
      ),
      `escBlocked=${Boolean(lockBlockedEsc)}, bleedDots=${initialDotsCount}, oldPinRejected=${Boolean(oldPinRejected)}, unlocked=${Boolean(unlockedByNewPin)}, bonusDelta=+${bonusDelta}p (${bonusDelta !== 15 ? 'XÁC NHẬN BUG B3: CỘNG ĐÚP!' : 'OK'})`,
      'P1',
    );

    // F2: Bấm Escape ở màn hình chính -> hiện Exit Guard đòi PIN, chọn "Ở lại xem tiếp"
    await tv.pressKey('Escape');
    const exitGuardShown = await tv.waitFor(
      () => tv.eval(`(document.body.innerText || '').includes('Bạn muốn thoát KidSafe TV?')`),
      4000,
    );
    await tv.screenshot('16_tv_exit_guard.png');
    await tv.pressKey('Enter');
    await sleep(400);
    const exitGuardClosed = await tv.eval(
      `!(document.body.innerText || '').includes('Bạn muốn thoát KidSafe TV?')`,
    );
    record(
      'F2',
      'F',
      'Nút Back/Esc ở màn hình chính kích hoạt hộp thoại bảo vệ PIN & quay lại an toàn',
      Boolean(exitGuardShown && exitGuardClosed),
      `exitGuardShown=${Boolean(exitGuardShown)}, closedSafely=${Boolean(exitGuardClosed)}`,
      'P1',
    );

    // F3: Kiểm tra lỗi B5 (Badge TV Online trên điện thoại khi TV chỉ mở Home không phát video)
    const mi9tOnlineBadge = await mi9t.eval(`(() => {
      const t = document.body.innerText || '';
      return t.includes('TV Online') ? 'TV Online' : t.includes('Đang chờ') ? 'Đang chờ' : 'UNKNOWN';
    })()`);
    // Kiểm tra tổng console errors & pageErrors trên cả 3 thiết bị
    const totalPageErrors =
      tv.pageErrors.length + mi9t.pageErrors.length + note20.pageErrors.length;
    const totalConsoleErrors =
      tv.consoleErrors.length + mi9t.consoleErrors.length + note20.consoleErrors.length;
    record(
      'F3',
      'F',
      '0 Uncaught PageError trên cả 3 thiết bị (TV Xiaomi 27", Mi 9T, Note20 Ultra)',
      totalPageErrors === 0,
      `pageErrors=${totalPageErrors}, consoleErrors=${totalConsoleErrors}, mi9tBadge="${mi9tOnlineBadge}"`,
      'P0',
    );

    // Chụp ảnh cuối trên Mi 9T và Note20 Ultra
    await clickButtonByText(mi9t, 'Điều khiển');
    await sleep(500);
    await mi9t.screenshot('17_mi9t_final.png');
    adbScreencap(MI9T_SERIAL, '17b_mi9t_real_final.png');
    await note20.screenshot('18_note20_final.png');
  } finally {
    const summary = {
      round: ROUND,
      timestamp: new Date().toISOString(),
      testHouseholdId,
      pairingCode,
      passed: results.filter((r) => r.passed).length,
      failed: results.filter((r) => !r.passed).length,
      total: results.length,
      latencies,
      bugsFound,
      results,
      diagnostics: {
        tv: {
          pageErrors: tv.pageErrors,
          consoleErrors: tv.consoleErrors,
          failedRequests: tv.failedRequests,
        },
        mi9t: {
          pageErrors: mi9t.pageErrors,
          consoleErrors: mi9t.consoleErrors,
          failedRequests: mi9t.failedRequests,
        },
        note20: {
          pageErrors: note20.pageErrors,
          consoleErrors: note20.consoleErrors,
          failedRequests: note20.failedRequests,
        },
      },
    };

    const reportPath = path.join(OUT_DIR, 'report.json');
    fs.writeFileSync(reportPath, JSON.stringify(summary, null, 2));

    if (DO_CLEANUP && testHouseholdId) {
      const cleaned = await deleteTestHousehold(testHouseholdId);
      console.log(`Cleanup Test Household (${testHouseholdId}): ${cleaned ? 'DELETED' : 'FAILED'}`);
    }

    tv.close();
    mi9t.close();
    note20.close();

    console.log(`\n=== SUMMARY (${ROUND}): ${summary.passed}/${summary.total} PASSED, ${summary.failed} FAILED ===`);
    console.log(`Report saved: ${reportPath}`);
    if (summary.failed > 0) {
      process.exitCode = 1;
    }
  }
}

main().catch((err) => {
  console.error('FATAL TEST RUNNER ERROR:', err);
  process.exit(1);
});
