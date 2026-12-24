# 画面共通の部品

> この部品のファイル：`src/components/ui.tsx`・`FieldError.tsx`・`usePanelFoot.ts`・`floating.ts`・`MapDock.tsx`・`Toast.tsx`・`DetailPopover.tsx`・`PersonPopover.tsx`・`personDetail.tsx`・`Term.tsx`・`EmptyNext.tsx`・`mailParts.tsx`・`mapsLinks.tsx`、`src/pages/mailPanels.tsx`、`src/components/visitParts.tsx`（`visitParts.css`）・複数選択の帯の処理 `useSelectionBar.ts`・日ごとのリストの押し方 `useDayListPress.ts`（`src/lib/swipe.ts`）・欄のフォーカス `useSidePanelFocus.ts`、`src/components/ScheduleNav.tsx`、`src/lib/scheduleMode.ts`・`visitLook.ts`・`visitSelect.ts`・`visitDrop.ts`・`visitKeys.ts`・`multiEdit.ts`・`panelFit.ts`・`personPopover.ts`・`glossary.ts`・`emptyGuide.ts`・`links.ts`・`mailto.ts`・`mail.ts`・`mapsLink.ts`。関連 ADR：0017・0018・0022・0025・0031・0036・0037・0045・0051・0054〜0057・0060・0069・0073。関連 PRD：D91〜D101・D122〜D126・D173〜D177・D194〜D197・D201〜D209・D226・D236〜D238・D240〜D242・D250〜D252・D276・D339〜D343・D348。
> 画面全体の決まり・確認ダイアログ・機能の入り切りは [pages.md](pages.md)、メニュー・コマンドパレットは [pages-nav.md](pages-nav.md)。

### 画面の見出しとボタンの3段（PRD D236〜D238）

#### `components/ui.tsx` の `PageHeader`

- `lead`（`p.page-lead`）は `word-break: auto-phrase`・`text-wrap: pretty` で、390px で折り返しても語の途中で切らず、最後の行に1〜2字だけ残さない
- `PageHeader({ icon, title, lead?, actions?, nav? })`：`header.page-head` の中に1段目 `.page-head-row`（アイコン `.page-icon` 38px・`.page-title`（h1 と `p.page-lead`）・右の `.page-actions`）、`nav` があれば2段目 `.page-tabs`
- `lead` は「この画面でやること」の1行（長い説明は `Hint` に畳む）。`actions` は主ボタン（塗り）を1つまでと、その左の状態の印（日の予定の「未確定」など）。主ボタンの無い画面は渡さない
- 見出しの右のボタンは上下 9px（`.page-actions .btn:not(.btn-small)`）で、見出しの段を低くする
- 狭い画面では右の `.page-actions` が題名の下へ折り返す（`flex-wrap`。題名は `min-width: 200px`）

#### `components/ScheduleNav.tsx`（予定の上のナビの行。PRD D347・D348）

- 月・週・日の予定の `PageHeader`（題名・1行の説明だけ。`nav` も `actions` も渡さない）のすぐ下に置く1行（`div.sched-nav`・data-testid `sched-nav`・`data-view`＝`month|week|day`）。［月｜週｜日］は見出しの下ではなくこの行の中。並びは ①「今日」（`btn btn-small`・`sched-today`。今日を含む期間を見ていれば押せない）②`.period-switch`（‹ `icon-btn`・期間の `select`・› `icon-btn`。日だけ `.date-switch` も付ける）③`ViewSwitch` ④右に `actions`（`.sched-nav-actions`。日：状態の印・メールで送る・確定、週：メールで送る・まとめて確定、月：無し）
- `ScheduleNav({ current, today, prev, next, picker, actions? })`：`prev`・`next` は `{ label, onClick, disabled? }`（読み上げ名「前の月／次の月」「前の週／次の週」「前の日／次の日」）、`picker` は `{ label, value, options, onChange, testId? }`（月「月を選ぶ」・`month-title`、週「週を選ぶ」・`week-title`、日「日付」）。`options` は `value` を含めて呼ぶ側が渡す（部品は足さない。日の「今日」はデータに無い日でも選べるので、呼ぶ側が選んだ日を足す）
- 期間の見出し：見ている期間の文を `h2.sched-nav-period` に入れる（`picker` の今の `option` の文）。画面では見えず読み上げだけ（`.sr-only` と同じ）。印刷では見せる（印刷ではナビの行のほかの部分は出さない）
- 送る単位は表示している単位。月はデータの日付の月、週はデータの日付を含む週の月曜、日はデータの日付から選ぶ。日の ‹ › はデータの日付の端で押せない
- 861px 以上は `position: sticky; top: var(--header-h)`（z-index 15・半透明の地とぼかし）。高さ `--sched-nav-h` は `ScheduleNav` が `ResizeObserver` で測って `html` に入れる（決め打ちにしない。中身で2段に折り返すことがある。貼り付かない幅・この行の無い画面では 0）。`html` の `scroll-padding-top: var(--sched-nav-h)` が、巻いて止める要素（`scrollIntoView`・アンカー）を貼り付いた行の裏に入れない。860px 以下は貼り付けず折り返す（600px 以下は右寄せをやめる）。印刷では期間の文（`h2.sched-nav-period`）だけ出し、ほかは出さない

#### `components/ViewSwitch.tsx`（予定の［月｜週｜日］。PRD D59・D237・D347）

- `ScheduleNav` の中に置く（`.sched-nav .view-switch` で枠の切り替えの見た目。今の画面は地の色と太字）。`nav.view-switch`（`aria-label`「予定の表示の切り替え」）の中は `Link`（role=tablist・tab にしない。押すと画面が移るリンクのナビ）
- 今の画面は `aria-current="page"`・太字・地の色（`.view-switch-item.is-on`。色だけに頼らない）。ナビの行の下に1px の線（`.sched-nav`）。ナビの行の外（設定のタブ・人の画面のタブ）では朱の下線 3px

#### ボタンの3段（`styles.css`）

| 段 | クラス | 見た目 | 使う所 |
|---|---|---|---|
| 主 | `.btn.btn-primary` | 濃い朱の塗り・白い文字・下の影 | 1画面に1つ（右の欄は帯の先頭に1つ） |
| 副 | `.btn` | 白地に枠 | ほかの操作の多く。「欠勤・キャンセルを登録」（アイコンだけ朱。`.plan-sudden-btn svg`） |
| ついで | `.btn.btn-text` | 枠と地なし・`--sub` の文字（`--bg` で 5.5・`--primary-soft` で 5.2。枠のボタンより目立たせない）。重ねると下線・`--ink` の文字・`--primary-soft` の地（地の色だけに頼らず下線で分かる）。押せないときは `.btn` の薄さ | 戻す・送るなど、無くても流れが進む操作。日の予定の「元に戻す」「メールで送る」 |

- 押せる所の大きさは3段とも同じ（`.btn` の余白のまま）。戻せない操作の `.btn-danger`（赤い枠と文字）は別
- 1画面に塗りが2つ以上出ない（空き状況は「要約をコピー」、比較は「もう1案作って比べる」、データは「ファイルに書き出す」、一覧の画面は「〜を追加」）

### 右の欄（`SidePanel`）と確定のボタンの帯（PRD D194〜D197）

#### `components/ui.tsx` の `SidePanel`

- 右から出る欄（`narrow` あり）。z-index 1100。広い画面（601px 以上）は高さを内容に合わせる：`.drawer-wrap` に余白 12px（欄の幅は `min(640px, 100%)`・`narrow` は `min(440px, 100%)` で余白の内側に収める。100vw だと 601〜664px ではみ出す）・`align-items: flex-start`、`.drawer` は `height: auto; max-height: 100%`・角丸 12px・全周の影・`overflow: hidden`、`.drawer-body` は `flex: 0 1 auto`。短い欄は内容の高さで上に寄り、長い欄は画面の高さまでで `.drawer-body` が巻き、帯は欄の下に貼り付く。狭い画面（600px 以下）は画面いっぱい。`sheet` を渡すと 600px 以下で下から出る欄（ボトムシート。`.drawer-wrap.has-sheet` は `align-items: flex-end`、`.drawer.is-sheet` は高さを内容に合わせ `max-height: 88%`・上の角を丸め・飾りのつまみ・下から出る動き。広い画面は右の欄のまま）。フォーカス：開いたら最初の入力欄（`focusPanel`）、Tab が中で回る、閉じたら戻す（`returnFocus` で戻り先を差し替えられる）。`useBodyScrollLock`
- 裏の inert：開いたとき body の直下のほかの子（`#root`・メニューの引き出し）を `inertLock`（要素ごとに数えるロック。確認ダイアログ・パレットと同じ）で inert にし、閉じるときは inert を外してから戻り先へフォーカスする。`data-inert-keep` の付いた子（知らせの置き場 `.toast-layer`、用語の説明 `TipBubble`（`Term.tsx`。body の直下に hidden で常駐するので、z-index 1150 で欄（1100）の上に出し、欄の中の用語の説明の上にマウスを移しても消えない））は外す。後から body の直下に出るもの（確認ダイアログ）はロックの外。名前の詳細（`DetailPopover`）は欄の中に出る。欄の上に欄を重ねたら下の欄も inert（数えるので閉じる順にかかわらず戻る）
- `onSubmit`：渡すと `.drawer-body` を `<form noValidate>` にし（無ければ `div`）、内容と帯を包む。帯の保存は `type="submit"`。送信は `submitHandler`（下の「フォームの共通の決まり」）。`form` ⇄ `div` が入れ替わることがあるので、`usePanelFoot` に要素の種類（`bodyKind`）を渡して見張り直す。使う欄：種類、仮押さえ、欠勤・キャンセルの2段目（「次へ」）、訪問の詳細の欄。中に `<form>` を持つ欄（条件の調整のプリセット）には渡さない
- `focusKey`：開いたまま変わったら、`data-return-focus` の要素、無ければ最初の入力欄、それも無ければ欄へフォーカス
- 中の形：見出し（`.drawer-head`。巻く領域の外）＋ `.drawer-body`（巻く領域。`ref`）＞ `.drawer-content.stack`（内容）・`footer.drawer-foot`（`footer` があるときだけ）・`.drawer-foot-end`（番兵。高さ0・`aria-hidden`）
- 帯のある欄はどれも主ボタン（または赤い確定のボタン）を `footer` の先頭に置く

#### `components/usePanelFoot.ts`

- `usePanelFoot(body, foot, end, hasFoot, bodyKind?)`：`bodyKind` が変わっても見張り直す。IntersectionObserver（root は巻く領域・下を 1px 広げる）で番兵が見えていなければ帯の `data-stuck="true"`、見えていれば `"false"`。ResizeObserver で帯の高さを巻く領域の `--drawer-foot-h` に入れる
- `useVisualViewportFit(wrap)`：visualViewport の resize・scroll で `panelFit` の結果を `.drawer-wrap` の `top`・`height`（`bottom: auto`）と html の `--drawer-top` に当て、null なら外す
- `usePanelToastPlace(drawer, head)`：ResizeObserver・resize で見出しの高さ・欄の幅を html の `--drawer-head-h`・`--drawer-w` に、`toastPlace` の結果を `data-drawer-toast` に書く

#### `lib/panelFit.ts`（純粋関数。テストあり）

- `panelFit({ innerHeight, height, offsetTop, scale })`：見えている所が `KEYBOARD_MIN_PX`（80px）以上縮んだら `{ top, height }`、拡大中（scale ≠ 1）・差が小さい・読めない値は null
- `toastPlace(viewportWidth, drawerWidth)`：欄の外が `TOAST_SIDE_MIN_PX`（360px）以上なら `side`、狭ければ `top`

#### CSS（`styles.css`）

- `.drawer-body`：`flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scroll-padding-bottom: calc(var(--drawer-foot-h) + 8px)`
- `.drawer-content`：余白。帯が続くときは下を 8px
- `.drawer-foot`：`position: sticky; bottom: 0`・折り返す・下は `12px + safe-area-inset-bottom`・左右は safe-area。ふだんは欄と同じ背景・透明の線、`[data-stuck="true"]` で `--soft` の背景・線・上向きの影
- 600px 以下：ボタン（`> .btn`）は同じ幅で横に（高さもそろえる）、3つ以上（`:has(> .btn ~ .btn ~ .btn)`）は先頭を全幅・残りは2つずつ、ボタンでない子は1行。見出し・内容・帯の左右を 16px（safe-area）にそろえる
- `.toast` は `pointer-events: none`。欄が開いている間は html の `data-drawer-toast` で置き場所を変える：`top`＝`--drawer-top`＋`--drawer-head-h`＋8px（見出しのすぐ下）、`side`＝`left: calc((100vw - var(--drawer-w)) / 2)`（欄の外の真ん中）
- 印刷の `body:has(.contact-sheet) .drawer-foot`（出さない）

### 浮いている部品とトースト

- 地図の浮かせた表示：`components/MapDock.tsx`（画面の外の地図を右下に浮かせる。ページの地図のカード `target` が見えていないときだけ出す。右下の「地図」のボタンを押したときだけ開き、開け閉めは `store/navOpen` の鍵 `map-dock`（`mapDockOpenKey`）に覚える。選んでも開かない。PRD D472。ADR-0123）。位置は `--map-dock-left`・`--map-dock-top`
- `components/floating.ts`（`FLOATING_EVENT`・`useFloatingEdge(name)`）：知らせ（トースト）は欠勤の振り直しの帯・地図より上に出す（`--reassign-dock-top`・`--map-dock-top`）
- `components/Toast.tsx`：z-index 1200。body の直下の `div.toast-layer[data-inert-keep]` に出す（右の欄の inert に巻き込まれず、欄が開いていても読み上げ・「元に戻す」を押せる。確認ダイアログ・パレットの間は inert）。`toast(msg)` は文だけ（`output.toast`・2.5秒・押しても下へ抜ける）。`toast(msg, { action })` はボタン1つ付き（`.toast.has-action`。文は中の `output`・ボタンだけ押せる・`toastMs`＝6秒から文の長さ（1字 120ms）で延ばし10秒まで・フォーカスがある間・マウスを重ねている間は消さず、両方が外れたら2.5秒で消す。ボタン付きの箱（文の幅だけ）はマウスを受ける（`pointer-events: auto`））。`toast(msg, { action, more, long })`：`more` は action の前に置くもう1つのボタン、`long` は10秒（自動の組みの［理由を見る］。PRD D430）。使う所は全体の「元に戻す」（`components/undo` の `useUndoAction`。data-testid `toast-undo`。戻したあとは「やり直す」 `toast-redo`）と、範囲の AI で組むの終わりの［月の予定を見る］／［週の予定を見る］（`components/batchBand` の `MonthBatchHost`。提案を出したときに日・週・月の予定か（空き状況から始めたなら）空き状況にいれば、提案の帯が見えるのでボタンを付けない。提案が無いときは、担当を組むの画面にいれば付けない）

### フォームの共通の決まり（PRD D250・D251。`components/FieldError.tsx`）

- `FieldError`（`id`・`as`＝`p`（既定）／`span`・`className`・`style`・`testId`・`live`・`token`）：文があれば `.error` で出し、無ければ（null・false・空）何も出さない。見た目は `.error`。入力の誤り・保存や計算の失敗の文はどれもこれで出す
  - `live`（既定 true）：`role="alert"` で出たときに読み上げる。保存を押したときの誤り・計算の失敗だけ。打つたびに検査する欄の誤り（郵便番号・呼び方の重なり・項目と選択肢の名前・条件の下限＞上限と件数・働ける時間帯・欠勤の開始と終了・空き状況の所要・開始日・希望の開始）と、ほかで読み上げる誤り（データの保存の失敗は App の帯）は `live={false}`（欄の `aria-describedby` で読む）。条件の重みの乱数の種・プリセットの名前（打つたびの検査）は `.error` のクラスだけ
  - `token`：保存のたびに作るエラーのオブジェクト。変わったら文の要素を作り直し、同じ文でも読み上げ直す（訪問・〈利用者さん〉・〈スタッフ〉・種類・仮押さえ・定期パターン・休み）
  - `.error` のクラスでも誤りの文でないもの（振り直しの「対応が必要」の見出し・点数の赤字）はそのまま
- `invalidAttrs(invalid, errorId)`：誤りなら `aria-invalid="true"`・`aria-describedby`（誤りの文の id）を返す。文の id は `useId`
- `FormErr`（`{ text, field? }`）・`toFormErr(e)`：契約の検査（zod）の誤りは最初の `path` を `field` に（`lib/common.ts` の `formErrorField`）。画面は `error?.field === 'name'` などで欄に印を付ける
- `RequiredMark`：見出しの横の小さな「必須」の札（`.req-mark`。`aria-hidden`）。入力欄には `required` を付け（フォームは `noValidate` なのでブラウザの吹き出しは出ない）、読み上げに必須と伝える。付けた欄：訪問（日付・〈利用者さん〉・開始時刻・最も遅い開始時刻・所要）、〈利用者さん〉の画面の基本の節の表示名、〈スタッフ〉の画面の基本の節の名前、種類の名前・標準の所要、仮押さえの表示名
- `submitHandler(save)`：`<form onSubmit>` 用。既定の送信を止めて `save` を呼び（Promise も待つ）、次の描画で form の中の誤った欄へフォーカス（`focusFirstInvalid`：保存を止めた誤り（中の `role="alert"` の文）を `aria-describedby` で指す欄を先に、無ければ最初の `[aria-invalid="true"]`。保存できて閉じた form は何もしない）。Enter の暗黙の送信で保存し、`textarea` は改行のまま
- `enterToSave(save)`：小さな入力のまとまり（〈利用者さん〉の画面の繰り返し・終わらせる・休みの `fieldset`）の `onKeyDown`。入力欄の Enter（変換中は除く）を外の form に渡さず、まとまりの保存を呼ぶ
- form にした所：右の欄の `onSubmit`（訪問の詳細の欄も）、人の画面の節（`EditSection`）、呼び方（データの画面）。もともと form：項目の選択肢、プリセットの名前

### 予定の共通の部品（`components/scheduleParts.tsx`・`scheduleParts.css`・`components/undo.tsx`。PRD D327〜D332）

日・週・月の予定は「拡大率」として、同じ見出しの型（`PageHeader`＝題名・1行の説明だけ。［月｜週｜日］は下のナビの行 `ScheduleNav`）と次の部品を並べる。本体（日の時間軸・順番・一覧、週の時間軸・表、月のカレンダー・日ごとの一覧）は各画面に残す。

- `ScheduleToolbar`（日・週・月とも見出しと状態の1行のすぐ下に置く。`div.row.schedule-toolbar`・data-testid `schedule-toolbar`・`data-zoom`＝`day|week|month`。印刷では出さない。600px 以下は1段（折り返さず、ボタンの名前 `.tb-label` を読み上げだけに残してアイコンだけ・押せる所 44px。「その他 ▾」は右端））：入切とも同じ部品 `ToolbarRow` で、主ボタン1つ＋ボタン1つ＋アイコンだけの［元に戻す］［やり直す］（`UndoIconButtons`。数えない補助。PRD D432）＋「その他 ▾」（`plan-more`・`week-more`・`month-more`）＋計算の進み具合（日の振り直しの案B。after）。何を行に残すかは `lib/exceptionView` の `mainTools(zoom, avail, expert)`（入と切の差はそこの1か所）。予定の画面に「AI で組む」は置かない（[pages-arrange.md](pages-arrange.md)）。**入**：月・週＝主「定期の予定を追加」（`toolbar-add-plan`。引き出し `AddPlanPanel`）＋「担当を組む」（`toolbar-assign`。担当を組むの画面 `/arrange?ym=` へのリンク）、日＝主「訪問を1件追加」（`plan-visit-add`）＋「確定（伝えた）」（`adopt`。`AdoptButton`。確定済みの日は枠。スマホは「訪問を1件追加」を「その他 ▾」に入れ、確定が主ボタン）。**切**：主「定期の予定を追加」＋「欠勤・キャンセルを登録」（`sudden-open`。日は欄を開くボタン、週・月は `absenceHref(その日。今日より前なら今日)` へのリンク。`sudden` を切れば出さない。スマホの日は主ボタンなし）。担当なしの訪問を組むのは要対応の帯の［要対応を組む］。**「その他 ▾」の中**（項目が無ければ出さない）：表示の切り替え（日：時間軸・順番・一覧、スマホは日ごとのリスト・順番・一覧、月：カレンダー・日ごとの一覧）・入は欠勤・キャンセルを登録（`sudden-open`。グループ「操作」）・使い方・予定をメールで送る（日は見出し「書き出し」の下に「チャット用にコピー」・「メールで送る」・「印刷」。PRD D419）、最後に入切とも「連絡を貼り付けて入れる」（`paste-open`。`sudden` か `clientLeave` が入のとき。右の欄 `PastePanel`。[pages-plan-absence.md](pages-plan-absence.md)）・印刷・勤務の見込み。日の主ボタンの日の言葉は入切とも `ADD_VISIT_LABEL`（「訪問を1件追加」）、月・週は `planAddLabel`（「定期の予定を追加」。繰り返しを使わないときは「予約を追加」）
- `ProposalBand`（内側の部品。`section.plan-band.schedule-band.proposal-band`・`aria-label="AI の提案"`・data-testid `proposal-band`・`data-kind="range"`）：「提案（名前）：担当が変わる N件（`proposal-moved`）・時刻が変わる M件（`proposal-shifted`）」と［反映する］（主ボタン・`proposal-apply`）［捨てる］（`proposal-discard`）、古いときの文（`proposal-stale`）、差の一覧（`details.reassign-moves-box`・`proposal-moves`）
- `RangeProposalBand`：`lib/monthBatch` の `proposal`（担当を組むの画面で組んだ範囲の提案。1つだけ）を担当を組むの画面と日・週・月の予定に出す。題は「提案（11月・22日分）」、日ごとの差の一覧（summary「変わる訪問を見る（N日）」。変わる日が1日だけなら初めから開く。`proposal-days`。日付 `proposal-day` を押すとその日の日の予定）。日ごとに変わる訪問の一覧（`proposal-changes`・行 `proposal-change`・`data-kind="staff|time"`。`lib/monthBatch` の `proposalDayChanges` の順＝提案での開始の順）：「9:30 山田さん　佐藤さん → 鈴木さん」（担当なしは「担当なし」）・「9:30 山田さん　佐藤さん 9:00 → 9:30（30分遅く）」。反映する前に誰の訪問がどう変わるかを見て決める。提案は範囲の提案の1つの形だけ（考え方ごとの案は担当を組むでは作らない。比べるのは案を比べる）
- `confirmDropProposal(confirmDialog)`：反映していない提案があれば、組み始める前に捨ててよいか独自の確認で確かめる（「捨てて組み始める」「提案を残す」）
- 複数選択：選ぶ側（`useVisitSelection`・`useVisitItem`）は下の「訪問の札の共通の部品」。日の時間軸の帯（`RouteTimeline` の `multi`・`onMulti`）・順番のカード（`VisitCard` の `multi`・`onMulti`）・週の時間軸の帯・表の札と「+N」の一覧の行・月のその日の回の一覧（スマホは下から出る欄）・人の予定表の回で、Shift・Ctrl（mac は ⌘）＋クリック、帯・行にフォーカスして Shift／Ctrl＋Enter で選ぶ・外す。選んだ帯は `.is-multi`（太い縁）と読み上げの「（選択中）」
- `SelectionBar`（`section.selection-bar`・`aria-label="選んだ訪問"`・data-testid `selection-bar`。画面の下に貼り付く `position: sticky`。600px 以下は `.is-sheet`：訪問の詳細の欄と同じ下から出る置き場所（下のタブのすぐ上に `position: fixed`・全幅・上の角を丸める。本文の下を空ける）で、時刻をずらすを出さない（スマホでは動かさない）。印刷では出さない）：「N件を選択」（`selection-count`）・［担当を替える ▾］（`selection-assign`。利用中の〈スタッフ〉。項目 `selection-staff`）・時刻をずらす −30・−15・+15・+30（`selection-shift`・`data-minutes`）・［別の日へ］（`selection-move`。`moveDay` のときだけ。広い画面の月の予定）・［取り消す］（`selection-cancel`。独自の確認）・［選択を外す］（`selection-clear`）。`shift`（既定 true）を false にすると時刻をずらすを出さない（〈スタッフ〉の画面）。`inline` は画面の下に貼り付けず置いた所に出す（`.is-inline`。スマホの月の下から出る欄の中）。どれも「この回だけ」で `lib/multiEdit`（`assignMany`・`shiftMany`・`moveManyToDate`・`cancelMany`）を1回の update（手の名前は「担当を替えました」「M/D（曜）へ移しました」など）。結果は `multiResultText`（「3件の担当を替えました（1件はできませんでした：その日は働かない）」）
- `UndoIconButtons`（`components/undo`。予定の月・週・日の操作の行。`span.tb-undo`・`role="group"`）：アイコンだけの［元に戻す］（`undo-btn`。Undo2）・［やり直す］（`redo-btn`。Redo2）の2つを入切とも常に出す（`icon-btn`。600px 以下は 44px）。aria-label・title は「元に戻す（手の名前）」「やり直す（手の名前）」にキー（Ctrl+Z・Ctrl+Shift+Z）、戻せない・やり直せないときは「（戻せる操作がありません）」と `aria-disabled`（押しても何もしない。フォーカスは落とさない）。「その他 ▾」の中には同じ項目を持たない。PRD D432・ADR-0097
- `UndoButtons`（`components/undo`。人の予定表・担当を組むの画面）：「元に戻す」（`undo-btn`。戻せる手が無ければ `aria-disabled`。title は「「手の名前」を戻します（Ctrl+Z）」）・「やり直す」（`redo-btn`。やり直せる手があるときだけ）。読むのは `lib/history` の `appHistory.state`。押すと store の `undo()`・`redo()` とトースト
- 進み具合の帯（`components/progressBand` の `ProgressBand`）は月の予定だけ。週は1行の状態（`week-status`）、日は見出しの状態の印（`confirm-state`）と「今の担当」の1行（`plan-summary`）

#### `lib/history.ts`・`lib/multiEdit.ts`（純粋関数。テストあり）

- `createHistory(max=50)`：`record(before, after, label?, token?, group?)`（同じなら積まない。同じ token の手は置き換えて2つ積まない。同じ group の続きは直前の手に足す。積むとやり直しは消える）・`peek()`（直前の手）・`undo(current)`・`redo(current)`（戻した先のデータと手の名前）・`clear()`・`state`（`{ undo, redo, undoCount, redoCount }`。知らせは microtask で後へ回す）。`appHistory` はアプリで1つ。`historyKey(e, isMac)`・`isTextTarget(target)`・`historyKeysOn(pathname)`（`/staff-view/:id`・`/month/print` では効かせない）
- `assignMany(data, ids, staffId, today)`・`shiftMany(data, ids, minutes, today)`・`moveManyToDate(data, ids, date, today)`・`cancelMany(data, ids, today)`：消えた・取り消した・今日より前の訪問は理由つきで外す。担当は `assignOnDays`（その日に担当できない人は割り当てない）、時刻は `applyVisitEdit` の「この回だけ」（時間の約束の幅はそのまま）。別の日へは日付だけ変える `applyVisitEdit` の「この回だけ」（時刻・担当はそのまま。今日より前の日へは1件も移さず全部「今日より前の日」、同じ日の訪問は「同じ日」）。`selectionText(n)`・`multiResultText(what, r)`

### `lib/scheduleMode.ts`（組む月とメニューの件数。PRD D349・D355）

組む月の決まりとメニューの件数だけを持つ純粋関数（テストあり）。データは書き換えない。

- `nextYm(today)`・`isLateMonth(today)`（`LATE_MONTH_FROM_DAY`＝15 日以降）・`planYm(today)`：組む月（月の後半は来月、前半は今月）
- `unassignedDayCount(data, ym, today)`：その月の、担当なしの訪問がある日（今日以降・まだ伝えていない日）の数（取り消し・〈利用者さん〉の休みの回は数えない。compile しないので軽い）
- `menuBadges(data, today)`：メニューの件数の印 `{ planUnassignedDays, hasStandard }`（「組む」の「N日」）

### 訪問の札の共通の部品（`lib/visitLook.ts`・`visitSelect.ts`・`visitDrop.ts`・`components/visitParts.tsx`・`visitParts.css`。PRD D339〜D342）

日・週（時間軸・表）・月・人の予定表の帯・行・札が同じ判定と部品を使う（本体は画面ごとに残す）。データは書かない（書くのはキーなら `lib/visitKeys` → `lib/visitOps`、選んだ訪問なら `SelectionBar` → `lib/multiEdit`、ドラッグなら訪問の詳細の欄）。

#### 札の3段と入れ物（PRD D342）

- 訪問の札は3段の大きさ（`l`・`m`・`s`。札の要素に `data-size`）。印（`VisitMarks`・`data-marks`）・選ぶ（`useVisitItem`）・キー（`useVisitKeys`）・ドラッグ（`useVisitDrag`）・全体の元に戻すは3段とも同じ

| 大きさ | 札 | 使う所 |
|---|---|---|
| 大（`l`） | 時間軸の帯 | 日の予定の時間軸の帯（`routeTimeline` の `tl-band-btn`）・週の時間軸の帯（`week-band`）・人の予定表の回（`pcal-visit`。カレンダーの形） |
| 中（`m`） | リストの行 `VisitRow` | スマホの日ごとのリスト（`day-row`）・人の予定表の2段目（`pcal-visit`）・月のその日の回の一覧と下から出る欄（`month-visit`）・表の「+N」の一覧（`week-list-visit`） |
| 小（`s`） | 表のマスの札 `VisitChip` | 週の〈スタッフ〉×曜日（`week-tvisit`）・〈利用者さん〉×曜日（`week-citem`） |

- 入れ物は3種類：時間軸（時刻の位置に置く。日の予定・週の時間軸・人の予定表）・表（マスに積む。`ChipStack`。週の表）・リスト（行。`ul.vrow-list`）。キーの読み方は入れ物で決める（`KeyLayout`。下の「訪問の帯をキーで動かす」）
- 日の予定の時間軸の帯と人の予定表の回は大の札として印・`data-size` をそろえ、置き方の部品はそれぞれの画面のもの

#### 小さな札（`VisitChip`）

- `VisitChip({ visitId, time, short, label, title?, look, color, selected, unassigned?, off?, props, testId })`（`button.vchip`・`data-visit`・`data-size="s"`・`data-marks`）：時刻（`vchip-time`）・頭文字（`vchip-short`。〈スタッフ〉×曜日は〈利用者さん〉の名前の最初の1字、〈利用者さん〉×曜日は担当の `StaffMark` と「代」・「なし」・休・取消など）・印（`VisitMarks` の小さい形）。左の線は種類の色、要対応は `.is-issue`、担当なしは `.is-unassigned`、取り消し・休みは `.is-off`（薄く）、選んでいれば `.is-multi`。読み上げ `label`（時刻・名前・担当・印・選択中）、`title` は既定で `label`。押し方は呼ぶ側の `props`（`useVisitItem`・`useVisitDrag` の `source`）

#### マスに積む（`ChipStack`）

- `ChipStack({ items, max = CHIPS_PER_CELL, keep?, chip, row, listTitle, dragging?, testId })`（`span.vchips`）：先頭から `max`（3）件の札を出し、残りは「+N」（`button.vchip-more`・data-testid `chip-more`・`data-rest`・`aria-expanded`・`aria-controls`・読み上げ「ほかN件（押すとこのマスの訪問の一覧）」）。`keep` の訪問（キーで動かした・欄で開いた札）が3件の外なら、3件目をその札にして必ず見せる
- 「+N」を押すとそのマスの一覧（`div.vchip-list`・role=dialog・`aria-label`＝`listTitle`・data-testid `chip-list`。モーダルにしない（裏を inert にしない））：見出し `listTitle` と全部の札の行（`row`。リストの行 `VisitRow`）。`document.body` の直下に出し、「+N」の下（入らなければ上。`.is-up`）に置き、巻く・幅が変わると置き直す。開くと最初の行へフォーカス。Esc で閉じフォーカスは「+N」、一覧と「+N」の外を押すと閉じる（訪問の詳細の欄・確認の中を押したときは閉じない）。札が減って「+N」が無くなったら閉じる
- `dragging`（ドラッグ中）は一覧を薄くしてマウスを受けない（`.is-dragging`。消すとドラッグが止まるので消さない）
- 印刷では「+N」は文字だけ、一覧は出さない

#### 帯の見た目（`lib/visitLook.ts`。純粋関数。テストあり）

- `visitLook(facts)` → `VisitLook`（`marks`・`tone`・`text`・`kinds`）。印 `LookMarkKind` は `issue`（!・赤）・`unfit`（資格✗／限✗。赤）・`told`（未連絡の変更・黄）・`pin`（ピン。担当のいる訪問だけ）・`edited`（変＝この回だけ変更）・`tentative`（仮）の順。`unfit` があれば `issue` は重ねない。取り消し・休みの回は `told` だけ。`tone` は `off`（取り消し・休み）・`unassigned`（要対応で担当なし）・`issue`（要対応・資格✗／限✗）・null。`text` は印の説明を「・」でつないだ読み上げ、`kinds` は印の種類を空白でつないだ文字（`data-marks`）
- `dayLooks(src, visits, opts)`：1日の訪問 → `VisitLook`。元は `DayLookSource`（`issues`＝`DayStatus.issues`、`told`＝`DayStatus.told`（伝えた内容との違い。`lib/month` の `dayStatus` が持つ）、`problem`＝その日の問題の可否（`unfitMarks`））。今日より前の日（`past`）と取り消し・休みは要対応・資格✗／限✗を出さない。`toldTexts(told, staffName)`：訪問ごとの「担当 A→B」「時刻 9:00→9:30」
- `useVisitLooks(dates)`（`visitParts`）：`useDayStatuses`（月・週と同じ覚え）から、期間の訪問ごとの見た目を引く関数 `(visitId) => VisitLook | undefined`。`dates` は useMemo した配列
- `VisitMarks({ look, size, testIdPrefix?, className? })`：印を並べる `span.vmarks`（data-testid `visit-marks`・`data-marks`・`aria-hidden`。印ごとに `data-kind`・title。`testIdPrefix` を渡すと `${prefix}-${種類}`）。読み上げは帯・行の `aria-label` に `look.text` を入れる。どの帯・行にも `data-marks`
- 付ける所：日の時間軸の帯・順番のカード・スマホのリスト（`PlanPage` が `dayLooks`）、週の時間軸の帯（`week-band`）・表の札（`week-tvisit`・`week-citem`）と「+N」の一覧の行（`week-list-visit`）、月のその日の回の一覧と下から出る欄（`month-visit`）、人の予定表の回（`pcal-visit`）。3段の札で同じ訪問の `data-marks` は同じ

#### 選ぶ（`lib/visitSelect.ts`・`visitParts` の `useVisitSelection`・`useVisitItem`・`SelectToggle`）

- `visitSelect`（純粋関数。テストあり）：`isMultiClick(e)`（Shift・Ctrl・⌘）・`isMultiKey(e)`（それらを押したままの Enter）・`canSelectVisit(visit, leave, today)`（今日より前・取り消し・休みは選ばない）・`toggleId`・`toggleGroup(ids, group)`（まとめて選ぶ・外す。全部選んでいれば外し、足りなければ足す）・`selectedText`
- `useVisitSelection(key)`：`{ ids, has, toggle, toggleMany, clear, set }`。`key`（日付・週・月・人と期間）が変わったら外す。Esc で外す（入力欄の中・右の欄・モーダルの間は除く）。選んだ訪問の操作は `SelectionBar`（上の「予定の共通の部品」）
- `useVisitItem({ selection, onOpen, keys?, selecting?, longPress? })` が返す関数に `(visitId, { selectable, movable, selected })` を渡すと、帯・行の button に付ける props を返す：クリック（Shift／Ctrl／⌘ なら選ぶ・外す。選ぶ形なら選ぶ・外す。ほかは `onOpen`）・キー（Shift／Ctrl＋Enter で選ぶ・外す。`movable` なら `keys`＝`useVisitKeys` の関数へ）・長押し（`longPress` を渡したときだけ。`LONG_PRESS_MS`＝500ms、10px 以上動けばやめる。選ぶ形に入ってその訪問を選ぶ。長押しのあとの click は捨て、ブラウザのメニューを出さない）・`aria-pressed`（選ぶ形か選んでいるときだけ。選んでいるか）・`data-selected`・`data-visit-item`
- `SelectToggle({ selecting, onChange, disabled?, testId })`：スマホ（600px 以下）の「選ぶ」（`aria-pressed`。選んでいる間は「選び終える」。選べる行が無ければ押せない）。data-testid は日ごとのリストが `day-list-select`・週の表が `week-select`・月の下から出る欄が `month-select`・人の予定表が `pcal-select`。スマホではキーで動かさず、長押しか「選ぶ」で選ぶ
- 月のマスの選び方は [pages-month.md](pages-month.md)

#### 1行1訪問の行（`VisitRow`）

- `VisitRow({ row, selecting, selected, props, testId, markPrefix?, extraClass? })`（中の札。`button.vrow`。`data-visit`・`data-size="m"`・`data-marks`・選んでいれば `data-selected`）：［選ぶの印］（選ぶ形のとき）｜時刻（「9:00〜10:00」。`vrow-time`）｜名前（`vrow-title`）と担当（`StaffMark` と名前。担当なしは赤い「担当なし」。〈スタッフ〉の画面は `hideStaff` で出さない）・取り消し・休みの札｜印（`VisitMarks`）。左の線は種類の色、取り消し・休みは `.is-off`（薄く名前に線）、要対応は `.is-issue`（淡い赤の地）。読み上げ `visitRowLabel`：「時刻・〈利用者さん〉さん・担当・状態・要対応：…・選択中」
- 使う所（行の押し方は呼ぶ側が `props` で渡す）：スマホの日ごとのリスト（`day-row`。印は `day-mark-〈種類〉`）・人の予定表の2段目の日ごとのリスト（`pcal-visit`）・月のその日の回の一覧と下から出る欄（`month-visit`）・週の表の「+N」の一覧（`week-list-visit`）

#### ドラッグの落とし先（`lib/visitDrop.ts`・`visitParts` の `useVisitDrag`・`DropShadow`）

- `dropVerdict(data, visitId, target, today, { fit?, staffWhy? })`（純粋関数。テストあり）→ `DropVerdict`。置けない `{ ok: false, why }`：訪問が無い・取り消し・休みのため無し・今日より前の訪問・今日より前の日へ・ほかの人の行へ（`target.clientId` が違う）・7:00〜20:00 の外。置ける `{ ok: true, same, date, start, staffId, warn, told, repeating }`：`warn` は入れる人が0人（`fit===0`）・担当できない人の行（`staffWhy`）のときの理由、`told` は変わる日のうち確定した日、`repeating` は繰り返しの回、`same` は同じ日時・担当（何もしない）。`DropTarget`＝`{ date, start?, staffId?, clientId? }`
- `dropShadowText(verdict, { fit?, time? })`：置けないとき「置けません：理由」、置けるとき「ここへ（9:15）・入れる人 N人」（数えない落とし先は「入る」。`warn` なら「入らない：理由」）に「確定した日（変えると未連絡の変更）」「繰り返しの回（範囲は欄で選ぶ）」を添える。`dropTone`：`ng`（灰の斜線。落とせない）・`warn`（赤い点線。落とせる。落とすと要対応）・`ok`。`staffWhyOf(data, visitId, date, staffId)`：担当の行・列へ落とすときの担当できない理由（欄の `staffChoices` と同じ。同じ人の行の別の日へ落とすときも見る。`useVisitDrag` が訪問・日・人ごとに覚える）
- `useVisitDrag({ today, fit?, staffWhy?, onDrop, readOnly? })`：`readOnly` なら `source` は `movable` を偽にし、どの札も `draggable` にならず `onDragStart` は `preventDefault`（つかめない）。`source(visitId, movable)`（つかむ props。始まりは `deferredDragStart`）・`target(key, at)`（落とし先の props。`at` が落とした位置から `DropTarget` を出す。置けるときだけ `preventDefault` して落とせる。同じ日時・担当なら `onDrop` を呼ばない）・`hover`（`{ key, target, verdict, fit }`）・`dragId`・`offset()`。`fit` なら落とす日・時刻に入れる人の数（`fitCountAt`）を数えて覚える
- `DropShadow({ hover, style?, className?, testId?, time? })`：落とす前の影（`div.vdrop.is-ok|warn|ng`・`data-tone`・文は `drop-text`）。置き場所：週の時間軸の列・〈スタッフ〉×曜日のマス（`week-tdrop`。札を落とすと担当（行）と曜日（列）が変わり時刻はそのまま）・〈利用者さん〉×曜日のマス（`week-cdrop`）・月のマス（`month-drop`）・人の予定表の列とマス
- 落としたあとは、落とした日時（・担当）を入れた訪問の詳細の欄（`useOpenVisit` の `draft`・`staff`。範囲・確定した日の確かめは欄）。`VisitPanelRequest.staff` は欄の担当をはじめから選んでおく人（候補に無い・選べなければ「変えない」）

### スマホの日ごとのリスト（`components/dayList.tsx`・`dayList.css`。PRD D334）

- `DayList`（`section.day-list.card`・`aria-label="M/D（曜）の訪問"`・data-testid `day-list`）：見出しに「訪問 N件」（`day-list-count`。取り消し・休みは数えない）・「左右にスワイプで日を送る」・「選ぶ」（`day-list-select`。`aria-pressed`。選んでいる間は「選び終える」。選べる行が無ければ押せない）
- 行は共通の `VisitRow`（上の「1行1訪問の行」。`button.vrow.day-row`・data-testid `day-row`・`data-visit`・`data-marks`・選んでいれば `data-selected`）：時刻・〈利用者さん〉・担当・印（`day-mark-〈種類〉`。要対応 `day-mark-issue`・未連絡の変更 `day-mark-told`・ピン `day-mark-pin` など。判定は共通の `visitLook`）。取り消し・休みの回は薄く名前に線（`.is-off`）、要対応は淡い赤の地（`.is-issue`）、左の線は種類の色
- 押すと `onOpen`（訪問の詳細の欄）。選んでいる間は押すと選ぶ・外す（`aria-pressed`）。長押し（`LONG_PRESS_MS`）で選ぶ形に入ってその行を選ぶ（上の「選ぶ」と同じ）。今日より前・取り消し・休みの行は選ばない
- スワイプ：タッチ・ペン（マウスは除く）でリストの上を横に 60px 以上・縦 40px 以内動かすと前・次の日（`onPrev`・`onNext`。データの日付の並びの前後。無ければ何もしない）。`touch-action: pan-y`
- 日の予定（`PlanPage`）が行を作る（`m.allVisits` を今の担当の開始の順。担当は今の担当の並び、印は `dayLooks`）。複数選択は日の予定の `useVisitSelection(date)` と `SelectionBar`（下から出る置き場所）

### 訪問の帯をキーで動かす（`lib/visitKeys.ts`・`components/visitKeys.tsx`。PRD D333）

- `lib/visitKeys`（純粋関数。テストあり）：`KeyLayout`＝`timeline`（時間軸。既定）・`table`（表）・`list`（リスト。時間軸と同じ）。`visitKeyOf(e, layout)`（↑↓＝15分・←→＝1日・Shift+←→＝隣の担当・Enter＝欄・Delete／Backspace＝取り消し。表は ↑↓＝隣の担当（時刻はそのまま）・Shift+←→ は読まない。Ctrl・⌘・Alt つき、Shift+↑↓・Shift+Enter は読まない）・`nextStaffFor(data, visitId, order, step, axis)`（その向きに順に見て `staffChoices` で担当できる最初の人。端・いなければ理由。`axis` は担当の並びの向き：`col`（時間軸の列。「これより右に担当の列はありません」）・`row`（表の行。「これより下に担当の行はありません」））・`issuesAt(data, visitId, date)`（動かした先の要対応）・`keyMove(data, visitId, move, today, scope='once', ids)`（`applyVisitEdit`。時刻は幅を保ってずらし日をまたがない、日付は担当のまま、担当はピン。できなければ理由）・`moveLabel(move, staffName)`（手の名前）・`movedText(r, client, staffName, scope)`（読み上げ）
- `useVisitKeys({ staffOrder, move?, readOnly?, layout?, onOpen?, onMoved?, onCancelled? })`：`readOnly` なら日時・担当を変えるキー（↑↓←→・Shift+←→）を読まない（Enter・Delete は今のまま）。帯・行の keydown を受けるフック（当たれば `preventDefault` して true）。`move`（既定 true）を false にすると日時を動かすキー（↑↓←→）を読まない（〈スタッフ〉の画面。Shift+←→・Enter・Delete だけ）。`layout` が `table` なら ↑↓ を隣の担当（`nextStaffFor` の `row`）に読む。動かすのは store の `update(fn, 手の名前)` の1回。取り消しは独自の確認（「訪問を取り消す」・`tone: 'danger'`）のあと `cancelVisitOp` とトーストの「元に戻す」。できない理由は読み上げとトースト
- `KeyMoveBand`：読み上げの `output`（`aria-live="polite"`・data-testid `key-move-status`）と、繰り返しの回を「この回だけ」動かした直後だけの帯（`section.key-move-band`・data-testid `key-move-band`。画面の下の真ん中に浮かせる）「繰り返しの回をこの回だけ動かしました（手の名前）」［これ以降も］（`key-scope-following`）［すべての回も］（`key-scope-all`）［このまま］（`key-scope-keep`）。帯へは帯の上で Alt+↓、帯の中の Esc で動かした帯へ戻る。範囲を選ぶと、確定（伝えた）した日も変わるなら欄と同じ独自の確認、直前の手（`appHistory.peek().after` が今のデータのときだけ）を store の `undo` で戻し、`keyMove(前のデータ, …, scope)` を「手の名前（これ以降）」の1手で反映する。データが変わったら帯は消える
- 付ける所：日の予定の時間軸の帯（`TimelineBand.onKey`。並びは列の順。←→ はその日へ `setDate`・フォーカスは動かした帯）、週の予定の時間軸の帯と「+N」の一覧の行（並びは利用中の〈スタッフ〉。週の外へ出たらその週へ）・表の札（`layout: 'table'`。並びは〈スタッフ〉×曜日が表の行の順、〈利用者さん〉×曜日が利用中の〈スタッフ〉の順）、月のその日の回の一覧の行（月の外へ出たらその月へ）、人の予定表の回（期間の外へ出たらその期間へ。〈スタッフ〉の画面は `move: false`）。`useVisitItem` の `keys` に渡して `movable` の訪問に効かせ、スマホ（600px 以下）は渡さない。動かしたあとのフォーカスは `focusVisitItem(visitId)`（`data-visit-item` の要素。`visitItemOf`）。今日より前・休みの帯は動かさない
- 月のマスのキー `cellKeyOf(e)`（`lib/visitKeys`。純粋関数。テストあり）：←→＝前・次の日（`go`）・↑↓＝前・次の週（`go`）・Enter＝その日の回の一覧（`open`）・Shift／Ctrl／⌘＋Enter＝その日をまとめて選ぶ（`select`）。Alt つき・Shift＋矢印は読まない。使い方は [pages-month.md](pages-month.md)

### 訪問の詳細の欄（`components/VisitPanel.tsx`・`visitPanel.css`。PRD D301〜D305）

- ファイル：殻と欄の組み立て `VisitPanel.tsx`、状態と処理のフック `useVisitPanel.ts`（入力 `useVisitForm`・担当の候補 `useStaffChoices`・書く `useVisitWriter`・保存 `useVisitSave`・取り消し `useVisitActions`・日の予定を開く `useOpenDay`・道順 `useVisitRoute`）、見る区画 `visitPanelParts.tsx`、入力の区画 `visitPanelForm.tsx`、文と入力の計算 `lib/visitPanelText.ts`、道順の起点 `lib/prevStop.ts` の `prevStopOf(data, visitId)`（担当のその日の並びで前の訪問先、1件目は自宅。取り消し・休みの回は並びに入れない。スタッフの画面と同じ計算）

- `VisitPanelProvider` を App の殻（`DayProvider`・`PersonPopoverProvider` の中、ルートの外）に1つ置き、`useOpenVisit()(req)` でどの画面・コマンドパレットからでも開く（画面を移っても欄は残る）。`req`：`visitId`（見る・直す）か `newVisit: { date, clientId?, start? }`（新規）、`draft?`（はじめの入力の差し替え。週・人の画面のカレンダーのドラッグの落とした日時、空き枠の所要）、`onSaved?`（`{ visitId, date, moved, staffSet, isNew, label }`）、`returnFocus?(visitId)`（閉じたあとのフォーカス。保存で作り直した回は新しい ID）
- `SidePanel`（`narrow`・`onSubmit`）。中身 `visit-panel`（`data-visit`・`data-new`）：内容 `vp-summary`（〈利用者さん〉 `vp-client-name`・種類・取り消し `vp-cancelled`・休み、日時 `vp-when`・所要・種類・担当 `vp-staff-now`（`StaffMark`・ピン・いつもの担当・確定した割当）・繰り返し `vp-pattern`・この回の変更 `vp-changes` と「繰り返しのとおりに戻す」 `vp-restore`・メモ、移動時間か遠方（出張）のある〈利用者さん〉は「遠方（出張）・移動 片道N分・家を出る目安 H:MM」（`TravelFact`・`visit-travel`。PRD D429）、日の予定以外から開いたら「日の予定で見る」 `vp-open-day`）、組めない理由 `vp-why`（`components/visitWhy`。担当の候補 `staffChoices` の `blocked`＝担当なしか、今の担当のほかに選べる人がいないとき（この訪問を除いた列で `lib/unassignedReason` の `unassignedReasonOf`）。見出し「組めない理由」／「ほかに替えられない理由」と短い理由 `vp-why-label`・内訳 `vp-why-summary`・案内 `vp-why-guide`・直す画面のリンク `vp-why-link`（切った機能は外す。押すと欄を閉じて移る）。PRD D430）、日時 `vp-time`（新規は〈利用者さん〉 `vp-client` も。種類 `vp-type`・日付 `vp-date`・時間の約束 `vp-window`（機能 `timeWindow` が切なら、幅の訪問のとき以外は出さない。PRD D469）・開始 `vp-start`（幅を保ってずらす）・遅い開始 `vp-latest`・所要 `vp-duration` と終わり `vp-end`（`components/DurationEndFields`。PRD D468）・メモ `vp-note`）、担当 `vp-staff`（「変えない」`vp-staff-keep`・候補 `vp-staff-choice`（`data-staff`。選べない人は `is-off` と理由）・「担当なし」`vp-staff-none`。候補は `useDeferredValue` の入力で `staffChoices`。ほかに候補の人がいなければ `why`＝「ほかに担当できる〈スタッフ〉がいません（内訳）」）、範囲 `vp-scope`（繰り返しの回だけ。`vp-scope-once|following|all`。範囲の文とそのままにする回 `vp-scope-note`）、誤り `FieldError`、取り消し `vp-cancel-area`（`vp-cancel`・`vp-cancel-sameday`・`vp-uncancel`。欄は開いたまま）、決まりごと・道順（`vp-route`）
- 帯：保存 `vp-save`（主ボタン。新規は「追加」）・閉じる `vp-close`。見るだけ（今日より前・取り消し済み・スマホ幅の新規）は閉じるだけ
- 日時を変えて候補が変わり、選んでいた人（担当なしも）が選べなくなったら「変えない」に戻す
- 開いたときの訪問を控え、保存・取り消しの前にデータの訪問と違えば（別のタブ・別の操作）「この訪問は別の操作で変わりました」で止める。書く前のデータが今のデータでなければ書かない（確認を待つ間に変わったとき）
- 保存：`applyVisitEdit` → これ以降・すべてで確定した日も変わるなら独自の確認（`lib/visitOps` の `toldDaysChanged`：確定した今日以降の日の訪問を変える前後で比べる。計算した繰り返しの回も見る） → `update(fn, '訪問を保存')`（保存した訪問が担当なしで増えた・日時が変わったなら、その分を自動で組む `requestAutoArrange`。繰り返しの担当は書かない。ドラッグ・複数選択など欄の保存でない操作は含めない）（新規は「訪問を追加」、取り消しは「訪問を取り消す」「当日キャンセル」など） → トースト（範囲・割り当てられなかった回の件数）と全体の「元に戻す」（`toast-undo`）
- スマホ幅（`COMPACT_QUERY`。600px 以下）：`SidePanel` の `sheet`（下から出る欄）。日時 `vp-time`・範囲 `vp-scope`・「繰り返しのとおりに戻す」・「日の予定で見る」の小さなボタンを出さず、新規は文 `vp-narrow-new` だけ。要約の下に大きな4つのボタン `vp-big`（2×2・高さ 64px）：担当を替える `vp-big-staff`（`aria-expanded`。押すと担当 `vp-staff` と帯の保存を出す）・取り消す `vp-big-cancel`（押すと取り消し `vp-cancel-area`。取り消した回は「取り消しをやめる」で、押すとすぐやめる）。欄の外（上の幕）を押すと閉じる・道順 `vp-big-route`（Google マップのリンク。前の訪問先・自宅から、担当なしは今いる場所から。場所が無ければ押せず理由。道順のリンクを切っていれば出さず、3つ目を全幅に）・日の予定で見る `vp-big-day`（その日の日の予定を開いていれば閉じるだけ）。今日より前・取り消した回は担当を替えるを押せず理由。決まりごとがあるときだけ決まりごとの節（道順のリンクは出さない）
- 閉じたときに戻り先が消えていれば画面の見出し（`.app-main h1`）へ
- 印刷：`.drawer-wrap:has(.visit-panel)` を出さない

#### `lib/visitOps.ts`・`visitDraft.ts`・`visitStaff.ts`・`visitLists.ts`（純粋関数。テストあり）

- 欄がデータを読む・書く薄い層。書いたデータは呼ぶ側が `update` で反映する。今日・時刻・新しい ID は引数
- 置き場所：入力・欄の情報・範囲の文（`VisitDraft`・`draftOf`〜`scopeTexts`）は `visitDraft`、担当の候補・割り当て（`staffChoices`・`staffPickError`・`assignOnDays`）は `visitStaff`、一覧は `visitLists`、書く操作・`endPatternOp`・`toldDaysChanged` は `visitOps`
- 読む：`draftOf`・`newDraft`・`timeChanged`・`visitInfo`（繰り返しの文・この回の変更・いつもの担当・休み・変えられるか）・`occurrenceChanges`・`scopeTexts`（「M/D 以降の〈曜日〉曜の回」・ほかの曜日の有無・そのままにする回）・`staffChoices(data, visitId, draft)`（欄の日時でその日の問題を日の予定と同じ作り方で作り、「担当を変える ▾」と同じ `lib/reassignMenu` の `reassignChoices`。出す人は `workingStaff`（稼働時間帯がある・列に訪問がある）と今の担当）・`staffPickError`（保存の前に今の入力で選んだ担当を見直す）
- 書く：`applyVisitEdit(data, { visitId, draft, staff, scope }, today, ids, now)`（今ある訪問の〈利用者さん〉は変えない。新規・この回だけ＝`savedVisit`・これ以降＝`moveFollowing`（開いた回を欄の日付へ。over で所要・種類・時間の約束・幅・いつもの担当）・すべて＝今日以降で最初の、この回だけ変えていない・取り消していない同じ曜日の回から、元の日から欄の日付までの差で。メモだけならこの回だけ。担当は、この回だけならその日の担当の並びに入れてピン（`assignOnDays`。担当なしは外す）、これ以降・すべては分けた繰り返しの担当にする（範囲の回は見るときにその担当で出る））・`cancelVisitOp`・`uncancelVisitOp`（ほかに変えた所が無ければ edited も外す）・`restoreOccurrenceOp`
- 一覧：`clientVisitsIn(data, clientId, from, to)`（取り消しも）・`staffVisitsIn(data, staffId, from, to)`（訪問の担当がその人。取り消しは出さない。〈スタッフ〉の画面の予定）
- 繰り返し：`endPatternOp(data, patternId, last, today)`（終了日を入れ、last より後で今日以降の、この回だけ変えていない・取り消していない回を消す。消す件数と確定した日の数。〈利用者さん〉の画面の「終わらせる」）

### 名前から開く詳細（PRD D122〜D126・D205〜D209）

付けた所は各画面のファイル。付けない所：〈スタッフ〉のスマホ画面（見本）・比較・勤務の見込み・空き状況・月の印刷・連絡の一覧・行き先のリンク。

#### `components/DetailPopover.tsx`

- 押すと出る吹き出し（`role="dialog"`・`aria-labelledby`）。body の直下に `position: fixed` で出し、表の横スクロールで切れない
- 押したボタンは要素ではなく `anchorId` で受け、使うたびに引く
- 位置は `popoverPlace`（純粋関数）：下に入らず上のほうが広ければ上、横は画面の中へずらし、入らない高さは中を巻く。中身の高さは `scrollHeight` で取り、`maxHeight` は外さない（中を巻いた位置を保つ）。スクロール（吹き出しの中は除く）・画面の大きさで出し直す
- 開くと吹き出しへフォーカス。Esc（吹き出しの中で押したときだけ）・外を押す・Tab で外へ出る（端の Tab・フォーカスが外へ移る）・閉じるボタンで閉じ、閉じたらボタンへフォーカスを戻す（ボタンが消えていれば戻さない）。もう一度押すと閉じるのは呼ぶ側（`aria-expanded`・`aria-controls`）

#### `lib/personPopover.ts`（純粋関数。テストあり）

- `createPersonPopoverStore()` → `{ get, subscribe, toggle, close, closeIf }`
- 開いている吹き出し `OpenedPerson`＝`{ kind: 'staff' | 'client', id, anchorId }`（`anchorId`＝押したボタンの id。同じ人の名前が何か所あっても区別する）
- `toggle`：同じボタンなら閉じ、違えば入れ替える（同時に1つ）。`closeIf(anchorId)`：そのボタンで開いているときだけ閉じる。変わったときだけ知らせる

#### `components/PersonPopover.tsx`（`personPopover.css`）

- `PersonPopoverProvider`：`App` の `Routes` を包む。入れ物を1つ作り、中の `PersonPopoverHost` が開いている人の `DetailPopover`（data-testid `person-pop`、id は `${anchorId}-pop`）を1つだけ出す。開いている人がデータから消えたら閉じる
- `PersonButton`：名前そのものをボタンに。`aria-haspopup="dialog"`・`aria-expanded`・`aria-controls`・`aria-label`「〈名前〉の詳細」。data-testid 既定 `person-btn`、`data-kind`・`data-id`
- `PersonInfo`：名前の横の小さな「i」（lucide の `Info`）。data-testid 既定 `person-info`
- どちらも `useSyncExternalStore` で自分が開いているかだけを購読（開け閉めで画面を描き直さない）。消えるとき（後始末）に `closeIf` で閉じ、ボタンが残ったまま渡される人（kind・id）が変わったとき（戻るで月の右の欄の人が替わったなど）も閉じる
- 名前が空（データにいない人）のときと Provider の外では、`PersonButton` は文字だけ・`PersonInfo` は出さない（呼ぶ側は「（不明）」などの見た目を children で渡し、name は空にする）
- 名前のボタンは点線の下線。印刷では i を出さず下線を消す
- i を押しても、チップの選択・地図の絞り込み・列へ移る動き・帯とカードの選択とドラッグは起きない

#### `components/personDetail.tsx`

- 行の部品（dl の中の dt・dd）：`DlRow`・`StaffTravelRow`・`StaffTraitRows`・`StaffHoursRow`・`StaffLastDayRow`（無ければ「—」。吹き出しはあるときだけ出す）・`StaffCompatRows`（相性の件数・いつもの担当の人数）・`CondRows`（必要条件・希望）・`ClientStageRow`・`ClientAreaRow`（住所が無ければ「住所なし」、取り出せなければ「—」）・`ClientStaffRows`（担当できる人・いつもの担当）
- `StaffDetail`・`ClientDetail`：上の行を並べるだけ。`data` から開いた1人ぶんだけ引いて数える。相性の件数・いつもの担当の人数は休止中でない〈利用者さん〉で数える。リンクは `/staff/:id`・`/clients/:id`（その人の画面）。data-testid は既定 `person-pop-link`・`person-pop-counts`（相性の画面は `compat-pop-link`・`compat-pop-counts` を渡す）

#### 部品への付け方

- `PickChips` の `detailKind`：i はチップの右の内側の余白に重ねる（`pick-chip-wrap`。チップの右の余白を広げる）。チップの外の要素なので入れ子にならず、行の数は変わらない
- `ClientPicker` の `details`：選んだ人のチップの名前を `PersonButton` に
- `ClientName` の `detail`：名前を `PersonButton` に（訪問のカードの中では使わない）
- `DayLines` の `detailName`：渡すと行のボタンの外の右に i。返す名前が空の行には置かず、同じ幅を空ける。目盛りの行も同じ幅だけ右を空ける

### 用語の説明（PRD D173〜D177・D240〜D242・D307）

- `lib/glossary.ts`（純粋関数。テストあり）：`GLOSSARY`（span＝出勤〜退勤（拘束）・wait＝空き時間（待ち）・seed・scoreBase＝点数の基準・dropped・hard＝守れない条件・travel・loadCount＝空きを数える人・freeZero・backup＝控え（バックアップ）・terms＝画面での呼び方・typeUnfit・limitUnfit・vacancyCount・vacancyEstimate、予定の組み方の言葉：proposal＝提案（AI）・pinned＝ピン・confirmed＝確定（伝えた）・unconfirmed＝未確定（まだ伝えていない）・confirmDiff＝未連絡の変更あり・preset＝プリセット・attention＝要対応・score＝点数（100点満点・高いほど良い・いつも点数の基準の重みで付ける。日の予定の今の担当の1行の点数に付ける））、`glossaryText(key, terms)`（〈staff〉〈client〉を呼び方に）。表示だけで、契約・データのキー名は変えない（`evaluate` の減点の内訳の `wait` の表示名は「空き時間（待ち）」）
- 説明の文の決まり：1〜2文・90文字まで・「です・ます」で終わる。内部の言葉（費用・内訳・稼働時間・必須の違反・プリセット「・固定・記録）を使わず、括弧の中に括弧を重ねない（`glossary.test.ts` で確かめる）。帯・確認から外した仕組みの説明（点数の付け方など）はここに寄せる
- `components/Term.tsx`（`term.css`）：
  - `Term`：用語の文字と後ろの小さな ⓘ（lucide の `Info`。`term-i`・`aria-hidden`）を1つにしたボタン。下線は付けない。読み上げの名前・`innerText` は用語の文字のまま。`aria-describedby` の先は `role="tooltip"` の説明で、閉じている間も `hidden` で文書に置く
  - フォーカスの輪はボタン全体。`pointer: coarse` では ⓘ のまわり 24px 角を押せる（`term-i::after`。WCAG 2.5.8。見た目は変えない。44px にすると 390px で隣の操作に重なる）。ⓘ は 1em。見出しのアイコンの色には引かれない。flex の中（`WithIcon`・`SectionTitle` の見出し）では文と `Term` を1つの `span` に包む（隙間で文が切れない）
  - `plain`：説明を付けず文字だけ（ボタンも ⓘ も出さない）。1画面で同じ語の2か所目から使う（下の「同じ語は1か所」）
  - マウスを重ねる（`pointerType === 'mouse'`）・キーボードのフォーカス（`:focus-visible`）で出す。押すと開き、押して開いたものはもう一度押すと閉じる（マウスが上にあっても）。外を押すと閉じる。同時に1つ（開いたら `term-open` の知らせでほかを閉じる）
  - Esc で閉じる（出ているときだけ window の keydown を capture で取り、欄・吹き出しの Esc を奪わない）。説明の上へマウスを移しても消えない（150ms 待つ）
  - label の中には置かない（入力欄の名前は `id` と `aria-labelledby` でつなぐ）。押しても行・ラベルの動きを起こさない（preventDefault・stopPropagation）
  - `TipBubble`：body の直下の浮かせた説明。位置は `popoverPlace`
  - 印刷では説明も ⓘ も出さない
- 同じ語は1か所：同じ画面で同じキーの `Term` は最初の1か所だけ説明つき、ほかは `plain`。勤務の見込みは上限の設定の span・月の合計の表の wait に付け、合計の表の span と日ごとの表の span・wait は `plain`。日の予定の一覧の「ピン」は最初のピンの行だけ。開く欄（右の欄・吹き出し）は別に数える
- 用語を使う所：日の予定の確定の状態（まだ伝えていない・確定済み・未連絡の変更あり）・「ピン」の札（`tagsOf(id, pinHint)`。順番のカードは入らなかった訪問 → 列の順で最初のピンの訪問だけ、一覧は最初のピンの行だけ、時間軸の帯を押して開く説明は別に数えて説明つき）、月の予定の凡例（確定済み・未連絡の変更あり）・右の欄の見出し「要対応」、条件の重みの「プリセット」の節、日の予定の今の担当の1行（入らない・守れない条件・移動・点数）・詳しくの「空き時間（待ち）」と「点数の基準」・比較の画面の「点数の基準」・勤務の見込みの表の見出しと上限の設定・条件の重みの「詳細設定」・月の「混み具合：空きを数える人」と凡例の「空き 0人」・空き状況のマスの読み方・データの「控え（バックアップ）」「画面での呼び方」。点のしくみ・点数の決め方は `Hint`

### 空の画面の次の一手（PRD D175）

- `lib/emptyGuide.ts`（純粋関数。テストあり）：
  - `periodEmptyGuide({ period, dates, today, visitDays })`（週・勤務の見込み）：訪問のある日が1日でもあれば null。訪問が無い期間は「〈期間〉には訪問がありません」と［日の予定で訪問を追加］
  - `compareEmptyGuide({ date })`（比較の画面）：「この日には訪問がありません」と［日の予定で訪問を追加］
- `components/EmptyNext.tsx`：見出し・補足・ボタン（日の予定は呼ぶ側の `onOpenDay`＝選んでいる日付を変えて `/plan`）。`primary={false}` で主ボタンにしない。480px 以下は縦に並べ、印刷ではボタンを出さない。使う所：週（`week-empty`。`compact`）・勤務の見込み（`work-empty`）・比較（`compare-empty`）

### 最初の2問・更新の知らせ・登録の案内（PRD D379〜D381・D437）
- e2e は文脈を作ったらすぐ `scripts/lib/tourSeen.cjs` の `skipTour(ctx)` を呼ぶ（e2e-tour は除く）。`skipTour` は既定で `scripts/lib/startFeatures.cjs` の `startAll`（印 `vrdemo:features:start` = `all`）を入れ、初めて開いたときの最初の2問を出さず、今の初期データ＋すべて入で始める（2問そのものを確かめるときは `skipTour(ctx, { start: 'ask' })` か呼ばず、`scripts/lib/firstRun.cjs` の `answerFirstRun`・`answerIfAsked` で答える）

- `lib/firstRun.ts`（純粋関数。テストあり）：`FirstRunAnswer`（問1 `start`＝`demo`／`own`・問2 `use`＝業種 `sitter`／`housekeeping`／`care`／`nursing`。ADR-0130）、画面の文（`FIRST_RUN_*`：アプリ名・保存の案内・概要・問2の補足・選択肢 `FIRST_RUN_USE_CHOICES` は業種の名前と主な機能・当てるひな形の名前を添えた説明と任意の補足札 `badge`。初めの選択 `FIRST_RUN_DEFAULT_USE`＝訪問介護）、`bookingOfUse(use)`（ベビーシッターだけ `oneOff`、ほかは `regular`）、`firstRunSetup(use)`（業種の表 `USE_DEFS` から ひな形（エキスパート機能は切）・呼び名・業種・最初の画面＝ベビーシッター `/week`・ほか `/month`）、`createFirstRunData(answer, today, features?)`（デモ＝ベビーシッターは `seed/oneOff`、訪問介護は今の `createInitialData`、家事代行・訪問看護は `seed/industryDemo` で名前と種類を替えたもの。自分のデータ＝`seed/blank` の空のデータ（種類は業種ごと））、`firstRunLanding(answer)`（デモ＝最初の画面・自分のデータ＝登録の案内 `/start`）、データの画面の「最初の設定をやり直す」の文（`RESTART_*`・`restartConfirmBody`）
- メニューの下の「取扱説明書」（`app/shellNav` の `ManualLink`。ADR-0130）：`lib/manual` の `manualHref(org.industry)`（`./manual/<slug>/`）を別のタブで開く。slug は `scripts/build-manual.mjs` の `MANUALS` と同じ
- `lib/startGuide.ts`（純粋関数。テストあり）：3段（`startGuideSteps(terms)`：①〈利用者さん〉②〈スタッフ〉③予定。呼び名は terms から引く）、`startGuideIndex`（`?step=`）・`startGuideCount`（「1/3」）・`startGuideNeighbors`・`startGuideHref`・`startGuidePlanPath(features)`（繰り返しを使えば月・使わなければ週）
- `components/FirstRunPage.tsx`（`firstRun.css`）：`FirstRunGate`（`main.tsx` のルーターの中。`needsFirstRun` のあいだ本文の代わりに2問を出す）と、1画面に2問と主ボタン「はじめる」（`first-run-submit`。主ボタンは1つ）。やり直し（`redoingFirstRun`）のときだけ従のボタン「閉じる」（`first-run-cancel`。今のデータのまま戻る。初めて開いたときは出さない）。ネイティブのラジオ（Tab は選んでいる方だけ・矢印で選び直す。`first-run-start-<demo|own>`・`first-run-booking-<oneOff|regular>`）。初めは デモで試す・定期を選んでおく。「はじめる」で、2問の画面の履歴の項目を印 `FIRST_RUN_ENTRY`（`lib/firstRun`）付きに置き換えてから最初の画面へ進み（push）、移ったあとに `startFirstRun(answer)`（逆にすると本体が `#/` のまま先に出て、知らない URL のホームへの移動に上書きされる）。ブラウザの「戻る」（上の帯の「戻る」・Alt＋←）で印の項目へ戻ったら、`components/useFirstRunBack` が2問をやり直し（`askFirstRun`）として出す（戻った直後の描画から出し、`#/` の転送で印を消さない。開いたとき・読み直したときは出さない）。やり直しの2問のあいだに印の無い項目へ移ったら閉じる（`cancelFirstRun`）。やり直しのときは注意「いまのデータは消えます（…）」（`first-run-warn`）を出す。「デモで試す」なら、作った直後に今日〜翌月末の要対応（担当なし・間に合わない・重なり・休みの人）を1回自動で組む（要対応の帯の［要対応を組む］と同じ処理・知らせ「N件の担当を組みました」・［元に戻す］。組む間は帯に「組んでいます…」。組めずに残った訪問は要対応に出す。PRD D409）。「自分のデータで始める」は組まない
- 更新の知らせ（PRD D437。ADR-0102）：`releaseNotice`（まだ見ていない更新。`lib/releaseNotes` の `RELEASE_NOTES` から store が `vrdemo:release:seen` と比べて選ぶ）があるときは同じ画面で、見出し「デモを更新しました」・変わったところ（`first-run-release`。更新の日と箇条書き）・問1「どのデータで続けますか」のいちばん上に「今のデータを使い続ける」（`first-run-start-keep`。初めに選んでおく）。keep のあいだは問2を出さず主ボタンは「開く」（`cancelFirstRun`：見たことにして今の URL のまま閉じる）。デモ・自分のデータを選ぶと問2と注意（`first-run-warn`）を出し、答えると今のデータを1世代の控えに残して作り直す。「閉じる」は出さない。利用者の目に見える変更を出すときは `RELEASE_NOTES` の先頭に1件足す
- 更新前の控え（PRD D489・D494。ADR-0127）：知らせるとき、store は画面を出す前に今のデータを1世代の控えに残し（`releaseBackup`）、画面は変わったところの下に「更新前の控えを自動で残しました（◯時◯分）（データの画面から戻せます）。」、残せなければ「更新前の控えを自動で残せませんでした（理由）。データはそのままです」（`first-run-release-backup`）。更新前の控えは1世代の控えとは別のキーに置き、1世代の控えには触らない。デモ・自分のデータを選んで作り直すときは、今のデータが更新前の控えと同じなら1世代の控えに重ねず、違えば（別のタブで直したなど）今のデータを1世代の控えに残してから作り直す。設定のひな形のリンク（`#/settings?apply=…`）で開き、手順の画面を出すとき（`lib/settingSets` の `settingSetLinkShowsSteps`＝知っている ID で変わる項目がある）だけ、`FirstRunGate` が知らせを出さず `cancelFirstRun`（見たことにする）。知らない ID・すでに同じ設定なら見たことにせず、いつもの更新の画面を出す（答えたあとにリンクの知らせ）。保存データが無いときは2問を出し、答えたら最初の画面ではなく同じリンクへ進む（PRD D492・D493）
- 作り直す前の控え（PRD D448。ADR-0113）：今のデータがあり（`redoingFirstRun`・`releaseNotice`）keep 以外を選んでいるあいだ、注意の下に案内と［控えを書き出す］（`first-run-backup`・`first-run-backup-button`。`components/useBackupDownload`＝データの画面の書き出しと同じ JSON。結果は `first-run-backup-result` にファイル名と戻し方）。書き出すまで主ボタン「はじめる」は disabled（判定は `lib/firstRun` の `firstRunGuard`）。例外の画面（`app/ErrorBoundary`）の「データを初期状態に戻す」も「控え（バックアップ）を書き出す」を押すまで disabled
- `pages/StartGuidePage.tsx`（`#/start`。メニューの外のような扱いで `AdminShell` の中・上の帯の名前は「登録の案内」）：上に「1/3」（`start-guide-count`）、1画面1項目。見出しは「① 〈利用者さん〉の名簿を読み込む」「② 〈スタッフ〉の名簿を読み込む」「③ 予定を登録する」。①②は読める形の1行と名簿の欄（`components/RosterCard` の `inline`：開け閉めのボタン・見出し・「閉じる」・カードの枠を出さず、テンプレートのダウンロードとファイルを選ぶをはじめから出す。いつも読み込める）、「いま登録されているのは N人です」、その下に緯度・経度をまとめて入れる欄（`PlaceAllPanel`。名簿が入ったら `geocode` が入なら自動で始める。〈利用者さん〉・〈スタッフ〉の2つの `usePlaceAllRun` を画面が持ち、段を替えても続く。外部の検索は鍵（`lib/placeRunQueue` の `createPlaceLock`）で同時に1本。〈スタッフ〉を〈利用者さん〉より先に探す（〈利用者さん〉を探している途中で〈スタッフ〉を頼まれたら、今の1人のあとに〈スタッフ〉をみな探してから続ける。PRD D445）。走っている間は、いまの段の欄に出ない種類の分も見出しの下に1行（`place-all-busy`。進み具合と［止める］ `place-all-busy-stop`）で出す（③にも）。PRD D427・ADR-0094）。③は上に移動時間の見積もり方の欄（`start-guide-road`。`components/RoadTravelChoice`：緯度・経度の直線距離か車道にそった道のりか。選択肢ごとに計算式・係数の欄（`components/TravelNumberField`。離れたとき・Enter で保存）・例。車道を選ぶと送る内容の注記・目安と［道のりを取得する］。緯度・経度を探している間は押せない。PRD D436・ADR-0101）、その下に予約の CSV の欄（`booking-card`）・「いま登録されている訪問は N件です」（`start-guide-visits`）・主ボタン「予定の画面へ」（`start-guide-plan`。月か週の予定へ）。下に「戻る」（`start-guide-prev`）と「最初の設定をやり直す」（`start-guide-restart`。確認のあと最初の2問へ。`components/useRestartFirstRun`。ADR-0092）、主ボタン「次へ」（`start-guide-next`）。1人ずつ入れるボタンは置かない（ADR-0092）。段は URL の `?step=`
- 空のデータの画面：予定の月・週・日・〈利用者さん〉・〈スタッフ〉の一覧・設定・データなどは、人も訪問も無くても壊れない（既存の空の画面の文：「〈期間〉には訪問がありません」「当てはまる〈利用者さん〉がいません」。e2e-tour で確かめる）

### 行き先のリンク（`lib/links.ts`。PRD D201〜D204）

純粋関数。テストあり。切った機能なら null を返し（`linkIfOn`）、呼ぶ側はリンクを出さない。

- `UNASSIGNED_DO`（`'unassigned'`）
- `dayHref(date)`：`/plan?date=…`
- `suddenHref(date, staffId?)`：`/plan?date=…&do=absence`。人があれば `&staff=`
- `unassignedHref(date)`：`/plan?date=…&do=unassigned`
- `workloadHref(ym, staffId?)`：`/workload?ym=…&staff=…`
- `attentionTarget(a, features)`：要対応の1行の `{ to, date, note }`。入らない訪問 → `unassignedHref`、担当が休み → `suddenHref`、拘束の上限超え → `workloadHref(その日の月, staffIds[0])`、そのほか → `/plan`。note は「（〜で開く）」

使う所：月の要対応・日の予定の拘束超えの帯・勤務の見込み・勤務時間（シフト）の右の欄・空き状況の右の欄。名前の吹き出しは足さず、主ボタンも足さない。

### メールと道順のリンク・端末標準の共有（PRD D91〜D101・D367〜D369・D501）

`mailto:` で端末のメールアプリを開く（送信は人が押す）。道順は公開の Maps URLs を作るだけ（キー・サーバーなし。アプリからは送らない）。文字の共有（`lib/shareText.ts` の純粋関数 `canShareText`・`shareTextWith` と、`components/ShareTextButton.tsx` の `ShareTextButton`・`useShareText`）は `navigator.share` 対応端末でのみ非主ボタンを出し、OS の共有シートから LINE・メール等へ予定・道順・変更連絡・空き案内を渡す（メールアドレス未登録の相手にも渡せる）。データは書き換えない。どのボタンも主ボタンにしない。

日の予定のメールの欄には、管理者設定で事業所の Google Apps Script をつないでいれば枠「Google で予約して送る」（`pages/mailReserve`・data-testid `mail-reserve`）を出す（契約は [mail-schedule.md](mail-schedule.md)）：説明の文（前日の送る時刻・人数・本文は全文・予約すると確定）、預けた日は `mail-reserved`（「予約済み」か「送信の時刻を過ぎました」・時刻・人数）、ボタン `mail-reserve-send`（枠。「N人分を予約して確定」／確定済みは「N人分を予約する」／預けた日は「予約し直す」。過ぎた日・アドレスのある人がいなければ押せず理由）と `mail-reserve-cancel`（文字。確認つき）。つないでいなければ `mail-reserve-off`（管理者設定へのリンク）だけ。失敗は知らせに `mailScheduleMessage`

#### `lib/mailto.ts`（純粋関数）

- `normalizeEmail`：全角・空白・「mailto:」を直す。形が合わなければ null
- `mailtoHref`：宛先・件名・BCC・本文を `encodeURIComponent`。改行は %0D%0A
- `buildMail`：URL の長さが目安を超えれば要点（配列なら順に）、それでも超えれば本文なし、本文なしでも超えれば `tooLong`
- `buildBccMails`：BCC の宛先を目安に収まるよう分ける
- `mailLimitFor`：端末ごとの目安（画面の `useMailLimit` が navigator から呼ぶ）
- `uniqueRecipients`：大文字・小文字を同じとみなして重複なく

#### `lib/mail.ts`（純粋関数）

- 件名・本文。担当は `lib/monthPrint` の `printDay`（その日の訪問の担当。伝えた日かは `source`）
- `dayByStaff`（担当ごとの訪問 `byStaff` と担当なし `unassigned`。チャット用の文 `lib/chatText` も使う）・`dayMailText`（鍵は `includeKeys` のときだけ。〈スタッフ〉の `home`・`travelMode` があれば道順のリンクを入れ、長いときの段階を足す（design.md §5「道順のリンク」））・`dayRouteLinks`（全行程・区間ごと・帰りの道順の行）・`weekByStaff`・`weekMailText`・`contactMailText`・`vacancySubject`・`referrerRecipients`・`mailTo`・`NO_EMAIL`

#### `components/mailParts.tsx`（`mailParts.css`）

- `MailButton`：a 要素（class `btn btn-small`、href＝mailto の URL）。宛先が無ければ `aria-disabled` のボタン＋理由
- `MailLengthNote`（要点・本文なしの知らせと「本文をコピー」）・`MailRows`（担当ごとの一覧）・`MailNotice`（注記）

#### `pages/mailPanels.tsx`

- `DayMailPanel`：日の予定（[pages-plan.md](pages-plan.md)）
- `WeekMailPanel`：週の予定（[pages-week.md](pages-week.md)）

#### `lib/mapsLink.ts`（純粋関数）

- `placeParam`：座標があれば「緯度,経度」、無ければ住所の文字、無ければ null
- `directionsHref`：origin を null にすると出発地を書かない（今いる場所から）
- `dayStops`（自宅→訪問…→自宅）・`legLinks`（区間ごと）・`tripLinks`（全行程。経由地の上限・URL の長さで分ける）
- `MAPS_TRAVEL_MODE`（中だけ）・`MAPS_MOBILE_WAYPOINTS`（3）・`MAPS_URL_LIMIT`（2048）・`BICYCLE_NOTE`

#### `components/mapsLinks.tsx`

- `MapsLink`：a 要素。class `btn btn-small`・`target="_blank" rel="noopener noreferrer"`・title に「Google マップが新しいタブで開きます…」。href が無ければ出さない
- `VisitRouteLinks`：「自宅から」／「前の場所から」と「ここへ道案内」。訪問先の場所が無ければ「場所が未登録のため、道順のリンクはありません」

### 確かめ（画面横断の e2e）

何を見るかは [../e2e.md](../e2e.md)。画面横断のもの：`scripts/e2e-mobile.cjs`（390×844 のメニュー・引き出し・下のタブ・浮いている部品）・`e2e-dialog.cjs`（確認ダイアログ）・`e2e-nav.cjs`（メニュー・パレット）・`e2e-panel-foot.cjs`（右の欄の帯）・`e2e-tour.cjs`（最初の2問）・`e2e-words.cjs`（用語・言い換え・空の画面）・`e2e-links.cjs`（行き先のリンク）・`e2e-shared-parts.cjs`・`e2e-chip-containers.cjs`（訪問の札の共通の部品）・`e2e-features.cjs`（機能の入り切り）。
