// 独自の確認ダイアログ（PRD D146〜D150。ADR-0026）を本物のブラウザで確かめる：
// 代表の数か所（条件を消す・項目を消す・データを初期状態に戻す・日の画面の「確定（伝えた）」・〈スタッフ〉の変更を捨てる・
// 条件の重みの「保存」（調整した重みに書く。ADR-0100））で、
// （条件の重みの画面では、組み込みの条件（続く訪問は同じ人）に消すボタンが無く、足す種類にも出ないことも見る。ADR-0121）
// 画面の中央に独自のダイアログが出て、ブラウザのネイティブのダイアログは出ない（page.on('dialog') が呼ばれたら失敗）。
// role=alertdialog・aria-modal・見出しと本文の aria-labelledby/describedby、最初のフォーカスは取り消し、Tab・Shift+Tab は中で回る、
// 裏（#root）は inert・巻かない。Esc・取り消す・背景を押すでは何も変わらず、確定で処理が進む。閉じたら押したボタンへフォーカスが戻る。
// 節を直しているときに出たとき、Esc は確認だけを閉じる（節は直したまま）。ダブルクリックの2回目で取り消しにならない。
// 確認中に「戻る」で別の画面へ移ると、確認が閉じてデータは変わらない。390px で画面に収まる。印刷では出さない。
//
// 使い方：npm run build && npx vite preview --port 4183 のあとで node scripts/e2e-dialog.cjs
// 環境変数は scripts/lib/env.cjs（PLAYWRIGHT・CHROMIUM・BASE・OUT_DIR・FAKE_NOW）
// 終了コード：全部通れば 0、通らないものがあれば 1。ページのエラー（pageerror）も失敗に数える
const path = require('node:path');
const { BASE, OUT_DIR, STORAGE_KEY, check, settle, stored, runSteps } = require('./lib/env.cjs');
const { openContext, pagePerStep } = require('./lib/steps.cjs');
const { goTo } = require('./lib/ui.cjs');

const dialog = (page) => page.getByTestId('confirm-dialog');
/** いまフォーカスのある要素の data-testid・読み上げ名 */
const focused = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return el ? `${el.getAttribute('data-testid') ?? ''}|${el.getAttribute('aria-label') ?? el.textContent ?? ''}` : '';
  });

// 画面を新しく開く（共通の手 goTo。待つ長さ・見出し・落ち着くまでの待ちはこの画面の e2e の既定）
const open = (page, hash, ready) => goTo(page, hash, { ready: ready, timeout: 30000, h1: false, settleMs: 400 });

/** 出ているダイアログの形（ARIA・フォーカス・裏の inert とスクロールのロック・中央） */
async function shape(page, where) {
  await dialog(page).waitFor({ timeout: 5000 });
  const a = await dialog(page).evaluate((d) => {
    const t = document.getElementById(d.getAttribute('aria-labelledby') ?? '');
    const b = document.getElementById(d.getAttribute('aria-describedby') ?? '');
    const r = d.getBoundingClientRect();
    return {
      role: d.getAttribute('role'),
      modal: d.getAttribute('aria-modal'),
      title: t?.textContent ?? '',
      body: b?.textContent ?? '',
      rootInert: document.getElementById('root')?.inert ?? false,
      overflow: getComputedStyle(document.documentElement).overflow,
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
      vw: innerWidth,
      vh: innerHeight,
      inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    };
  });
  check(
    a.role === 'alertdialog' && a.modal === 'true' && a.title !== '',
    `${where}：role=alertdialog・aria-modal・見出しで名前`,
    a,
  );
  check(a.rootInert && a.overflow === 'hidden', `${where}：裏は inert で巻かない`, a);
  check(
    a.inView && Math.abs(a.cx - a.vw / 2) < 4 && Math.abs(a.cy - a.vh / 2) < a.vh / 4,
    `${where}：画面の中央に収まる`,
    a,
  );
  check(
    (await focused(page)).startsWith('confirm-cancel'),
    `${where}：最初のフォーカスは取り消し`,
    await focused(page),
  );
  return a;
}

// ---- 条件の名前（PRD D271）：ふだんは文字・［名前を変える］で入力欄・Enter で決める・Esc で取り消す、必須の条件を消す確認の本文 ----
async function ruleNames(page) {
  await open(page, '/rules', '[data-testid="narrow-rules"]');
  const r0 = (await stored(page)).rules[0];
  const row = page.locator('[data-testid="narrow-rules"] tbody > tr').first();
  check(
    (await row.locator('input:not([type="range"]):not([type="checkbox"])').count()) === 0 &&
      (await row.getByTestId('rule-name').textContent()) === r0.label,
    '条件の名前：ふだんは文字（入力欄にしない）',
  );
  await row.getByTestId('rule-rename').click();
  const input = row.getByTestId('rule-name-input');
  await input.waitFor();
  check(
    (await input.evaluate((el) => el === document.activeElement)) && (await input.inputValue()) === r0.label,
    '［名前を変える］で入力欄（今の名前・フォーカス）',
  );
  await input.fill('取り消す名前');
  await page.keyboard.press('Escape');
  await settle(page);
  check(
    (await stored(page)).rules[0].label === r0.label && (await row.getByTestId('rule-name').textContent()) === r0.label,
    '条件の名前：Esc で取り消すと変わらない',
  );
  check(
    (await page.evaluate(() => document.activeElement?.dataset.testid)) === 'rule-rename',
    '条件の名前：閉じたらフォーカスは［名前を変える］',
  );
  await row.getByTestId('rule-rename').click();
  await row.getByTestId('rule-name-input').fill('新しい名前');
  // 変換中の Enter（かなの確定）では決めない（入力欄のまま・保存しない）
  await row.getByTestId('rule-name-input').evaluate((el) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true, bubbles: true }));
  });
  await settle(page);
  check(
    (await row.getByTestId('rule-name-input').count()) === 1 && (await stored(page)).rules[0].label === r0.label,
    '条件の名前：変換中の Enter では決めない',
  );
  await page.keyboard.press('Enter');
  await settle(page);
  check(
    (await stored(page)).rules[0].label === '新しい名前' &&
      (await row.getByTestId('rule-name').textContent()) === '新しい名前',
    '条件の名前：Enter で決めると保存して文字に戻る',
  );
  // 必須の条件を消す：確認の本文で「守らなければ担当にしない」が無くなることを伝える。取り消すと消えない
  const hardRow = page
    .locator('.rules-table tbody > tr')
    .filter({ has: page.locator('.hard-toggle.is-on') })
    .first();
  const n = (await stored(page)).rules.length;
  await hardRow.getByRole('button', { name: /を消す$/ }).click();
  const a = await shape(page, '必須の条件を消す');
  check(/必須の条件です。.*守らなければ担当にしない/.test(a.body), '必須の条件を消す：確認の本文', a.body);
  await page.getByTestId('confirm-cancel').click();
  await settle(page);
  check((await stored(page)).rules.length === n, '必須の条件を消す：取り消すと消えない');
}

// ---- 条件を消す（#/rules）：Esc・取り消す・背景は何もしない、確定で消える、フォーカスの戻り、Tab が中で回る ----
async function rules(page) {
  await open(page, '/rules', '[data-testid="narrow-rules"]');
  // 組み込みの条件（続く訪問は同じ人。ADR-0121）：行はあるが消すボタンは無く、［条件を追加］の種類にも出ない。帰りの前は自宅に近い人は足せる
  const builtin = (await stored(page)).rules.find((r) => r.type === 'sameClient');
  check(!!builtin, '組み込みの条件：初期データに続く訪問は同じ人がある');
  check(
    (await page.getByRole('button', { name: `条件「${builtin?.label}」を消す` }).count()) === 0,
    '組み込みの条件：消すボタンが無い',
  );
  const addTypes = await page.locator('select option').allInnerTexts();
  check(
    !addTypes.includes('続く訪問は同じ人') && addTypes.includes('帰りの前は自宅に近い人'),
    '組み込みの条件：足す種類に出さない（帰りの前は自宅に近い人は出す）',
    addTypes,
  );
  const before = (await stored(page)).rules;
  const r0 = before[0];
  const btn = page.getByRole('button', { name: `条件「${r0.label}」を消す` });
  await btn.click();
  const a = await shape(page, '条件を消す');
  check(a.title === `条件「${r0.label}」を消しますか？`, '条件を消す：見出しは問い', a.title);
  const ok = page.getByTestId('confirm-ok');
  check(
    (await ok.textContent()) === '消す' && ((await ok.getAttribute('class')) ?? '').includes('btn-danger-solid'),
    '条件を消す：確定は動詞「消す」で危険の色',
  );
  check((await page.getByTestId('confirm-cancel').textContent()) === '取り消す', '条件を消す：取り消しは「取り消す」');
  await settle(page, 300);
  await page.screenshot({ path: path.join(OUT_DIR, 'dialog-rules-1400.png') });
  // Tab は中で回る（取り消す → 消す → 取り消す、Shift+Tab で逆）
  await page.keyboard.press('Tab');
  const t1 = await focused(page);
  await page.keyboard.press('Tab');
  const t2 = await focused(page);
  await page.keyboard.press('Shift+Tab');
  const t3 = await focused(page);
  await page.keyboard.press('Shift+Tab');
  const t4 = await focused(page);
  check(
    t1.startsWith('confirm-ok') &&
      t2.startsWith('confirm-cancel') &&
      t3.startsWith('confirm-ok') &&
      t4.startsWith('confirm-cancel'),
    '条件を消す：Tab・Shift+Tab は中で回る',
    [t1, t2, t3, t4],
  );
  // Esc：何も変わらず、押したボタンへ戻る
  await page.keyboard.press('Escape');
  await settle(page);
  check(
    (await dialog(page).count()) === 0 && (await stored(page)).rules.length === before.length,
    '条件を消す：Esc で閉じて何も変わらない',
  );
  check(
    (await focused(page)).includes(`条件「${r0.label}」を消す`),
    '条件を消す：閉じたら押したボタンへフォーカスが戻る',
    await focused(page),
  );
  const rootInert = await page.evaluate(() => document.getElementById('root')?.inert ?? false);
  const overflow = await page.evaluate(() => getComputedStyle(document.documentElement).overflow);
  check(!rootInert && overflow !== 'hidden', '条件を消す：閉じたら inert・巻かないを戻す', { rootInert, overflow });
  // 取り消す
  await btn.click();
  await dialog(page).waitFor();
  await page.getByTestId('confirm-cancel').click();
  await settle(page);
  check(
    (await dialog(page).count()) === 0 && (await stored(page)).rules.length === before.length,
    '条件を消す：「取り消す」で何も変わらない',
  );
  // ボタンのダブルクリック：2回目が背景に当たっても取り消しにしない（開いてすぐ・連続のクリックは無視）
  await btn.dblclick();
  // 「開いてすぐのクリックは無視」の時間を過ぎるまで待つ（時間そのものを見るので固定の待ち。ADR-0041）
  await page.waitForTimeout(400);
  check((await dialog(page).count()) === 1, '条件を消す：ダブルクリックでも確認が残る');
  // 背景を押す（開いてから少したったクリック）
  await page.mouse.click(8, 8);
  await settle(page);
  check(
    (await dialog(page).count()) === 0 && (await stored(page)).rules.length === before.length,
    '条件を消す：背景を押すと取り消し（何も変わらない）',
  );
  // 確定：消える
  await btn.click();
  await dialog(page).waitFor();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await settle(page, 400);
  const after = (await stored(page)).rules;
  check(
    (await dialog(page).count()) === 0 && after.length === before.length - 1 && !after.some((x) => x.id === r0.id),
    '条件を消す：確定（キーボード）で消える',
    after.length,
  );
}

// ---- 条件の重みの保存（ADR-0100。PRD D286）：保存は「調整した重み」（id tuned）に書いて点数の基準にする（2回目は上書き）・
// ［値を入れる］でプリセットの値を下書きに入れる・プリセットの管理は畳んだ中（重みは変えられず初期の3つは消せない）・
// 調整した重みが無く6つあると保存できない ----
async function rulesSave(page) {
  await open(page, '/rules', '[data-testid="narrow-rules"]');
  const d0 = await stored(page);
  const basis0 = d0.presets.find((p) => p.id === d0.scorePresetId);
  const fold = page.getByTestId('preset-fold');
  const section = page.getByTestId('preset-section');
  // プリセットの管理は表の下の畳んだ中（既定で閉じる）。組み方の標準へ戻るは無い
  const order = await page.evaluate(() => {
    const f = document.querySelector('[data-testid="preset-fold"]');
    const tbl = document.querySelector('[data-testid="narrow-rules"]');
    return !!f && !!tbl && !!(tbl.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  check(
    order &&
      (await fold.evaluate((e) => e.tagName === 'DETAILS' && !e.open)) &&
      (await fold.locator(':scope > summary').innerText()).trim() === '考え方（プリセット）の管理' &&
      !(await section.isVisible()) &&
      (await page.getByTestId('rules-back').count()) === 0,
    'プリセットの管理は表の下の「考え方（プリセット）の管理」に畳み、閉じて始まる（組み方の標準へ戻るは無い）',
  );
  // ［値を入れる］：点数の基準のほかのプリセットのボタン
  const fills = await page
    .getByTestId('rules-fill-preset')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-preset')));
  check(
    JSON.stringify(fills) === JSON.stringify(d0.presets.filter((p) => p.id !== basis0.id).map((p) => p.id)),
    '表の上の［値を入れる］：点数の基準のほかのプリセットのボタン',
    fills,
  );
  await fold.locator(':scope > summary').click();
  await section.waitFor();
  check(
    (await section.locator('input[type="range"], input[type="checkbox"]').count()) === 0 &&
      (await section.getByRole('button', { name: /初期値に戻す|基準の重みを写して保存/ }).count()) === 0,
    'プリセットの節：重み・必須の入力欄と「初期値に戻す」「基準の重みを写して保存」が無い',
  );
  check(
    (await section.getByTestId('preset-initial').count()) === 3 &&
      (await section.getByTestId('preset-remove').count()) === 0,
    'プリセットの節：初期の3つに「初期」の札・消すボタンは無い',
  );
  // ADR-0088：点数の基準はプリセットの一覧の各行の丸で選ぶ（別の並びは無い）。基準のプリセットの重みは上の表に寄せる
  const radios = section.getByTestId('score-ruler-radio');
  check(
    (await radios.count()) === d0.presets.length &&
      (await section.locator('input[type="radio"]').count()) === d0.presets.length &&
      (await section
        .locator(`[data-testid="preset-edit"][data-preset="${basis0.id}"] [data-testid="preset-weights"]`)
        .count()) === 0 &&
      (await section
        .locator(`[data-testid="preset-edit"][data-preset="${basis0.id}"] [data-testid="preset-weights-basis"]`)
        .count()) === 1,
    'プリセットの一覧の各行に点数の基準の丸（プリセットの数だけ）・基準の重みは条件の表に寄せる',
  );
  // 表の重みを1つ動かす → 保存の帯
  const range = page.getByTestId('narrow-rules').locator('input[type="range"]:not([disabled])').first();
  const v0 = Number(await range.inputValue());
  await range.focus();
  await page.keyboard.press(v0 > 0 ? 'ArrowLeft' : 'ArrowRight');
  const confirm = page.getByTestId('rules-draft-confirm');
  await confirm.waitFor();
  check(
    (await confirm.innerText()).trim() === '保存（1件）',
    '保存の帯：主ボタンは「保存（1件）」',
    await confirm.innerText(),
  );
  await confirm.click();
  const a = await shape(page, '重みを保存');
  check(
    a.title === '重みを保存しますか？（1件）' && (await page.getByTestId('rules-draft-name').count()) === 0,
    '保存の確認：見出し「重みを保存しますか？（1件）」・名前の欄は無い',
    a.title,
  );
  // Esc は取り消し（何も書かない・下書きは残る）
  await page.keyboard.press('Escape');
  await settle(page);
  check(
    (await dialog(page).count()) === 0 &&
      (await stored(page)).presets.length === d0.presets.length &&
      (await page.getByTestId('rules-draft-bar').count()) === 1,
    '保存の確認：Esc で何も書かず、下書きは残る',
  );
  await confirm.click();
  await dialog(page).waitFor();
  await page.getByTestId('confirm-ok').click();
  await page.locator('.toast').filter({ hasText: '重みを保存しました。次に組むときから使います' }).waitFor();
  // 保存（localStorage）は少し遅れて書くので、調整した重みが入るまで待つ
  await page.waitForFunction(
    (k) => JSON.parse(localStorage.getItem(k) ?? 'null')?.scorePresetId === 'tuned',
    STORAGE_KEY,
  );
  const d1 = await stored(page);
  const added = d1.presets.find((p) => p.id === 'tuned');
  check(
    d1.presets.length === d0.presets.length + 1 &&
      added?.name === '調整した重み' &&
      d1.presets.at(-1)?.id === 'tuned' &&
      JSON.stringify(d1.presets.find((p) => p.id === basis0.id).weights) === JSON.stringify(basis0.weights) &&
      JSON.stringify(added.weights) !== JSON.stringify(basis0.weights),
    '保存：元のプリセットは変えず、「調整した重み」（id tuned）を足して点数の基準にする',
    { n: d1.presets.length, added: added?.name, score: d1.scorePresetId },
  );
  check(
    (await page.getByTestId('rules-draft-bar').count()) === 0 &&
      (await page.evaluate(() => document.activeElement?.tagName)) === 'H1' &&
      (await page.getByTestId('rules-basis').innerText()).includes('調整した重み'),
    '保存のあと：帯は消え、フォーカスは見出し・今の重みは「調整した重み」',
  );
  // 2回目：［値を入れる］で元のプリセットの値を入れて保存すると、調整した重みを上書きする（プリセットは増えない）
  await page.locator(`[data-testid="rules-fill-preset"][data-preset="${basis0.id}"]`).click();
  await confirm.waitFor();
  const label2 = (await confirm.innerText()).trim();
  check(/^保存（\d+件）$/.test(label2), '［値を入れる］でプリセットの値が下書きに入り、保存の帯が出る', label2);
  await confirm.click();
  await dialog(page).waitFor();
  await page.getByTestId('confirm-ok').click();
  // 保存（localStorage）は少し遅れて書くので、調整した重みが元のプリセットの値になるまで待つ
  const sameAsBasis0 = await page
    .waitForFunction(
      ([k, w]) => {
        const t = JSON.parse(localStorage.getItem(k) ?? 'null')?.presets?.find((p) => p.id === 'tuned');
        return !!t && Object.keys(w).every((x) => JSON.stringify(t.weights[x]) === JSON.stringify(w[x]));
      },
      [STORAGE_KEY, basis0.weights],
      { timeout: 10000 },
    )
    .then(() => true)
    .catch(() => false);
  const d1b = await stored(page);
  const tuned2 = d1b.presets.find((p) => p.id === 'tuned');
  check(
    d1b.presets.length === d1.presets.length && d1b.scorePresetId === 'tuned' && !!tuned2 && sameAsBasis0,
    '2回目の保存は「調整した重み」を上書きする（プリセットは増えない）',
    { n: d1b.presets.length, score: d1b.scorePresetId },
  );
  // 調整した重みは消せる（基準を消すと基準はバランスへ）
  const row = section.locator('[data-testid="preset-edit"][data-preset="tuned"]');
  await row.locator('summary').click();
  await row.getByTestId('preset-remove').click();
  const r = await shape(page, 'プリセットを消す');
  check(r.body.includes('点数の基準は「バランス」に移り'), 'プリセットを消す：基準がバランスへ移ると知らせる', r.body);
  await page.getByTestId('confirm-ok').click();
  await page.waitForFunction(
    ([k, n]) => (JSON.parse(localStorage.getItem(k) ?? 'null')?.presets?.length ?? 0) === n,
    [STORAGE_KEY, d0.presets.length],
  );
  const d2 = await stored(page);
  check(
    d2.presets.length === d0.presets.length && d2.scorePresetId === 'balance',
    'プリセットを消す：消えて基準はバランス',
    d2.scorePresetId,
  );
  // 行の丸で点数の基準を替え、戻す（ADR-0088）
  const second = d2.presets[1];
  const waitRuler = (id) =>
    page
      .waitForFunction(
        ([k, v]) => JSON.parse(localStorage.getItem(k) ?? 'null')?.scorePresetId === v,
        [STORAGE_KEY, id],
        {
          timeout: 10000,
        },
      )
      .then(() => true)
      .catch(() => false);
  await section.locator(`[data-testid="score-ruler-radio"][value="${second.id}"]`).check();
  const switched = await waitRuler(second.id);
  await section.locator('[data-testid="score-ruler-radio"][value="balance"]').check();
  check(switched && (await waitRuler('balance')), '行の丸で点数の基準を替えられ、戻せる', second.id);
  // 調整した重みが無く6つあるときは保存できない
  await page.evaluate((k) => {
    const d = JSON.parse(localStorage.getItem(k));
    const base = d.presets[0];
    while (d.presets.length < 6)
      d.presets.push({ ...base, id: `full${d.presets.length}`, name: `満杯${d.presets.length}`, note: '' });
    localStorage.setItem(k, JSON.stringify(d));
  }, STORAGE_KEY);
  await open(page, '/rules', '[data-testid="narrow-rules"]');
  await range.focus();
  await page.keyboard.press(v0 > 0 ? 'ArrowLeft' : 'ArrowRight');
  await page.getByTestId('rules-draft-full').waitFor();
  check(
    (await confirm.getAttribute('aria-disabled')) === 'true' &&
      (await page.getByTestId('rules-draft-full').innerText()).includes('プリセットは6つまでです'),
    '調整した重みが無く6つあるとき：保存の主ボタンは押せず、消すよう知らせる',
  );
  await confirm.dispatchEvent('click');
  await settle(page);
  check(
    (await dialog(page).count()) === 0 && (await stored(page)).presets.length === 6,
    '調整した重みが無く6つあるとき：押しても確認を出さない',
  );
  await page.getByTestId('rules-draft-discard').click();
}

// ---- 確認中に「戻る」で別の画面へ：確認が閉じ、外れた画面の続きはデータを書かない ----
async function backWhileAsking(page) {
  await open(page, '/data', 'h1');
  await page.goto(`${BASE}#/rules`);
  await page.getByTestId('narrow-rules').waitFor();
  await settle(page, 400);
  const before = (await stored(page)).rules.length;
  const r0 = (await stored(page)).rules[0];
  await page.getByRole('button', { name: `条件「${r0.label}」を消す` }).click();
  await dialog(page).waitFor();
  await page.goBack();
  await page.waitForURL(/#\/data/);
  await settle(page, 500);
  check(
    (await dialog(page).count()) === 0 && (await stored(page)).rules.length === before,
    '確認中に戻る：確認が閉じ、データが変わらない',
  );
  const rootInert = await page.evaluate(() => document.getElementById('root')?.inert ?? false);
  check(!rootInert, '確認中に戻る：裏の inert が残らない');
}

// ---- 最初の設定をやり直す（#/data）：取り消しで何もしない、確定で最初の設定（2問）へ ----
async function dataReset(page) {
  await open(page, '/data', 'h1');
  check(
    (await page.getByRole('button', { name: 'デモの初期状態に戻す' }).count()) === 0,
    'データの画面に「デモの初期状態に戻す」は無い（最初の設定をやり直すにまとめた）',
  );
  await page.getByTestId('restart-first-run-button').click();
  const a = await shape(page, '最初の設定をやり直す');
  check(/「元に戻す」でも戻せません/.test(a.body), '最初の設定をやり直す：本文（aria-describedby）', a.body);
  await page.getByTestId('confirm-cancel').click();
  await settle(page);
  check((await page.getByTestId('first-run').count()) === 0, '最初の設定をやり直す：取り消すと何もしない');
  await page.getByTestId('restart-first-run-button').click();
  await dialog(page).waitFor();
  await page.getByTestId('confirm-ok').click();
  await page.getByTestId('first-run').waitFor({ timeout: 5000 });
  check(true, '最初の設定をやり直す：確定で最初の設定（2問）が出る');
  await page.getByTestId('first-run-cancel').click();
  await settle(page);
}

// ---- 日の画面の「確定（伝えた）」（#/plan）：取り消しでは未確定のまま、確定で「確定済み」 ----
async function adopt(page) {
  await open(page, '/plan', '.date-switch select');
  await page.getByTestId('confirm-state').waitFor({ timeout: 60000 });
  await settle(page, 600);
  const state = () => page.getByTestId('confirm-state').textContent();
  const s0 = (await state()) ?? '';
  await page.getByTestId('adopt').click();
  const a = await shape(page, '確定（伝えた）');
  check(a.title === 'この担当と時刻を伝えたので、確定しますか？', '確定（伝えた）：見出し', a.title);
  await page.keyboard.press('Escape');
  await settle(page);
  check((await state()) === s0 && !/確定済み/.test(s0), '確定（伝えた）：Esc では確定しない', s0);
  await page.getByTestId('adopt').click();
  await dialog(page).waitFor();
  await page.getByTestId('confirm-ok').click();
  await settle(page, 500);
  check(/確定済み/.test((await state()) ?? ''), '確定（伝えた）：確定で「確定済み」', await state());
}

// ---- 〈スタッフ〉の変更を捨てる（その人の画面の節。PRD D308）：Esc は確認だけを閉じる、捨てて取り消す ----
async function staffDiscard(page) {
  await open(page, '/staff/s1?tab=basic', '[data-testid="person-sec"]');
  const basic = page.locator('[data-testid="person-sec"][data-section="basic"]');
  await basic.getByTestId('sec-edit').click();
  const email = basic.locator('input[type="email"]').first();
  await email.waitFor();
  await email.fill('dialog@example.com');
  // 節の Esc → 確認
  await email.press('Escape');
  const a = await shape(page, '変更を捨てる');
  check(a.title === '変更を捨てますか？', '変更を捨てる：見出し', a.title);
  check(
    (await page.getByTestId('confirm-cancel').textContent()) === '編集を続ける',
    '変更を捨てる：取り消しは「編集を続ける」',
  );
  // 確認の Esc は節に渡さない（節は直したまま・入力はそのまま）
  await page.keyboard.press('Escape');
  await settle(page);
  check(
    (await dialog(page).count()) === 0 &&
      (await basic.getByTestId('sec-save').count()) === 1 &&
      (await email.inputValue()) === 'dialog@example.com',
    '変更を捨てる：確認の Esc は確認だけを閉じ、編集が続く',
  );
  // 取り消し → 捨てる
  await basic.getByTestId('sec-cancel').click();
  await dialog(page).waitFor();
  check((await page.getByTestId('confirm-ok').textContent()) === '捨てる', '変更を捨てる：確定は「捨てる」');
  await page.getByTestId('confirm-ok').click();
  await settle(page, 400);
  const s1 = (await stored(page)).staff.find((s) => s.id === 's1');
  check(
    (await basic.getByTestId('sec-save').count()) === 0 && s1.email !== 'dialog@example.com',
    '変更を捨てる：確定で読むだけに戻り、保存しない',
  );
}

// ---- 狭い画面（390×844）と印刷 ----
async function narrow(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/items', 'table');
  const del = page.getByRole('button', { name: /を消す$/ }).first();
  await del.click();
  await shape(page, '390px・選択肢を消す');
  const box = await dialog(page).boundingBox();
  const btns = await page.locator('.confirm-actions .btn').evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { l: r.left, r: r.right, w: r.width };
    }),
  );
  check(box && box.x >= 0 && box.x + box.width <= 390, '390px：横にはみ出さない', box);
  check(btns.length === 2 && btns.every((b) => b.w > 200), '390px：ボタンは幅いっぱいに縦に並ぶ', btns);
  await settle(page, 300);
  await page.screenshot({ path: path.join(OUT_DIR, 'dialog-items-390.png') });
  await page.emulateMedia({ media: 'print' });
  check(!(await dialog(page).isVisible()), '印刷では出さない');
  await page.emulateMedia({ media: 'screen' });
  await page.getByTestId('confirm-cancel').click();
  await settle(page);
  check((await dialog(page).count()) === 0, '390px：取り消すで閉じる');
}

const steps = pagePerStep({
  // 確認には答えず、ネイティブのダイアログ（confirm・alert・prompt）が出たら失敗
  open: (browser) => openContext(browser, { viewport: { width: 1400, height: 1000 }, confirms: false }),
  steps: [ruleNames, rules, rulesSave, backWhileAsking, dataReset, adopt, staffDiscard, narrow],
  label: (name) => `${name}：途中で止まった`,
  after: (name, { dlg }) => check(dlg.native.length === 0, `${name}：ブラウザのダイアログを出さない`, dlg.native),
});

module.exports = { steps };
if (require.main === module) runSteps(steps);
