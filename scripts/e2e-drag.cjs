// 本物のマウス操作（mouse.down → move → up）で、画面のドラッグが動くかを確かめる（5種類）。
// 週の〈利用者さん〉で見るでは、初期値で先頭8人のチップが選ばれていることも確かめる（week-client-default。PRD D136・D137）。
// 週・スタッフ／週・利用者さん／予定の時間軸／予定の順番／月 → 日（予定の時間軸。月のマスは1回目で右の欄、もう一度押して日の予定）。
// 予定の担当なしの訪問が多い日に、縦の低い窓（1440×681）で下の端へ寄せて巻き、担当の列へ落とす（plan-unassigned-scroll。PRD D458）。
// 〈利用者さん〉×曜日の表・〈スタッフ〉×曜日の表・月の一覧の行のドラッグは e2e-chip-containers・e2e-shared-parts（どちらも本物のマウス）。
// あわせて、週間の〈利用者さん〉×曜日の表の検索欄で日本語の変換（IME。CDP の Input.imeSetComposition）が壊れないかも確かめる
// （week-clients-ime。変換中は URL の ?cf= を書かず、確定後に書く。URL が外から変わったら入力欄を合わせる。PRD D109）。
// Playwright の dragTo や合成の DragEvent では、dragstart の中で画面の高さが変わってドラッグが取り消される不具合
// （src/lib/dragStart.ts）を再現できないため、マウスを本当に動かす。
//
// 使い方：npm run build && npx vite preview --port 4183 のあとで node scripts/e2e-drag.cjs
// 環境変数は scripts/lib/env.cjs（PLAYWRIGHT・CHROMIUM・BASE・OUT_DIR・FAKE_NOW）。FAKE_NOW の既定（次の水曜の日本時間 12:00）は、
// 今日より前の訪問は動かせないので週の途中に止めて今週に今日より後の日を残すため
// 終了コード：全部動けば 0、動かないものがあれば 1。ページのエラー（pageerror）も失敗に数える
const path = require('node:path');
const { skipTour } = require('./lib/tourSeen.cjs');
const {
  launch,
  BASE,
  OUT_DIR,
  NOW,
  TODAY,
  check,
  withTimeout,
  watchErrors,
  runSteps,
  settle,
  until,
} = require('./lib/env.cjs');
const { pressTool } = require('./lib/ui.cjs');
const { sharedPage } = require('./lib/steps.cjs');

/** 動かし先が見つからないときは、null のまま進まず分かる言葉で止める */
function need(x, what) {
  if (!x) throw new Error(`${what}が見つかりません（今日＝${TODAY}。FAKE_NOW で週の途中の日にしてください）`);
  return x;
}

/** 本物のマウス操作でつかんで動かして離す。つかんだあと（遅らせた再描画のあと）に元の要素が動いた距離も返す */
async function realDrag(page, src, target, name) {
  await src.scrollIntoViewIfNeeded();
  const sb = await src.boundingBox();
  const sx = sb.x + sb.width / 2;
  const sy = sb.y + Math.min(8, sb.height / 2);
  await page.evaluate(() => {
    window.__ev = [];
    for (const t of ['dragstart', 'dragend', 'drop']) document.addEventListener(t, () => window.__ev.push(t), true);
  });
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await withTimeout(page.mouse.move(sx + 6, sy + 6, { steps: 3 }), 3000, `${name}：つかみ`);
  await settle(page, 150); // 遅らせた再描画が済むまで
  const during = await src.boundingBox().catch(() => null);
  const { x, y } = await target();
  await withTimeout(page.mouse.move(x, y, { steps: 15 }), 3000, `${name}：移動`);
  await settle(page, 300);
  await page.screenshot({ path: path.join(OUT_DIR, `dd-${name}-during.png`) });
  await withTimeout(page.mouse.up(), 3000, `${name}：離す`);
  await settle(page, 500);
  await page.screenshot({ path: path.join(OUT_DIR, `dd-${name}-after.png`) });
  const ev = await page.evaluate(() => window.__ev);
  const moved = during ? Math.round(Math.hypot(during.x - sb.x, during.y - sb.y)) : null;
  return { ev, moved };
}

/** 結果を出す（情報はいつも JSON で出す） */
const report = (name, ok, info) => check(ok, name, JSON.stringify(info));

/**
 * 週間の時間軸の「〈利用者さん〉で見る」の初期値（PRD D136・D137）：この週に訪問がある人のチップが並び、?client= が無くても
 * 先頭8人（8人に満たなければ全員）が選ばれている。URL には書かない。確かめたら「ほかの人を探す」を開いて検索欄にフォーカスし、
 * 候補の欄を開いたままにしておく（開いた欄があっても帯をつかめるか）
 */
async function weekClientDefault(page) {
  const chips = page.getByTestId('week-client-chips').getByTestId('pick-chip');
  await chips.first().waitFor();
  const n = await chips.count();
  const pressed = await chips.evaluateAll((els) => els.map((el) => el.getAttribute('aria-pressed') === 'true'));
  const want = Math.min(8, n);
  const ok =
    pressed.slice(0, want).every(Boolean) && pressed.slice(want).every((p) => !p) && !page.url().includes('client=');
  report('week-client-default', ok, { chips: n, pressed: pressed.filter(Boolean).length, url: page.url() });
  // 9人目は選ばずに上限の文（PRD D138）。「全部外す」で0人（?client= が空）、「先頭8人に戻す」で URL から消える
  const pressedCount = () =>
    chips.evaluateAll((els) => els.filter((el) => el.getAttribute('aria-pressed') === 'true').length);
  if (n > 8) {
    await chips.nth(8).click();
    // 上限の文は読み上げ直すため、いったん空にしてから少し後に入る
    await page
      .waitForFunction(
        () => document.querySelector('[data-testid="week-client-chips-message"]')?.textContent !== '',
        null,
        { timeout: 2000 },
      )
      .catch(() => {});
    const msg = await page.getByTestId('week-client-chips-message').innerText();
    report('week-client-max', (await pressedCount()) === 8 && msg.includes('8人まで'), { msg });
  }
  await page.getByTestId('week-client-chips-none').click();
  await settle(page, 200);
  const none = (await pressedCount()) === 0 && /client=(&|$)/.test(page.url());
  await page.getByTestId('week-client-chips-reset').click();
  await settle(page, 200);
  report('week-client-none-reset', none && (await pressedCount()) === want && !page.url().includes('client='), {
    url: page.url(),
  });
  await page.getByTestId('week-client-search').locator('summary').click();
  await page.getByTestId('week-client-picker-input').focus();
}

async function weekTimeline(page, by) {
  const name = `week-${by}`;
  await page.goto(`${BASE}#/week${by === 'client' ? '?by=client' : ''}`);
  await page.reload();
  await page.getByTestId('week-col').first().waitFor();
  await settle(page, 800);
  // 〈利用者さん〉で見るときは初期値（この週の先頭8人）を確かめ、「ほかの人を探す」の候補の欄を開いたまま帯をつかむ
  if (by === 'client') await weekClientDefault(page);
  // つかむ帯：つかむ位置に別の要素（開いたままの候補の欄など）が重なっていない最初の帯
  const vid = await page.evaluate(() => {
    for (const el of document.querySelectorAll('[data-testid="week-band"][draggable="true"]')) {
      el.scrollIntoView({ block: 'nearest' });
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(8, r.height / 2));
      if (hit && el.contains(hit)) return el.dataset.visit;
    }
    return null;
  });
  need(vid, 'つかめる週の帯');
  const band = page.locator(`[data-testid="week-band"][data-visit="${vid}"]`);
  const from = await band.evaluate((el) => el.closest('[data-testid="week-col"]').dataset.date);
  const cols = page.getByTestId('week-col');
  let col = null;
  for (let i = 0; i < (await cols.count()); i++) {
    const d = await cols.nth(i).getAttribute('data-date');
    if (d !== from && d >= TODAY) {
      col = page.locator(`[data-testid="week-col"][data-date="${d}"]`);
      break;
    }
  }
  need(col, `動かし先の日（${from} 以外で ${TODAY} 以降の列）`);
  const open = await page
    .getByTestId('week-client-picker-input')
    .getAttribute('aria-expanded')
    .catch(() => null);
  const r = await realDrag(
    page,
    band,
    async () => {
      const cb = await col.boundingBox();
      return { x: cb.x + cb.width / 2, y: Math.min(cb.y + 120, 900) };
    },
    name,
  );
  // 落とすと訪問の詳細の欄が落とした日時で開く（PRD D301）
  const summary = await page
    .getByTestId('visit-panel')
    .getByTestId('vp-date')
    .inputValue()
    .catch(() => null);
  report(name, r.ev.includes('drop') && !!summary && r.moved === 0, { vid, pickerOpen: open, ...r, summary });
}

/** 予定の画面：訪問を別の担当の列へ移す（時間軸・順番） */
async function planMove(page, view, name) {
  await page.locator('.tl-band[draggable="true"], .route-col [draggable="true"]').first().waitFor({ timeout: 30000 });
  if (view === 'order') {
    await pressTool(page, 'plan-view-order', { where: 'more' });
    await settle(page, 500);
  }
  const srcSel =
    view === 'order' ? '.route-grid .route-col[data-staff] [draggable="true"]' : '.tl-band[draggable="true"]';
  const src = page.locator(srcSel).first();
  const vid = await src.getAttribute('data-visit').catch(() => null);
  const staffOf = () =>
    page.evaluate(
      (v) =>
        document.querySelector(`[draggable="true"][data-visit="${v}"]`)?.closest('[data-staff]')?.dataset.staff ?? null,
      vid,
    );
  const from = await staffOf();
  const cols = page.locator(view === 'order' ? '.route-grid .route-col[data-staff]' : '.tl-col[data-staff]');
  let col = null;
  for (let i = 0; i < (await cols.count()); i++) {
    const sid = await cols.nth(i).getAttribute('data-staff');
    if (sid !== from) {
      // nth は後から数え直されるので、列は担当の ID で指す（ドラッグ中に未割当の列が足される）
      col = page.locator(`${view === 'order' ? '.route-grid .route-col' : '.tl-col'}[data-staff="${sid}"]`);
      break;
    }
  }
  const r = await realDrag(
    page,
    src,
    async () => {
      await col.scrollIntoViewIfNeeded();
      const cb = await col.boundingBox();
      // 列の上が上の帯（固定の見出し）の下に隠れていても、見えている所に落とす
      const top = Math.max(cb.y, 140);
      return { x: cb.x + cb.width / 2, y: Math.min(top + 120, cb.y + cb.height - 20) };
    },
    name,
  );
  await settle(page, 500);
  const to = await staffOf();
  report(name, r.ev.includes('drop') && to !== from && r.moved === 0, { vid, from, to, ...r });
}

/**
 * 予定の画面：担当なしの訪問が多く、落とす先の列が画面の外にあるとき（縦の低い窓）、ドラッグ中に画面の下の端へ寄せると巻き、
 * 列へ落とせる（PRD D458。Safari は端で巻かないことがあるので、アプリが巻く）
 */
async function planUnassignedScroll(page) {
  await page.setViewportSize({ width: 1440, height: 681 });
  await page.goto(`${BASE}#/plan`);
  await page.reload();
  await page.locator('[data-testid="route-timeline"]').waitFor({ timeout: 30000 });
  const cards = page.locator('.route-col-none .route-item[draggable="true"]');
  // 担当なしの訪問が3件以上ある日を探す（今日から先へ）
  for (let i = 0; i < 14 && (await cards.count()) < 3; i++) {
    await page.getByRole('button', { name: '次の日' }).click();
    await settle(page, 400);
  }
  const before = await cards.count();
  const src = cards.first().locator('.route-btn');
  await src.scrollIntoViewIfNeeded();
  const sb = await src.boundingBox();
  const colTop = () => page.evaluate(() => document.querySelector('.tl-col')?.getBoundingClientRect().top ?? 0);
  const startTop = await colTop();
  const y0 = await page.evaluate(() => window.scrollY);
  await page.mouse.move(sb.x + sb.width / 2, sb.y + 8);
  await page.mouse.down();
  await withTimeout(page.mouse.move(sb.x + sb.width / 2 + 6, sb.y + 14, { steps: 3 }), 3000, 'つかみ');
  await settle(page, 150);
  // 下の端へ寄せて、列の見出しが画面の真ん中より上に来るまで待つ（巻くのはアプリ。指は止めたまま）
  await withTimeout(page.mouse.move(700, 672, { steps: 10 }), 3000, '下の端へ');
  const reached = await until(async () => (await colTop()) < 300, 8000);
  const y1 = await page.evaluate(() => window.scrollY);
  // 真ん中へ戻すと巻くのが止まる
  await withTimeout(page.mouse.move(700, 400, { steps: 5 }), 3000, '真ん中へ');
  await settle(page, 200);
  const y2 = await page.evaluate(() => window.scrollY);
  await settle(page, 300);
  const stopped = (await page.evaluate(() => window.scrollY)) === y2;
  const col = page.locator('.tl-col[data-staff]').first();
  const cb = await col.boundingBox();
  await withTimeout(
    page.mouse.move(cb.x + cb.width / 2, Math.min(600, Math.max(cb.y + 60, 160)), { steps: 8 }),
    3000,
    '列へ',
  );
  await settle(page, 300);
  await withTimeout(page.mouse.up(), 3000, '離す');
  await settle(page, 600);
  const after = await cards.count();
  report('plan-unassigned-scroll', before >= 3 && startTop > 681 && reached && stopped && after === before - 1, {
    before,
    after,
    startTop,
    scrolled: [y0, y1, y2],
    stopped,
  });
  await page.setViewportSize({ width: 1400, height: 1000 });
}
/** 週間の表の検索欄で日本語を変換して確定する（変換中に入力欄が戻されない・確定後に URL に入る・外からの変更に合わせる） */
async function weekClientsIme(page) {
  const name = 'week-clients-ime';
  await page.goto(`${BASE}#/week?view=clients`);
  await page.reload();
  const input = page.getByTestId('week-client-filter-input');
  await input.waitFor();
  await input.click();
  const cdp = await page.context().newCDPSession(page);
  const steps = ['と', 'とし', 'としょ'];
  const during = [];
  for (const text of steps) {
    await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    // 遅らせて書く時間（300ms）より長く待つ。変換中に URL を書くと入力欄が戻され、変換が壊れる
    await settle(page, 450);
    during.push({ value: await input.inputValue(), cf: new URL(page.url().replace('#/', '')).searchParams.get('cf') });
  }
  await cdp.send('Input.insertText', { text: '図書' });
  await settle(page, 450);
  const value = await input.inputValue();
  const cf = new URL(page.url().replace('#/', '')).searchParams.get('cf') ?? '';
  // URL が外から変わったとき（戻るボタンなど）は入力欄を合わせる
  await page.evaluate(() => {
    location.hash = `#/week?view=clients&cf=${encodeURIComponent(`q:${encodeURIComponent('市')};chip:period`)}`;
  });
  await settle(page, 300);
  const synced = await input.inputValue();
  const okDuring = during.every((d, i) => d.value === steps[i] && (d.cf === null || !d.cf.includes('q:')));
  report(name, okDuring && value === '図書' && decodeURIComponent(cf).includes('図書') && synced === '市', {
    during,
    value,
    cf: decodeURIComponent(cf),
    synced,
  });
}

const steps = sharedPage({
  open: async () => {
    const b = await launch();
    const page = await b.newPage({ viewport: { width: 1400, height: 1000 } });
    // 最初の2問を出さない扱いにする（PRD D379）
    await skipTour(page);
    // ページの時計を週の途中の日本時間の日中に止める（FAKE_NOW。アプリの「今日」とテストの TODAY をそろえる）
    await page.clock.setFixedTime(NOW);
    console.log(`ページの時刻：${NOW.toISOString()}（今日＝${TODAY}）`);
    watchErrors(page);
    return { b, page };
  },
  // report と同じ書き方（理由を JSON の文字にする）
  info: (e) => JSON.stringify(String(e.message || e)),
  steps: [
    ['week-staff', (page) => weekTimeline(page, 'staff')],
    ['week-client', (page) => weekTimeline(page, 'client')],
    ['week-clients-ime', weekClientsIme],
    [
      'plan-timeline',
      async (page) => {
        await page.goto(`${BASE}#/plan`);
        await page.reload();
        await planMove(page, 'timeline', 'plan-timeline');
      },
    ],
    [
      'plan-order',
      async (page) => {
        await page.goto(`${BASE}#/plan`);
        await page.reload();
        await planMove(page, 'order', 'plan-order');
      },
    ],
    [
      'month-day',
      async (page) => {
        await page.goto(`${BASE}#/month`);
        await page.reload();
        const days = page.locator('[data-testid="month-day"]:not([data-state="empty"])');
        await days.first().waitFor();
        let d = null;
        for (let i = 0; i < (await days.count()); i++) {
          if ((await days.nth(i).getAttribute('data-date')) > TODAY) {
            d = days.nth(i);
            break;
          }
        }
        // 1回目の押すはその日の訪問を右の欄に出すだけ、もう一度押すと日の予定（PRD D343）
        await need(d, `${TODAY} より後の月のマス`).click();
        await page.getByTestId('month-day-visits').waitFor({ timeout: 10000 });
        await d.click();
        await page.waitForURL(/#\/plan/);
        await planMove(page, 'timeline', 'month-day');
      },
    ],
    ['plan-unassigned-scroll', planUnassignedScroll],
  ],
});

module.exports = { steps };
if (require.main === module) runSteps(steps);
