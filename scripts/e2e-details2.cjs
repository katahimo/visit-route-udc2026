// 名前から詳細を開く場所を足した所（PRD D205〜D209。ADR-0022）を本物のブラウザで確かめる：
// 日の画面の「入らなかった訪問」の〈利用者さん〉の i（カードの外・ボタンの入れ子にしない）／「受けられる人」の候補の名前（「この人に入れる」とは別）／
// 欠勤の人に残る訪問の〈利用者さん〉の名前／拘束が上限を超える帯の名前（2人以上なら名前ごとの稼働の見込みのリンク、1人なら帯のボタン）／
// 〈利用者さん〉の休みの帯の名前／担当の振り直しの欄の〈利用者さん〉の名前／〈スタッフ〉一覧の名簿の欄（Excel・CSV。読み込みで最終勤務日が入った人は「最終勤務日のある〈スタッフ〉」の欄に出る。ADR-0068）。
// それぞれ、名前を押すと吹き出しが出て、リンクでその人の画面へ移る。印刷で i と稼働の見込みのリンクを出さない・390px で横にはみ出さない。
// 入らない訪問・欠勤・休み・上限を超える拘束・最終勤務日のデータは、別のタブで localStorage を書き換えて作る（e2e-view の names() と同じ）。
//
// 使い方：npm run build && npx vite preview --port 4183 のあとで node scripts/e2e-details2.cjs
// 環境変数は scripts/lib/env.cjs（PLAYWRIGHT・CHROMIUM・BASE・OUT_DIR・FAKE_NOW）
// 終了コード：全部通れば 0、通らないものがあれば 1。ページのエラー（pageerror）も失敗に数える
const fs = require('node:fs');
const path = require('node:path');
const { BASE, OUT_DIR, TODAY, STORAGE_KEY, check, settle, urlOf, stored, runSteps } = require('./lib/env.cjs');
const { planDays } = require('./lib/plan.cjs');
const { openContext, pagePerStep } = require('./lib/steps.cjs');
const { pressTool } = require('./lib/ui.cjs');

/** 最終勤務日に入れる日（今日の30日後） */
const LAST_DAY = new Date(Date.parse(`${TODAY}T00:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10);

/** 保存（少し遅れて書く）が条件を満たすまで待つ（満たさなければ時間切れで続ける） */
async function waitStored(page, pred, timeout = 5000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const d = await stored(page);
    if (d && pred(d)) return d;
    await settle(page, 100);
  }
  return stored(page);
}
const pop = (page) => page.getByTestId('person-pop');
const view = (page) => page.getByTestId('person-view');
const nameOf = async (loc) => ((await loc.getAttribute('aria-label')) ?? '').replace(/の詳細$/, '');

/** 今の担当が出て計算が終わるまで待つ */
async function waitPlan(page) {
  await page.getByTestId('confirm-state').waitFor({ state: 'attached', timeout: 60000 });
  await page.getByTestId('plan-progress').waitFor({ state: 'detached', timeout: 60000 });
  await settle(page, 400);
}
async function openPlan(page) {
  await page.goto(`${BASE}#/plan?date=${TODAY}`);
  await page.reload();
  await waitPlan(page);
}

/** 別のタブで localStorage のデータを書き換える（storage の知らせでこのタブのデータも入れ替わる） */
async function mutate(page, fn, arg) {
  const other = await page.context().newPage();
  await other.goto(`${BASE}#/data`);
  await other.getByTestId('excel-card').waitFor({ timeout: 30000 });
  // 読んで node の中で書き換え、書き戻す
  const d = await other.evaluate((k) => JSON.parse(localStorage.getItem(k)), STORAGE_KEY);
  const out = fn(d, arg);
  await other.evaluate(({ k, v }) => localStorage.setItem(k, v), { k: STORAGE_KEY, v: JSON.stringify(d) });
  await other.close();
  await settle(page, 300);
  return out;
}

/**
 * 名前のボタン（または i）を押すと吹き出しが出て、そのリンクでその人の画面（`#/staff/:id`・`#/clients/:id`）へ移る。
 * to は `#/staff` か `#/clients`。戻ったあとの確認は呼ぶ側で
 */
async function openAndLink(page, btn, where, to) {
  const name = await nameOf(btn);
  const id = await btn.getAttribute('data-id');
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  await pop(page).waitFor({ timeout: 3000 });
  const title = (await pop(page).locator('h2, h3, strong').first().textContent()) ?? '';
  check(
    (await btn.getAttribute('aria-expanded')) === 'true' && (await pop(page).textContent()).includes(name),
    `${where}：押すと ${name} の詳細の吹き出し`,
    title,
  );
  await pop(page).getByTestId('person-pop-link').click();
  await settle(page, 600);
  await view(page)
    .waitFor({ timeout: 5000 })
    .catch(() => {});
  check(
    urlOf(page).includes(`${to}/${encodeURIComponent(id)}`) &&
      (await view(page).count()) === 1 &&
      (await view(page).getAttribute('data-id')) === id,
    `${where}：リンクで ${name} の画面が開く`,
    urlOf(page),
  );
}

/** ボタンの入れ子が無い（押す所の中に別のボタンを置かない） */
const notNested = (loc) =>
  loc.evaluate((el) => !el.parentElement?.closest('button, [role="button"], a, label, option, select'));

/** 390px で横にはみ出さない */
async function fitsNarrow(page, where, sel) {
  const r = await page.evaluate((s) => {
    const over = [...document.querySelectorAll(s)].map((el) => el.getBoundingClientRect().right);
    return {
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
      right: Math.max(0, ...over),
    };
  }, sel);
  check(r.scroll <= r.inner + 1 && r.right <= r.inner + 1, `${where}：390px で横にはみ出さない`, r);
}

/**
 * 日の画面のデータを作る：いちばん訪問の多い人を終日の欠勤にし、その人の訪問の1件目を入らない（振り直しの案A で入らなかった扱い）、
 * 2件目を欠勤の人に残す。ほかの人の訪問の〈利用者さん〉を今日休みにする。拘束の上限を 0.5時間にする
 */
function makeDay(d, today) {
  // 担当は訪問に持つ。保存した今日の訪問（単発・この回だけ変えた回）の担当ごとにまとめる
  const by = {};
  for (const v of d.visits) {
    if (v.date !== today || v.cancelled || !v.staffId) continue;
    by[v.staffId] = [...(by[v.staffId] ?? []), v];
  }
  const [absent, list] = Object.entries(by).sort((a, b) => b[1].length - a[1].length)[0];
  const [v1, v2] = list;
  d.absences = d.absences ?? [];
  d.absences.push({ id: 'e2e-abs', staffId: absent, date: today, from: null, to: null, note: '' });
  // 振り直しの案A で入らなかった扱い：v1 は担当なし、v2 は欠勤の人に残す
  d.reassigns[today] = {
    method: 'insert',
    baseRoutes: { [absent]: list.map((v) => v.id) },
    basePins: {},
    absenceIds: ['e2e-abs'],
  };
  v1.staffId = null;
  v1.pinned = false;
  const used = new Set([v1.clientId, v2.clientId]);
  const wd = new Date(`${today}T00:00:00Z`).getUTCDay();
  const others = [
    ...d.visits
      .filter((v) => v.date === today && !v.cancelled && v.staffId && v.staffId !== absent)
      .map((v) => v.clientId),
    ...d.patterns
      .filter((p) => p.usualStaffId && p.usualStaffId !== absent && p.weekdays.includes(wd) && p.from <= today)
      .map((p) => p.clientId),
  ];
  const leaveClient = others.find((c) => !used.has(c)) ?? null;
  d.clientLeaves = d.clientLeaves ?? [];
  d.clientLeaves.push({ id: 'e2e-leave', clientId: leaveClient, from: today, to: today, note: '入院' });
  d.org.spanLimitHours = 0.5;
  return { absent, v1: v1.clientId, v2: v2.clientId, leaveClient };
}

// ---- 日の画面：入らなかった訪問・受けられる人・欠勤の人に残る訪問・休み・上限を超える拘束（2人以上） ----
async function day(page) {
  // 初期データは今日からの日を繰り返しの担当のままにするので、保存した担当の入った訪問を用意する。
  // 段ごとの新しい文脈（初期データ）から組むので、2回目からは1回目の結果の写し（scripts/lib/plan.cjs）
  await planDays(page, { cache: true });
  await openPlan(page);
  const made = await mutate(page, makeDay, TODAY);
  check(!!made?.leaveClient && !!made.v1 && !!made.v2, 'データを作った（欠勤・入らない訪問・休み・拘束の上限）', made);
  await openPlan(page);
  const data = await stored(page);
  const clientName = (id) => data.clients.find((c) => c.id === id)?.displayName ?? '';

  // D205：入らなかった訪問の〈利用者さん〉の i（カードの外）
  const none = page.locator('.route-col-none');
  const info = none.locator(`[data-testid="unplaced-info"][data-id="${made.v1}"]`);
  check((await info.count()) === 1, '入らなかった訪問：〈利用者さん〉の i がある', await none.count());
  check(
    (await info.getAttribute('aria-label')) === `${clientName(made.v1)}の詳細` && (await notNested(info)),
    '入らなかった訪問：i の読み上げは「〈名前〉の詳細」・カード（押すと選ぶ）の外に置く',
  );
  const picked = await none.locator('.route-item.is-picked').count();
  await info.click();
  await pop(page).waitFor({ timeout: 3000 });
  check(
    (await none.locator('.route-item.is-picked').count()) === picked,
    '入らなかった訪問：i を押してもカードは選ばれない',
  );
  await page.keyboard.press('Escape');
  await settle(page);
  await page.screenshot({ path: path.join(OUT_DIR, 'day-unplaced.png') });
  await openAndLink(page, info, '入らなかった訪問', '#/clients');

  // D206：受けられる人の候補の名前（「この人に入れる」とは別）
  await openPlan(page);
  const before = JSON.stringify((await stored(page)).visits);
  await page.locator('.route-col-none .candidate-box button', { hasText: '受けられる人' }).first().click();
  await page.getByTestId('candidate-list').waitFor({ timeout: 10000 });
  const cand = page.getByTestId('candidate-list').getByTestId('candidate-name').first();
  check(
    (await cand.getAttribute('data-kind')) === 'staff' && (await notNested(cand)),
    '受けられる人：候補の名前がボタン（「この人に入れる」と別）',
  );
  await cand.click();
  await pop(page).waitFor({ timeout: 3000 });
  await settle(page, 300);
  check(JSON.stringify((await stored(page)).visits) === before, '受けられる人：名前を押しても訪問は入れない');
  await page.keyboard.press('Escape');
  await settle(page);
  const candId = await cand.getAttribute('data-id');
  await openAndLink(page, cand, '受けられる人', '#/staff');

  // 390px：候補の一覧が横にはみ出さず、長い名前は「…」で切り、Tab で移ると枠が見える
  await mutate(
    page,
    (d, id) => {
      const s = d.staff.find((x) => x.id === id);
      s.name = `${s.name}たいへん長い名前の例のスタッフさん`;
    },
    candId,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await openPlan(page);
  // 390px の既定は日ごとのリスト（ADR-0055）。入らなかった訪問のカードは「その他 ▾」の「表示」で順番にして見る
  await pressTool(page, 'plan-view-order', { where: 'more' });
  await page.locator('.route-col-none .candidate-box button', { hasText: '受けられる人' }).first().click();
  await page.getByTestId('candidate-list').waitFor({ timeout: 10000 });
  const list = page.getByTestId('candidate-list');
  await list.scrollIntoViewIfNeeded();
  const listBox = await list.evaluate((el) => {
    const b = el.getBoundingClientRect();
    const over = [...el.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > b.right + 1).length;
    return { right: b.right, over, inner: window.innerWidth };
  });
  check(
    listBox.over === 0 && listBox.right <= listBox.inner + 1,
    '受けられる人：390px で候補の一覧が横にはみ出さない',
    listBox,
  );
  const long = list.getByTestId('candidate-name').filter({ hasText: 'たいへん長い名前' }).first();
  const ell = await long.evaluate((el) => {
    const sp = el.querySelector('.ellipsis');
    return { cut: sp.scrollWidth > sp.clientWidth, overflow: getComputedStyle(sp).textOverflow };
  });
  check(ell.cut && ell.overflow === 'ellipsis', '受けられる人：長い名前は「…」で切る', ell);
  await long.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const ring = await long.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const box = el.parentElement.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      focused: document.activeElement === el,
      outline: cs.outlineStyle,
      // 枠（outline 2px・offset 2px）が親の箱の中に収まり、親は切らない
      inside: r.left - 4 >= box.left - 0.5 && r.right + 4 <= box.right + 0.5,
      clip: getComputedStyle(el.parentElement).overflow,
    };
  });
  check(
    ring.focused && ring.outline !== 'none' && ring.clip === 'visible',
    '受けられる人：390px で長い名前に Tab で移ると枠が見える（箱で切らない）',
    ring,
  );
  await page.screenshot({ path: path.join(OUT_DIR, 'candidate-390.png') });
  await page.setViewportSize({ width: 1280, height: 900 });
  // 名前を戻す（ほかの所の確認に長い名前を持ち込まない）
  await mutate(
    page,
    (d, id) => {
      const st = d.staff.find((x) => x.id === id);
      st.name = st.name.replace('たいへん長い名前の例のスタッフさん', '');
    },
    candId,
  );

  // D206：欠勤の人に残る訪問の〈利用者さん〉の名前
  await openPlan(page);
  const left = page.getByTestId('left-box').getByTestId('left-client');
  check((await left.count()) >= 1, '欠勤の人に残る訪問：〈利用者さん〉の名前がボタン', await left.count());
  await openAndLink(page, left.first(), '欠勤の人に残る訪問', '#/clients');

  // D208：休みの帯の名前
  await openPlan(page);
  const leaveBand = page.getByTestId('band-leave');
  const leave = leaveBand.locator(`[data-testid="leave-name"][data-id="${made.leaveClient}"]`);
  check(
    (await leave.count()) === 1 &&
      (await leave.textContent()) === clientName(made.leaveClient) &&
      (await leaveBand.textContent()).includes(`${clientName(made.leaveClient)}（入院）`),
    '休みの帯：〈利用者さん〉の名前がボタンで、理由を添える',
    await leaveBand.textContent(),
  );
  await openAndLink(page, leave, '休みの帯', '#/clients');

  // D207：拘束が上限を超える帯（2人以上）
  await openPlan(page);
  const band = page.getByTestId('band-over-span');
  const names = band.getByTestId('over-span-name');
  const links = band.getByTestId('over-span-link');
  const n = await names.count();
  check(n >= 2, '上限を超える帯：2人以上', n);
  check(
    (await links.count()) === n && (await band.locator('button.btn').count()) === 0,
    '上限を超える帯：2人以上なら名前ごとに勤務の見込みのリンク（帯のボタンは出さない）',
    { links: await links.count() },
  );
  const ids = [];
  for (let i = 0; i < n; i++) ids.push(await names.nth(i).getAttribute('data-id'));
  const hrefs = await links.evaluateAll((els) => els.map((el) => el.getAttribute('href')));
  check(
    ids.every((id, i) => hrefs[i]?.endsWith(`/workload?ym=${TODAY.slice(0, 7)}&staff=${encodeURIComponent(id)}`)),
    '上限を超える帯：リンクの行き先はその人の勤務の見込み',
    hrefs,
  );
  check(
    (await links.first().getAttribute('aria-label')).endsWith('さんの勤務の見込み'),
    '上限を超える帯：リンクの読み上げに名前',
  );
  // 印刷：i とリンクを出さず、名前は文字のまま
  await page.emulateMedia({ media: 'print' });
  check(
    !(await links.first().isVisible()) &&
      !(await page.locator('.route-col-none [data-testid="unplaced-info"]').first().isVisible()) &&
      (await names.first().isVisible()),
    '印刷：i と勤務の見込みのリンクを出さず、名前は出す',
  );
  await page.emulateMedia({ media: 'screen' });
  await page.getByTestId('band-over-span').screenshot({ path: path.join(OUT_DIR, 'day-over-span.png') });
  // 2人目のリンクで稼働の見込み（その人を選ぶ）
  await links.nth(1).click();
  await settle(page, 600);
  check(
    urlOf(page).includes(`#/workload?ym=${TODAY.slice(0, 7)}&staff=${ids[1]}`),
    '上限を超える帯：2人目のリンクでその人の勤務の見込み',
    urlOf(page),
  );
  await openPlan(page);
  await openAndLink(
    page,
    page.getByTestId('band-over-span').getByTestId('over-span-name').nth(1),
    '上限を超える帯',
    '#/staff',
  );

  // 390px
  await page.setViewportSize({ width: 390, height: 844 });
  await openPlan(page);
  await fitsNarrow(page, '日の予定の帯', '[data-testid="band-over-span"], [data-testid="band-leave"]');
  await page.getByTestId('band-over-span').screenshot({ path: path.join(OUT_DIR, 'day-390-over-span.png') });
  await page.getByTestId('band-leave').screenshot({ path: path.join(OUT_DIR, 'day-390-leave.png') });
}

// ---- 拘束が上限を超える人が1人なら、帯の「稼働の見込み」ボタン ----
async function overOne(page) {
  // 新しい文脈（初期データ）から組むので day の結果の写し
  await planDays(page, { cache: true });
  await openPlan(page);
  // 今日の訪問を、保存した訪問でいちばん訪問の多い人だけに残し（ほかは担当なし）、上限を 0.5時間にする。
  // 拘束は今の担当から数えるので、上限を超えるのは必ずその1人になる
  const only = await mutate(
    page,
    (d, today) => {
      const count = {};
      for (const v of d.visits)
        if (v.date === today && !v.cancelled && v.staffId) count[v.staffId] = (count[v.staffId] ?? 0) + 1;
      const [keep] = Object.entries(count).sort((x, y) => y[1] - x[1])[0];
      d.visits = d.visits.map((v) =>
        v.date === today && v.staffId !== keep ? { ...v, staffId: null, pinned: false } : v,
      );
      // ほかの人の繰り返しの回（保存していない回）は担当なしにする（繰り返しの担当を外す）
      for (const p of d.patterns) if (p.usualStaffId !== keep) p.usualStaffId = null;
      d.org.spanLimitHours = 0.5;
      return keep;
    },
    TODAY,
  );
  await openPlan(page);
  const band = page.getByTestId('band-over-span');
  const name = band.getByTestId('over-span-name');
  const btn = band.locator('button.btn', { hasText: '勤務の見込み' });
  check(
    (await name.count()) === 1 && (await band.getByTestId('over-span-link').count()) === 0 && (await btn.count()) === 1,
    '上限を超える帯：1人なら名前のボタンと帯の「勤務の見込み」ボタン（リンクは出さない）',
    { only, n: await name.count() },
  );
  const id = await name.getAttribute('data-id');
  check(id === only, '上限を超える帯（1人）：訪問を残した人', { id, only });
  await btn.click();
  await settle(page, 600);
  check(
    urlOf(page).includes(`#/workload?ym=${TODAY.slice(0, 7)}&staff=${id}`),
    '上限を超える帯：1人なら「勤務の見込み」でその人',
    urlOf(page),
  );
  await openPlan(page);
  await openAndLink(
    page,
    page.getByTestId('band-over-span').getByTestId('over-span-name'),
    '上限を超える帯（1人）',
    '#/staff',
  );
}

// ---- 〈スタッフ〉一覧の名簿の欄（ADR-0068）：Excel・CSV で書き出し → 最終勤務日を外して読み込むと入り、
// 「最終勤務日のある〈スタッフ〉」の欄に出る → 担当の振り直しの欄の名前 ----
async function roster(page, dlg) {
  await page.goto(`${BASE}#/staff`);
  await page.reload();
  await page.getByTestId('roster-toggle').waitFor({ timeout: 30000 });
  // いちばん多くの繰り返しの担当の人に最終勤務日を入れて書き出し、外してから読み込む（読み込みで最終勤務日が入る）
  const sid = await mutate(
    page,
    (d, day) => {
      const count = new Map();
      for (const p of d.patterns) {
        if (!p.usualStaffId) continue;
        count.set(p.usualStaffId, (count.get(p.usualStaffId) ?? 0) + 1);
      }
      const best = [...count.entries()].sort((a, b) => b[1] - a[1])[0][0];
      d.staff.find((s) => s.id === best).lastDay = day;
      return best;
    },
    LAST_DAY,
  );
  const toggle = page.getByTestId('roster-toggle');
  await toggle.click();
  const card = page.getByTestId('roster-card');
  await card.waitFor({ timeout: 5000 });
  check(
    (await toggle.getAttribute('aria-expanded')) === 'true' &&
      (await toggle.getAttribute('aria-controls')) === (await card.getAttribute('id')),
    '名簿の欄：見出しの「Excel・CSV」で開く（aria-expanded・aria-controls）',
  );
  const leaving = page.getByTestId('leaving-card');
  for (const format of ['xlsx', 'csv']) {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 30000 }),
      page.getByTestId(`roster-export-${format}`).click(),
    ]);
    check(
      download.suggestedFilename().startsWith('visit-route-udc2026-staff-') &&
        download.suggestedFilename().endsWith(`.${format}`),
      `名簿の欄：${format} で書き出す（ファイル名）`,
      download.suggestedFilename(),
    );
    const file = fs.readFileSync(await download.path());
    await mutate(
      page,
      (d, id) => {
        d.staff.find((s) => s.id === id).lastDay = null;
      },
      sid,
    );
    await settle(page, 300);
    check(
      (await stored(page)).staff.find((s) => s.id === sid).lastDay === null &&
        !(await leaving.textContent().catch(() => '')).includes(LAST_DAY.slice(5)),
      `${format}：読み込む前は最終勤務日が無い`,
    );
    const asked = dlg.messages.length;
    await page.getByTestId('roster-file-input').setInputFiles({
      name: `staff.${format}`,
      mimeType: format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: file,
    });
    await page.locator('.toast').filter({ hasText: '名簿を読み込みました' }).waitFor({ timeout: 20000 });
    const data = await waitStored(page, (d) => d.staff.find((x) => x.id === sid)?.lastDay === LAST_DAY);
    const s = data.staff.find((x) => x.id === sid);
    const msg = dlg.messages.slice(asked).join('\n');
    check(
      s.lastDay === LAST_DAY &&
        msg.includes(format === 'csv' ? 'CSV ファイルを読みました' : 'Excel ファイルを読みました'),
      `${format}：読み込むと最終勤務日が入る（確認の本文にファイルの形）`,
      { lastDay: s.lastDay, msg: msg.slice(0, 200) },
    );
    await leaving.waitFor({ timeout: 5000 });
    check((await leaving.textContent()).includes(s.name), `${format}：「最終勤務日のある〈スタッフ〉」の欄に出る`);
  }
  await page.screenshot({ path: path.join(OUT_DIR, 'staff-roster.png') });
  // 390px：横にはみ出さない
  await page.setViewportSize({ width: 390, height: 844 });
  await card.scrollIntoViewIfNeeded();
  await fitsNarrow(page, '〈スタッフ〉一覧の名簿の欄', '[data-testid="roster-card"]');
  await page.screenshot({ path: path.join(OUT_DIR, 'staff-roster-390.png') });
  await page.setViewportSize({ width: 1280, height: 900 });
  // 閉じる → 欄が消え、もう一度開ける
  await page.getByTestId('roster-close').click();
  await settle(page);
  check(
    !(await card.isVisible()) && (await toggle.getAttribute('aria-expanded')) === 'false',
    '名簿の欄：閉じると隠れる',
  );
  // 〈利用者さん〉一覧にも同じ欄
  await page.goto(`${BASE}#/clients`);
  await page.getByTestId('roster-toggle').click();
  await card.waitFor({ timeout: 5000 });
  check(
    (await card.locator('.file-pick-caption').innerText()).endsWith('の名簿（Excel・CSV）'),
    '〈利用者さん〉一覧にも名簿の欄',
  );
  // 顧客台帳の形（ADR-0073。PRD D386・D387）：タブ区切り・CRLF の UTF-8（架空の値）。名簿と同じ確認で、読まなかった列を出す
  const ledgerHead =
    '利用者名,利用者カナ,利用者生年月日,性別,郵便番号,都道府県,市区町村,町名以下,建物名,利用者電話番号,利用者携帯電話番号,請求方法,請求送付先,請求先氏名,続柄,請求先郵便番号,請求先都道府県,請求先市区町村,請求先町名以下,請求先建物名,請求先電話番号,顧客番号,銀行番号,支店番号,口座種別,口座番号,口座名義名カナ,利用者状態,備考'.split(
      ',',
    );
  const ledgerRow = (v) => ledgerHead.map((h) => v[h] ?? '');
  const ledger = [
    ledgerHead,
    ledgerRow({
      利用者名: '台帳 花子',
      利用者カナ: 'ダイチョウ ハナコ',
      利用者生年月日: '2000/1/1',
      郵便番号: '1000001',
      都道府県: '架空県',
      市区町村: '架空市',
      町名以下: '架空町1-1-1',
      利用者電話番号: '000-0000-0000',
      顧客番号: '98765',
      利用者状態: '利用中',
      備考: '移動支援',
    }),
    ledgerRow({ 利用者名: '台帳 太郎', 利用者カナ: 'ダイチョウ タロウ', 郵便番号: '100-0002', 利用者状態: '終了' }),
  ]
    .map((r) => r.join('\t'))
    .join('\r\n');
  const askedLedger = dlg.messages.length;
  // 2人だけの名簿なので追加・更新で読む（既定の総入れ替えだとほかの人が終了になる。PRD D441）
  await page.getByTestId('roster-mode-merge').check();
  // 住所の検索の偽の応答はすぐ返り、名簿の知らせが位置の知らせに数十ミリ秒で置き換わるので、出た知らせを記録して見る
  await page.evaluate(() => {
    window.__toasts = [];
    new MutationObserver(() => {
      const t = document.querySelector('.toast')?.textContent;
      if (t) window.__toasts.push(t);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await page.getByTestId('roster-file-input').setInputFiles({
    name: 'ledger.tsv',
    mimeType: 'text/tab-separated-values',
    buffer: Buffer.from(`${ledger}\r\n`, 'utf8'),
  });
  await page.waitForFunction(() => window.__toasts.some((t) => t.includes('名簿を読み込みました')), null, {
    timeout: 20000,
  });
  const got = await waitStored(page, (d) => d.clients.some((c) => c.displayName === '台帳 花子'));
  const hanako = got.clients.find((c) => c.displayName === '台帳 花子');
  const taro = got.clients.find((c) => c.displayName === '台帳 太郎');
  const ledgerMsg = dlg.messages.slice(askedLedger).join('\n');
  check(
    hanako.kana === 'だいちょうはなこ' &&
      hanako.place.postalCode === '1000001' &&
      hanako.place.address === '架空県架空市架空町1-1-1' &&
      hanako.note === '電話 000-0000-0000\n移動支援' &&
      hanako.stage === 'active' &&
      taro?.stage === 'ended' &&
      !JSON.stringify(got).includes('98765'),
    '顧客台帳の形（タブ・CRLF）：名前・よみ・郵便番号・住所・備考の先頭に電話・状態を読み、請求・口座・顧客番号は残さない',
    { hanako, taro },
  );
  check(
    ledgerMsg.includes('顧客台帳の形の CSV ファイルを読みました') &&
      ledgerMsg.includes('読まなかった列：') &&
      ledgerMsg.includes('請求方法'),
    '顧客台帳の形：確認の本文に形と読まなかった列を出す',
    ledgerMsg.slice(0, 300),
  );
  await page.goto(`${BASE}#/staff/${encodeURIComponent(sid)}`);
  await settle(page, 600);

  // D208：担当の振り直しの欄の〈利用者さん〉の名前（その人の画面の予定のタブの「担当の振り直しを開く」から）
  await page.getByTestId('leaving-open').first().click();
  const rows = page.getByTestId('offboard-clients');
  await rows.waitFor({ timeout: 10000 });
  const btn = rows.getByTestId('offboard-client-name').first();
  check(
    (await btn.getAttribute('data-kind')) === 'client' &&
      (await notNested(btn)) &&
      (await rows.locator('option button, select button').count()) === 0,
    '担当の振り直し：〈利用者さん〉の名前がボタン（select の中には置かない）',
  );
  await page.screenshot({ path: path.join(OUT_DIR, 'offboard.png') });
  const cid = await btn.getAttribute('data-id');
  await btn.click();
  await pop(page).waitFor({ timeout: 3000 });
  check(
    await page.evaluate(() => !!document.querySelector('[aria-modal="true"] [data-testid="person-pop"]')),
    '担当の振り直し：吹き出しは欄（aria-modal）の中に出す',
  );
  await page.keyboard.press('Escape');
  await settle(page);
  check((await pop(page).count()) === 0 && (await rows.count()) === 1, '担当の振り直し：Esc は吹き出しだけ閉じる');
  await btn.click();
  await pop(page).waitFor({ timeout: 3000 });
  await pop(page).getByTestId('person-pop-link').click();
  await settle(page, 600);
  check(
    urlOf(page).includes(`#/clients/${encodeURIComponent(cid)}`) && (await view(page).getAttribute('data-id')) === cid,
    '担当の振り直し：リンクで〈利用者さん〉の画面',
    urlOf(page),
  );
}

const steps = pagePerStep({
  open: (browser) => openContext(browser, { context: { acceptDownloads: true } }),
  steps: [day, overOne, roster],
  call: (fn, s) => fn(s.page, s.dlg),
  label: (name) => `${name}：途中で止まった`,
  after: (name, { dlg }) => check(dlg.native.length === 0, `${name}：ブラウザのダイアログを出さない`, dlg.native),
});

module.exports = { steps };
if (require.main === module) runSteps(steps);
