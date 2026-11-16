// 移動の診断（PRD D453。ADR-0117）を本物のブラウザで確かめる：
// メニューの「移動の診断」から開く。豊岡市のデモデータ（時刻表の表を初めから持つ）で、数字の札3つ（バスで行き来できない組の割合・
// 時刻表の所要 ÷ 直線距離の見積もり・バスではほぼ行けない訪問先）・地図の凡例・地区ごとの表・〈利用者さん〉と〈スタッフ〉の自宅の表・出典が出る。
// ［要約をコピー］の文に〈利用者さん〉の名前が入らない。［CSV を書き出す］で地区ごとの CSV（名前を含まない）を保存する。
// 表を消すと、管理者設定へのボタンだけの空の画面になる。390px で横にはみ出さない。
//
// 使い方：npm run build && npx vite preview --port 4183 のあとで node scripts/e2e-transit.cjs
// 環境変数は scripts/lib/env.cjs（PLAYWRIGHT・CHROMIUM・BASE・OUT_DIR・FAKE_NOW）
const fs = require('node:fs');
const path = require('node:path');
const { OUT_DIR, STORAGE_KEY, check, runSteps, settle, stored } = require('./lib/env.cjs');
const { openContext, pagePerStep } = require('./lib/steps.cjs');
const { goTo } = require('./lib/ui.cjs');

const open = (page, hash) =>
  goTo(page, hash, { ready: '[data-testid="transit-page"]', timeout: 30000, h1: false, settleMs: 400 });

// ---- メニューから開く・数字・表・出典 ----
async function view(page) {
  await goTo(page, '/month', { ready: '.app-main h1', timeout: 30000, h1: false, settleMs: 300 });
  await page.locator('.side-nav').getByText('移動の診断', { exact: true }).click();
  await page.getByTestId('transit-page').waitFor({ timeout: 30000 });
  check(/#\/transit/.test(page.url()), 'メニューの「移動の診断」で #/transit へ', page.url());
  const tiles = await page.getByTestId('transit-tiles').innerText();
  check(/バスで行き来できない組/.test(tiles) && /\d+%/.test(tiles), '札：バスで行き来できない組の割合', tiles);
  check(/約[\d.]+倍/.test(tiles), '札：時刻表の所要 ÷ 直線距離の見積もり', tiles);
  check(/\d+ \/ \d+/.test(tiles), '札：バスではほぼ行けない訪問先の数', tiles);
  const legend = await page.locator('.transit-legend').innerText();
  check(/バスで行きやすい/.test(legend) && /バスではほぼ行けない/.test(legend), '凡例：段の名前を文字で出す', legend);
  const areaRows = await page.locator('[data-testid="transit-areas"] tbody tr').count();
  check(areaRows > 0, '地区ごとの表に行がある', areaRows);
  const clientRows = await page.locator('[data-testid="transit-client-table"] tbody tr').count();
  const d = await stored(page);
  check(
    clientRows === d.clients.filter((c) => c.stage !== 'ended').length,
    '〈利用者さん〉の表は終了でない人の数',
    clientRows,
  );
  const first = await page.locator('[data-testid="transit-client-table"] tbody tr').first().innerText();
  check(/バスではほぼ行けない/.test(first), '〈利用者さん〉の表は届きにくい順', first);
  check((await page.locator('[data-testid="transit-staff-table"] tbody tr').count()) > 0, '〈スタッフ〉の自宅の表');
  const src = await page.getByTestId('transit-source').innerText();
  check(/GTFSデータリポジトリ/.test(src) && /CC BY/.test(src), '出典とライセンス', src);
  await page.screenshot({ path: path.join(OUT_DIR, 'transit-1280.png'), fullPage: true });
}

// ---- 要約のコピー・CSV：名前を含めない ----
async function share(page) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, '/transit');
  await page.getByTestId('transit-copy').click();
  await settle(page, 300);
  const text = await page.evaluate(() => navigator.clipboard.readText());
  const d = await stored(page);
  check(/訪問のための移動の診断/.test(text) && /はバスで行き来できません/.test(text), '要約をコピーした', text);
  check(
    d.clients.every((c) => !text.includes(c.displayName)) && d.staff.every((s) => !text.includes(s.name)),
    '要約に名前を入れない',
  );
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('transit-csv').click()]);
  const file = path.join(OUT_DIR, download.suggestedFilename());
  await download.saveAs(file);
  const csv = fs.readFileSync(file, 'utf8');
  check(/^﻿?地区,訪問先の数/.test(csv), 'CSV の見出し', csv.slice(0, 80));
  check(
    d.clients.every((c) => !csv.includes(c.displayName)),
    'CSV に名前を入れない',
  );
}

// ---- 表が無ければ空の画面 ----
async function empty(page) {
  await open(page, '/transit');
  await page.evaluate((k) => {
    const d = JSON.parse(localStorage.getItem(k));
    delete d.transit;
    localStorage.setItem(k, JSON.stringify(d));
  }, STORAGE_KEY);
  await page.reload();
  await page.getByTestId('transit-empty').waitFor({ timeout: 30000 });
  check((await page.getByTestId('transit-tiles').count()) === 0, '表が無ければ数字を出さない');
  await page.getByTestId('transit-empty').getByRole('link', { name: '管理者設定を開く' }).click();
  await page.getByTestId('transit-settings').waitFor({ timeout: 30000 });
  check(/#\/settings/.test(page.url()), '空の画面から管理者設定の時刻表のカードへ', page.url());
}

// ---- 390px ----
async function narrow(page) {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, '/transit');
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(over <= 0, '390px：横にはみ出さない', over);
  await page.screenshot({ path: path.join(OUT_DIR, 'transit-390.png'), fullPage: true });
}

const steps = pagePerStep({
  open: (browser) => openContext(browser, { viewport: { width: 1280, height: 900 } }),
  steps: [view, share, empty, narrow],
  label: (name) => `${name}：途中で止まった`,
});

module.exports = { steps };
if (require.main === module) runSteps(steps);
