# docs の索引

訪問ルートAI × GTFS（アーバンデータチャレンジ2026 応募版）の文書。知りたいことに当たるファイル・節だけを読む。

- ベースライン：`katahimo/visit-route-demo` @ 9399d36 を複製し、公共交通（GTFS）の移動時間を足した時点（2026-11-15）。ADR-0001〜0114 はデモ版から引き継いだ判断、0115 から UDC2026 で足した判断。ADR・D番号はコードが参照するので振り直さない

- どの文書も今の仕様だけを書く。経緯は git、判断の理由は ADR
- 食い違ったら：契約は `src/contracts/`、要件は `prd.md`（＋ `prd/`）、設計は `design.md`（＋ `design/`）が正

## 目的別

| 知りたいこと | 読むファイル |
|---|---|
| 作業のルール・コマンド・ディレクトリ構成 | [../AGENTS.md](../AGENTS.md) |
| 何を作るか・やらないこと・D番号の要件 | [prd.md](prd.md) §3 の索引 → テーマ別の `prd/*.md` を1つ |
| 全体図・コンポーネントの責務・データの持ち主 | [design.md](design.md) §3・§4 |
| 型・データの版・エラー・費用（契約） | [design.md](design.md) §5 → [design/contracts.md](design/contracts.md)。正は `src/contracts/` |
| 画面の仕様（ルート・部品・文言・data-testid） | [design/pages.md](design/pages.md) → 画面別の `design/pages-*.md` |
| 公共交通（GTFS）の移動時間・公共交通で行けない組・移動の診断 | [design.md](design.md) §4「transit」・[prd/contact.md](prd/contact.md) の D451〜D456・ADR-0115〜0119 |
| UDC2026 の過去の受賞作・兵庫県の現状の調査と応募の筋書き | [udc2026.md](udc2026.md) |
| なぜその案にしたか | [adr/](adr/)（下の一覧） |
| まだ決まっていないこと | [design.md](design.md) §8・[prd.md](prd.md) §8 |
| e2e の走らせ方・書き方 | [e2e.md](e2e.md) |
| 事業所向けの取扱説明書（型ごと。名簿・予約の CSV の取り込み・デモ例） | 訪問介護・移動支援 [manual/取扱説明書_訪問介護.md](manual/取扱説明書_訪問介護.md)・訪問看護 [manual/取扱説明書_訪問看護.md](manual/取扱説明書_訪問看護.md)・ベビーシッター [manual/取扱説明書_ベビーシッター.md](manual/取扱説明書_ベビーシッター.md)（サンプル CSV は `manual/samples/`） |
| 取扱説明書の Web 版（訪問看護） | md から `scripts/build-manual.mjs` が作る（枠は `manual/web/`。公開先 `/manual/nursing/`。`?to=名前` で表紙に「〇〇様向け」。ADR-0128） |

## 画面別の設計（design/）

| ファイル | 中身 |
|---|---|
| [pages.md](design/pages.md) | 共通事項・ルート一覧・確認ダイアログ・機能の入り切り |
| [pages-nav.md](design/pages-nav.md) | メニュー・下のタブ・引き出し・要対応の帯・設定のタブ・Ctrl+Z・パレット |
| [pages-common.md](design/pages-common.md) | 右の欄・予定の共通の部品・訪問の札・訪問の詳細の欄・名前の吹き出し・用語・メール・道順 |
| [pages-bars.md](design/pages-bars.md) | 3段の時間帯のバー |
| [pages-progress.md](design/pages-progress.md) | 月の進み具合の帯・日の状態の共通フック |
| [pages-plan.md](design/pages-plan.md) | 日の予定 |
| [pages-plan-absence.md](design/pages-plan-absence.md) | 欠勤・キャンセル・振り直し・連絡の一覧 |
| [pages-month.md](design/pages-month.md) | 月の予定・まとめて確定・希望休・印刷 |
| [pages-week.md](design/pages-week.md) | 週の予定 |
| [pages-vacancy.md](design/pages-vacancy.md) | 空き状況・問い合わせの試算・案内文 |
| [pages-transit.md](design/pages-transit.md) | 移動の診断（公共交通で行き来できる範囲・地区ごとの集計） |
| [pages-basics.md](design/pages-basics.md) | 予定と相性の表（〈利用者さん〉のタブ） |
| [pages-clients.md](design/pages-clients.md) | 〈利用者さん〉・〈スタッフ〉の一覧と画面・住所・名簿・絞り込み |
| [pages-compat.md](design/pages-compat.md) | 相性の表 |
| [pages-staff.md](design/pages-staff.md) | 〈スタッフ〉・勤務時間・勤務の見込み |
| [pages-rules.md](design/pages-rules.md) | 条件の重み・プリセットの管理・訪問の種類・項目・案の比較 |
| [pages-arrange.md](design/pages-arrange.md) | 担当を組む（範囲を選んで AI で組む・提案の帯） |
| [pages-data.md](design/pages-data.md) | データ（控え・Excel・初期化・片づけ）・管理者設定 |
| [mail-schedule.md](design/mail-schedule.md) | メールの予約送信（GAS との契約） |
| [contracts.md](design/contracts.md) | 契約の詳細（データの形・条件・振り直し・繰り返し・Excel など） |

## ADR 一覧

0120〜0127 は visit-route-demo の ADR-0115〜0122（9399d36 以降の変更）を 2026-11-28 に取り込み、番号を振り直したもの。同じ取り込みで PRD の D451〜D488 も D457〜D494 に振り直した（本文の参照も同じ番号に直した）。

| 番号 | 決めたこと |
|---|---|
| [0001](adr/0001-browser-only-github-pages.md) | ブラウザ完結の静的サイト（公開先は 0071） |
| [0002](adr/0002-flexible-matching-rules.md) | 項目＋条件の型＋重み0〜5＋必須 |
| [0003](adr/0003-js-annealing-solver.md) | Web Worker 上の焼きなまし |
| [0004](adr/0004-ai-plan-as-base-with-pins.md) | AI の提案を土台に手直し・ピン |
| [0005](adr/0005-compare-ai-runs-by-parameters.md) | 条件を変えた AI の提案どうしで比べる |
| [0006](adr/0006-excel-template-import-export.md) | Excel の書き出し・読み込み |
| [0007](adr/0007-score-out-of-100.md) | 点数を100点満点に |
| [0008](adr/0008-editable-presets-auto-runs.md) | プリセットを編集できるデータに |
| [0009](adr/0009-merge-schedule-and-plan.md) | 日の予定を1画面に |
| [0010](adr/0010-score-ruler-fixed.md) | 点数の物差しを基準のプリセットで固定 |
| [0011](adr/0011-same-day-absence-reassign.md) | 当日の欠勤の振り直し（案A・案B） |
| [0012](adr/0012-monthly-plan-patterns-visit-types.md) | 訪問の種類と繰り返し |
| [0013](adr/0013-monthly-nth-weekday-client-leaves-visit-notes-vacancy-notice.md) | 第N曜日・休み・決まりごと・案内文 |
| [0014](adr/0014-allowed-staff-requested-off-month-print.md) | 担当を限る・希望休・月の印刷 |
| [0015](adr/0015-offboarding-workload-client-stage-same-day-cancel.md) | 退職の振り直し・勤務の見込み・段階・当日キャンセル |
| [0016](adr/0016-postal-code-and-address-search.md) | 郵便番号・住所の検索（押したときだけ） |
| [0017](adr/0017-mail-via-mailto.md) | メールは mailto: |
| [0018](adr/0018-google-maps-route-links.md) | 道順は Google マップのリンク |
| [0019](adr/0019-nav-grouped-by-person.md) | 人ごとにまとめる（廃止） |
| [0020](adr/0020-roster-excel-import-export.md) | 名簿で予定を消さずに人を足す・直す |
| [0021](adr/0021-client-filter-area.md) | 〈利用者さん〉の絞り込み・地区 |
| [0022](adr/0022-compat-page-details-and-filters.md) | 詳細の吹き出しと相性の絞り込み |
| [0024](adr/0024-mobile-nav-and-week-client-default.md) | スマホのメニュー・週の初期値 |
| [0025](adr/0025-task-first-navigation-home.md) | やりたいことから入る導線 |
| [0026](adr/0026-custom-confirm-dialog.md) | 独自の確認ダイアログ |
| [0027](adr/0027-task-ordered-menu-command-palette.md) | 用途順のメニュー・コマンドパレット |
| [0028](adr/0028-feature-toggles-by-admin.md) | 機能の入り切り |
| [0029](adr/0029-e2e-playwright-test-runner-ci.md) | e2e を @playwright/test と CI で |
| [0030](adr/0030-reassign-and-undo-without-drag.md) | ドラッグ以外の担当替え |
| [0031](adr/0031-month-bulk-confirm-and-seed-plans.md) | 問題の無い日をまとめて確定 |
| [0032](adr/0032-protect-data.md) | データを守る（控え・片づけ・知らせ） |
| [0033](adr/0033-narrow-tables-as-cards.md) | 狭い画面の表をカードに |
| [0034](adr/0034-screen-names-and-five-menu-groups.md) | 画面名・欠勤の入口の呼び名 |
| [0035](adr/0035-rules-page-edits-score-basis.md) | 条件の重み＝点数の基準を直す |
| [0036](adr/0036-page-header-and-button-tiers.md) | 見出しの型・ボタンの3段 |
| [0037](adr/0037-term-hint-info-icon.md) | 用語の説明は ⓘ |
| [0038](adr/0038-sudden-contact-step.md) | 欠勤の欄の連絡の段（段の数は 0082） |
| [0039](adr/0039-split-heavy-pages-and-map.md) | 重い画面と地図のチャンク分け |
| [0041](adr/0041-e2e-steps-soft-checks-web-first-waits.md) | e2e の段・やわらかい確かめ・待ち |
| [0042](adr/0042-month-batch-outside-page.md) | 範囲の計算を画面の外で |
| [0044](adr/0044-next-step-first-and-show-result.md) | 次の一手を1つ・確定の前に結果 |
| [0045](adr/0045-show-less-menu-settings-tour.md) | 設定のタブ・「その他 ▾」 |
| [0046](adr/0046-week-make-confirm-attention-unmade.md) | 週の予定で確定 |
| [0047](adr/0047-compat-to-people-settings-order.md) | 相性を人の側へ・設定の先頭 |
| [0048](adr/0048-rules-weight-draft-and-confirm.md) | 条件の重みを下書きと確定に |
| [0050](adr/0050-staff-mark-and-icon.md) | 〈スタッフ〉の印とアイコン |
| [0051](adr/0051-visit-panel-and-ux-stages.md) | 訪問の詳細の欄を1つに |
| [0052](adr/0052-person-page-schedule-and-sections.md) | 人の画面を全画面・節ごとの保存に |
| [0053](adr/0053-visit-owns-staff-proposals-and-told.md) | 担当は訪問に・AI は提案・確定は伝えた内容 |
| [0054](adr/0054-schedule-shared-parts-menu-six-global-undo.md) | 予定の共通の部品・全体の元に戻す |
| [0055](adr/0055-mobile-day-list-keyboard-search-five-stages-done.md) | スマホの日ごとのリスト・キー・パレット |
| [0056](adr/0056-shared-visit-parts-select-keys-drop.md) | 印・選ぶ・キー・落とし先の共通の部品 |
| [0057](adr/0057-visit-chip-sizes-and-containers.md) | 札の3段と入れ物 |
| [0058](adr/0058-schedule-toolbar-same-place-more-month-only.md) | 操作の行の位置をそろえる |
| [0059](adr/0059-mail-confirms-day-keep-leg-routes.md) | 日のメールで確定 |
| [0060](adr/0060-schedule-nav-row-same-for-month-week-day.md) | 予定のナビの行 |
| [0062](adr/0062-standard-week-and-two-modes.md) | 組み方の標準（画面は廃止。0100） |
| [0063](adr/0063-ai-only-in-standard-manual-schedule.md) | AI は「予定を組む」に、予定は手で |
| [0064](adr/0064-day-three-choices-until-standard.md) | 日の考え方ごとの案（廃止） |
| [0065](adr/0065-standard-flow-one-path-rules-under-arrange.md) | 標準を決める道を1本に（廃止。0100） |
| [0066](adr/0066-arrange-steps-one-at-a-time-rules-behind-standard.md) | 予定を組むを1段ずつ（廃止。0100） |
| [0067](adr/0067-arrange-basics-first-people-under-arrange.md) | 基本情報の段・組み直しの知らせ（廃止。0100） |
| [0068](adr/0068-roster-io-on-lists-with-csv.md) | 名簿の入出力を一覧へ・CSV |
| [0069](adr/0069-scheduled-mail-via-org-gas.md) | メールの予約送信（事業所の GAS） |
| [0070](adr/0070-trait-columns-per-option-and-start-year.md) | 特性を選択肢ごとの列に・開始年 |
| [0071](adr/0071-cloudflare-workers-hosting.md) | 公開先を Cloudflare Workers に |
| [0072](adr/0072-auto-arrange-on-input-expert-features.md) | 入れた分だけ自動で組む・エキスパート機能 |
| [0073](adr/0073-first-run-two-questions-auto-settle-less-on-screen.md) | 最初の2問・決まった予定・例外だけ見せる |
| [0074](adr/0074-expert-on-screens-built-on-expert-off.md) | エキスパート機能が入の画面も切の作りに |
| [0075](adr/0075-other-software-csv-forms.md) | ほかのソフトの CSV を形の一覧で |
| [0076](adr/0076-roster-import-then-place-all.md) | 名簿の読み込み後にまとめて地図に置く（ADR-0094 で置き換え） |
| [0077](adr/0077-attention-band-arrange-and-go.md) | 要対応の帯から担当なしを組む |
| [0078](adr/0078-vacancy-in-menu.md) | 空き状況をメニューに（下のタブは 0080） |
| [0079](adr/0079-demo-starts-arranged-month-exceptions-only.md) | デモは組み終えて始め、月のマスは例外だけ |
| [0080](adr/0080-vacancy-one-question-mobile-tab.md) | 空き状況はチップで聞き答えを先頭に・スマホの下のタブ |
| [0081](adr/0081-next-month-check.md) | 月の終わりに来月の確認を1行で |
| [0082](adr/0082-absence-two-steps-first-visit-notes.md) | 欠勤・キャンセルを2段・初めての訪問先に決まりごと |
| [0083](adr/0083-add-plan-start-date-and-text-buttons.md) | 予定を入れるに開始日と毎月・文字のボタン・スマホ画面の日送り |
| [0084](adr/0084-paste-absences-and-cancels.md) | 貼り付けた連絡から欠勤・キャンセル・休みをまとめて入れる |
| [0085](adr/0085-chat-copy-one-tap.md) | 日の予定をチャット用の文にして1タップでコピー |
| [0086](adr/0086-basic-template-monthly-and-visit-notes.md) | 「基本」のひな形に毎月の第N曜日と決まりごと |
| [0087](adr/0087-compat-table-lighter.md) | 相性の表は残し、マスを押すと出る選ぶ欄1つにして凡例・絞り込みを畳む |
| [0088](adr/0088-expert-trim-duplicates.md) | エキスパート機能の重なった入口・表示を1つに寄せる |
| [0089](adr/0089-band-late-split-rearrange-exceptions-tell-clean-days.md) | 帯の重なりと間に合わないを分け・要対応も組み直し・要対応が残る日は伝えた扱いにしない |
| [0090](adr/0090-plan-csv-template-export-import.md) | 予定の CSV（テンプレート・書き出し・読み込み）を「予定を入れる」から |
| [0091](adr/0091-basic-template-excel-offboard-client-leave.md) | 「基本」のひな形に Excel の入出力・退職・担当替え・〈利用者さん〉の休み |
| [0092](adr/0092-demo-entry-three-uses-template-names-settings-layout.md) | 最初の2問の問2を使い方4つに・ひな形の名前と並び・機能のグループ・やり直しはデータの画面へ |
| [0093](adr/0093-arrange-without-locations.md) | 位置が未登録でも担当を組む（移動は30分とみる） |
| [0094](adr/0094-auto-place-after-roster-import.md) | 名簿を読み込んだら住所から自動で地図に置き、位置の無い人を一覧で扱う |
| [0095](adr/0095-oneoff-staff-default-hours.md) | 単発の予約では新しい〈スタッフ〉の既定の勤務を毎日 7:00〜22:00 にし、勤務に入らない予約を読み込み前に知らせる |
| [0096](adr/0096-far-client-travel-minutes.md) | 遠方の〈利用者さん〉に手で決める移動時間（片道・分）と遠方（出張）の印 |
| [0097](adr/0097-quiet-travel-in-day-timeline-and-undo-icons.md) | 日の時間軸に移動の分数を控えめに戻す・予定の操作の行にアイコンだけの［元に戻す］［やり直す］ |
| [0098](adr/0098-unassigned-reason-guide.md) | 担当なしの訪問の組めない理由を型に分け、直し方と直す画面を案内する |
| [0099](adr/0099-month-cells-same-for-expert-on-off.md) | 月のマスはエキスパート機能の入切で同じ表示（ADR-0079 の月のマスを置き換え） |
| [0100](adr/0100-remove-standard-edit-rules-from-menu.md) | 組み方の標準を廃止し、条件の重みをメニューから直接直す |
| [0101](adr/0101-osrm-road-travel-time.md) | 車の移動時間を OSRM の道路の所要から取る |
| [0102](adr/0102-release-notice-keep-data-remove-tour.md) | デモの更新を最初の2問の画面で知らせ「今のデータを使い続ける」を上に・案内ツアーをなくす |
| [0103](adr/0103-history-buttons-and-plan-map-always.md) | 上の帯に「戻る」「進む」・日の予定の地図を入切とも全幅のカードに・選択肢の多い特性を全幅の列に |
| [0104](adr/0104-ci-e2e-on-label.md) | CI の e2e は PR に「e2e」のラベルを付けたときだけ・perf は手動と夜間・記録は失敗のときだけ3日 |
| [0105](adr/0105-client-place2-term.md) | 〈利用者さん〉に期間つきの訪問先（住所2）を持ち、訪問の日で訪問先を選ぶ |
| [0106](adr/0106-mail-excel-always-on.md) | メールと Excel の入出力を入り切りせず、いつも入にする |
| [0107](adr/0107-staff-off-from-google-calendar.md) | 〈スタッフ〉の休みを Google カレンダーの書き出し（zip）から毎日取り込み、カレンダーから入れた欠勤を合わせる |
| [0108](adr/0108-imports-mirror-source.md) | 予約・名簿・休みのファイルの読み込みは総入れ替え（予約システム・カレンダーを写す）と、読み込みのあとの自動の組み |
| [0109](adr/0109-qualification-options-from-ledger.md) | 資格・研修の選択肢は職員台帳から足す |
| [0110](adr/0110-place-runner-app-wide.md) | 住所からの位置の検索はアプリで1つの入れ物で続け、予定のある人から探して組む |
| [0111](adr/0111-rearrange-off-visits-on-settled-days.md) | 休みの人の訪問は、決まった日（伝えた日）でも自動で組み直し、希望休のあとも自動で組む |
| [0112](adr/0112-storage-space-for-slides.md) | 説明用スライドの iframe は `?space=` の接頭辞で保存領域を分け、普段のデータを壊さない |
| [0113](adr/0113-backup-before-rebuild.md) | 今のデータがあるときは、控えを書き出すまで作り直せない（最初の2問・例外の画面） |
| [0114](adr/0114-screen-feedback.md) | 画面への意見をボタンで残し（その画面を撮る）、パスワードで閉じた1つのファイルにまとめて送ってもらう |
| [0115](adr/0115-transit-gtfs-table.md) | 公共交通の移動時間を GTFSデータリポジトリの時刻表から端末の中で計算する（送るのは都道府県とフィードの ID だけ） |
| [0116](adr/0116-transit-unreachable-fallback.md) | 公共交通で行けない組を表に印し、〈スタッフ〉ごとのバスで行けないときの手段で計る（移動の行列を人ごとに） |
| [0117](adr/0117-transit-diagnosis-page.md) | 移動の診断の画面と、地区ごとの集計（名前なし）の要約・CSV |
| [0118](adr/0118-kyoto-odpt-parking-car-vs-bus.md) | デモの舞台を京都市へ・車の駐車の分・バスと車の比べ・ODPT の出典の通知 |
| [0119](adr/0119-parking-permit-list.md) | 車で回る訪問を警察署ごとにまとめ、駐車許可の一覧表の形で書き出す |
| [0120](adr/0120-preview-url-and-rollback.md) | 本番を変えずに確かめる確認用 URL（PR に「preview」のラベル）と、本番を前の版に戻す手動のジョブを deploy.yml に持つ |
| [0121](adr/0121-chain-visits-evening-home-fixed-start.md) | 続く訪問は同じ人（組み込みの条件）・夕方は自宅に近い人の条件と、開始時刻をずらさない機能のスイッチ |
| [0122](adr/0122-pattern-list-end-time-referrer-person-input-toggles.md) | 今の繰り返しが分かる一覧（前の中身は消さず畳む・いつから／いつまでの札）・所要と終わりの時刻を相互に入れる・紹介元の相談員・〈利用者さん〉の特性と時間の決め方の入り切り |
| [0123](adr/0123-map-dock-and-contact-switches.md) | 右下の浮かせた地図は勝手に開かず開け閉めを覚える・〈利用者さん〉への訪問連絡と変更の連絡の住所を機能の入り切りに |
| [0124](adr/0124-vacancy-weekly-strip.md) | 空き状況の答えのカードの下に、曜日ごとの空きの帯（色・数字・印の文）を常に出す |
| [0125](adr/0125-companion-visits-and-copy.md) | 2人体制・研修同行は同じ時刻の訪問をもう1件（省略可の印 `accompany`）で表し、訪問の詳細の欄の［この訪問をコピー］から足す |
| [0126](adr/0126-home-near-before-end-and-setting-set-link.md) | 帰りの前は自宅に近い人（勤務の終わりの N分前から。条件の行で決める）と、設定のひな形を `#/settings?apply=<ID>` のリンクで確認して適用する |
| [0127](adr/0127-release-backup-and-setting-set-steps.md) | 更新のときに前のデータを1世代の控えへ自動で残し（データの画面から戻せる）、設定のひな形のリンクを ①控え ②変わる設定 ③適用 の手順の画面にする（更新の知らせは出さない） |
| [0128](adr/0128-web-manual-from-markdown.md) | 操作説明は取扱説明書の md から作る Web 版にし、スライドは消す |
| [0129](adr/0129-keep-other-columns-in-memo.md) | 訪問看護の記録のソフトの名簿は、名簿の欄に無い列もメモに残す（〈スタッフ〉にメモを足す） |
| [0130](adr/0130-first-run-by-industry-and-web-manuals.md) | 最初の2問の問2を業種の4つ（ベビーシッター・家事代行・訪問介護・訪問看護）にし、業種ごとの Web 取説をメニューから開く |
| [0131](adr/0131-visits-that-need-a-car.md) | 今の担当表の区間を、公共交通で回れる・車が要るに分ける |
| [0132](adr/0132-transit-time-bands-for-diagnosis.md) | 公共交通の所要の表に時間帯ごとの所要を足し、移動の診断でだけ見る |
| [0133](adr/0133-real-departures-for-demo.md) | 実際の便の時刻を、デモの地点の組だけ表にして持つ |
| [0134](adr/0134-kyoto-subway-city-open-data.md) | 地下鉄の時刻表は京都市オープンデータの CSV（CC BY 4.0）から作る |
| [0135](adr/0135-day-first-and-one-person-rides.md) | 起動は日の予定・乗り継ぎは選んだ1人と吹き出し |
| [0136](adr/0136-ride-paths-on-map.md) | 選んだ1人の乗り継ぎを道に沿って地図に描く |

## 文書の保ち方

`.claude/skills/solo-architecture-design/` の「設計書を育てる」に従う。追記を重ねず該当の節を書き直す。
検査：`python3 .claude/skills/solo-architecture-design/scripts/check_design.py docs/design.md`
