# 設計書：訪問ルートAI × GTFS（ブラウザ完結）

- PRD：[docs/prd.md](prd.md)
- 作成者：松浦（草案：Claude）
- 更新日：2026-11-15
- 状態：**ベースライン**（2026-11-15。`katahimo/visit-route-demo` @ 9399d36 を複製し、公共交通の移動時間を足した時点）
- 読み方：今の仕様だけを書く。判断の理由は `docs/adr/`、経緯は git の履歴、型の正は `src/contracts/`

## 1. 背景と目的

訪問型サービスの担当表（だれを・どの順で）を、サーバーなしでブラウザだけで組む静的サイト。Cloudflare Workers（静的アセット）で公開する。
データは localStorage に残し、JSON・Excel・CSV で書き出し・読み込みする。
最適化は Web Worker 上の焼きなましで、**項目・条件・重み（0〜5）・必須**で相性・スタッフの特性・顧客の希望を足せる。
移動時間は〈スタッフ〉の移動手段ごとに計る。公共交通は GTFS-JP の時刻表から、徒歩・待ち・乗車・乗換を含む所要の表を**端末の中で**作り（`transit/`）、公共交通で行けない組は人ごとの代わりの手段で計る（PRD §1）。

## 2. やらないこと

- ログイン・サーバー保存・事業所の分離・同時編集
- 外部送信は AGENTS.md「規約」の一覧だけ：地図タイル、押したときの郵便番号・住所の検索（ADR-0016）、押したときの道路の所要の取得（地点の緯度・経度だけを OSRM の公開サーバーへ。ADR-0101）、押したときの公共交通の時刻表の取得（都道府県の番号とフィードの ID だけを GTFSデータリポジトリへ。ADR-0115）、日の予定のメールの予約送信（押したときに事業所自身の Google Apps Script へ。ADR-0069）。メールはほかは `mailto:` で端末のアプリを開くだけ（ADR-0017）。道順は Maps URLs のリンクだけ（ADR-0018）。画面への意見は端末に溜め、押した人が共有の画面・メールで送る（ADR-0114）
- 自前の経路のサーバー・キーの要る API（Google Maps Platform など）。時刻で変わる移動時間（渋滞・朝夕の便・最終便）。公共交通の所要は日中の平均1つ（ADR-0115）
- スタッフの記録・位置・ジオフェンス・勤怠・通知・PWA のオフライン対応、相性の学習
- 勤務シフトの自動作成、日をまたいだ最適化（範囲の AI で組むは1日ずつ。ADR-0012）、定期パターンの日付指定・祝日（ADR-0013）
- 休みでの自動の振り替え、伝えた日の自動の組み直し（休みの人の訪問は除く。ADR-0111）、決まりごとを割当の条件に使うこと、案内文の送信（ADR-0013）
- 希望休の申請・承認・日数の確認と、それを考えたシフト作成、担当を限る期間・「なるべく」、印刷の書式設定・PDF（ADR-0014）
- 実績・打刻・請求・LINE・集金。勤務の見込みは予定からの見込み。拘束の上限を AI の条件にすること、退職者の訪問の自動の作り直し、段階ごとの期日管理、紹介元とのやりとりの記録、当日キャンセルの請求（ADR-0015）
- 欠勤の受付・通知の自動送信・有給の管理、欠勤を入れただけで振り直すこと（取り込み・貼り付け・希望休のあとの自動の組みは除く。ADR-0108・ADR-0111）、中止・日時変更の自動提案（ADR-0011）
- 名簿で人を消すこと（総入れ替えも終了・休止まで）、ほかのシートだけの入出力、読み込みの取り消し（ADR-0020）

## 3. 全体図

### L1 システムコンテキスト

```mermaid
flowchart TB
  user["事業所の管理者・事務［人］"]
  dev["開発者［人］"]
  sys["訪問ルートAI × GTFS"]
  tiles["地理院タイル［外部］<br/>背景地図の画像"]
  host["静的サイトの配信［外部］"]
  zip["郵便番号検索 zipcloud［外部］"]
  geo["国土地理院の住所検索［外部］"]
  osrm["OSRM の公開サーバー［外部］<br/>車の道路の所要"]
  gtfs["GTFSデータリポジトリ［外部］<br/>GTFS-JP の時刻表"]
  gas["事業所の Google Apps Script［外部］<br/>メールの予約送信"]
  gmaps["Google マップ［外部］<br/>道順の表示"]
  user -->|予定・担当・条件を直し、自動で組んだ担当表を見る| sys
  sys -->|背景地図を取得する| tiles
  sys -->|押したときだけ郵便番号を送る| zip
  sys -->|押したときだけ住所を送る| geo
  sys -->|押したときだけ地点の緯度・経度を送る| osrm
  sys -->|押したときだけ都道府県の番号とフィードの ID を送る（位置は送らない）| gtfs
  sys -->|押したときだけ宛先・件名・本文を預ける| gas
  user -->|道順のリンクを押すと端末が開く（アプリからは送らない）| gmaps
  dev -->|main へ push すると自動で公開される| host
  host -->|画面一式を配る| user
```

### L2 コンテナ

```mermaid
flowchart TB
  subgraph browser["利用者のブラウザ"]
    ui["画面［React 19 + Vite + TypeScript, HashRouter］<br/>予定・人・条件・空き状況・データ・設定"]
    worker["最適化ワーカー［Web Worker, TypeScript］<br/>焼きなましで割当と順番を解く（状態を持たない）"]
    ls[("端末保存［localStorage］<br/>データ一式（版付き JSON・1キー）")]
    idb[("端末保存［IndexedDB］<br/>画面への意見")]
  end
  cf["Cloudflare Workers［静的アセット］"]
  ci["GitHub Actions<br/>test → build → deploy／検査・e2e（PR・夜間）"]
  gsi["地理院タイル［外部］"]
  zipcloud["郵便番号検索 zipcloud［外部］"]
  gsiAddr["国土地理院の住所検索［外部］"]
  osrm["OSRM［外部］"]
  gtfs["api.gtfs-data.jp ＋ S3［外部］"]
  gas["事業所の GAS［外部］"]
  ui -->|postMessage: 問題・seed・反復回数| worker
  worker -->|postMessage: 進捗・結果| ui
  ui -->|同期で読み書き（保存は変更のたび、間引き）| ls
  ui -->|意見と画面の写し| idb
  ui -->|HTTPS: 画像| gsi
  ui -->|HTTPS: fetch（JSON）、読めなければ JSONP。押したときだけ| zipcloud
  ui -->|HTTPS: fetch（GeoJSON）。押したときだけ| gsiAddr
  ui -->|HTTPS: GET Table API。押したときだけ| osrm
  ui -->|HTTPS: GET フィード一覧・zip。押したときだけ| gtfs
  ui -->|HTTPS: POST（text/plain の JSON）。押したときだけ| gas
  ci -->|成果物を公開| cf
  cf -->|HTTPS: HTML/JS| ui
```

### L3 コンポーネント

```mermaid
flowchart LR
  subgraph ui["画面"]
    pages["pages（各画面）"]
  end
  store["store"]
  seed["seed"]
  domain["domain（日付・時刻・距離などの純粋関数）"]
  matching["matching（項目・条件 → 費用表）"]
  solver["solver（焼きなまし・Worker）"]
  evaluate["evaluate（採点と説明）"]
  excel["excel（Excel との変換）"]
  reassign["reassign（欠勤の振り直し）"]
  patterns["patterns（繰り返しの回の計算）"]
  pages -->|読む・書く| store
  pages -->|初期状態に戻す| store
  store -->|初期データを作らせる| seed
  pages -->|問題を作る| matching
  pages -->|解かせる| solver
  pages -->|案を採点・説明させる| evaluate
  matching -->|時刻・距離| domain
  solver -->|問題だけを読む| matching
  evaluate -->|費用表を使う| matching
  evaluate -->|時刻・稼働時間帯| domain
  seed -->|時刻・稼働時間帯| domain
  pages -->|書き出す・読み込む| excel
  excel -->|読み込んだデータを検査させる| store
  pages -->|振り直す訪問・案A・候補・差・案B の準備・連絡の一覧を求めさせる| reassign
  reassign -->|時刻と費用の計算だけを使う| matching
  matching -->|稼働時間帯から欠勤を差し引く| domain
  pages -->|繰り返しの回を計算させる・繰り返しを分けさせる| patterns
  vacancy["vacancy（空き状況・問い合わせの試算）"]
  pages -->|空き状況・試算・日の混み具合を求めさせる| vacancy
  vacancy -->|問題を作る・時刻| matching
  vacancy -->|他の人を変えずに入る人| reassign
  seed -->|過去の日の回を計算させる（伝えた内容を作る。seed/plans）| patterns
  patterns -->|日付・曜日| domain
  matching -->|休みの訪問を外す（leaveOn）| domain
  geocode["lib/geocode・lib/placeAll（外部の検索。ADR-0016）"]
  pages -->|ボタンを押したとき（名簿の読み込みの確認を含む）だけ郵便番号・住所を探させる| geocode
  mail["lib/mail・lib/mailto（メールの件名・本文・mailto。ADR-0017）"]
  pages -->|担当ごとの件名・本文と mailto の URL を作らせる| mail
  mail -->|その日の担当（訪問の担当）と確定したか| monthPrint["lib/monthPrint（printDay）"]
  chat["lib/chatText（日の予定のチャット用の文。ADR-0085）"]
  pages -->|1日の全員分の文を作らせ、クリップボードへ| chat
  chat -->|担当ごとの並び（dayByStaff）| mail
  features["features（機能の入り切りの表・ひな形。ADR-0028）"]
  pages -->|入っている機能だけ出す・URL を機能で見分ける| features
  matching -->|計算に効く入り切り（相性・担当を限る）| features
  maps["lib/mapsLink（Google マップの道順の URL。ADR-0018）"]
  pages -->|全行程・区間ごと・ここへ道案内の URL を作らせる| maps
  mail -->|日の予定のメールの道順| maps
  mailSchedule["lib/mailSchedule（予約送信の頼み・送る時刻・GAS を呼ぶ。ADR-0069）"]
  pages -->|押したときだけ事業所の GAS に預ける・取り消す・確かめる| mailSchedule
  store -->|この端末の接続の設定・預けた記録（DemoData と別のキー）| mailSchedule
  roadTable["lib/roadTable（道路の所要の表を取る。ADR-0101）"]
  pages -->|押したときだけ地点の緯度・経度を送って表を取らせる（components/RoadTravelChoice。管理者設定・登録の案内の③）| roadTable
  transitTable["lib/transitTable（公共交通の所要の表を作る。計算は transit/。ADR-0115）"]
  pages -->|押したときだけ都道府県の番号を渡して表を作らせる（components/TransitTableCard。管理者設定）| transitTable
  roadTable -->|GET（Table API）| osrm["OSRM の公開サーバー（OpenStreetMap の道路・車）"]
  transitTable -->|GET（フィード一覧・GTFS の zip）| gtfsRepo["GTFSデータリポジトリ（gtfs-data.jp）"]
  transit["transit（GTFS の読み取り・乗り継ぎの探索・所要の表）"]
  transitTable -->|zip を渡して表を作らせる| transit
  matching -->|表を引いて車の区間の移動を補正する（matching/roads）| domain
  matching -->|公共交通の表を引く・公共交通で行けない組（matching/transit・travel）| domain
  mailSchedule -->|POST（text/plain の JSON）| gas["事業所の Google Apps Script（gas/Code.gs。シートに預け、5分ごとに送る）"]
```

- 矢印は「読む・呼ぶ」。データを書き換えるのは store だけ
- 外部の検索（`lib/geocode`）と予約送信（`lib/mailSchedule` の `postMailSchedule`）と道路の所要の取得（`lib/roadTable` の `fetchRoadTable`）と公共交通の時刻表の取得（`lib/transitTable` の `fetchTransitTable`）を呼ぶのは画面だけ（ADR-0016・ADR-0069・ADR-0101・ADR-0115）。`lib/mail`・`lib/mailto`・`lib/mapsLink` は URL の文字を作る純粋関数で通信しない
- solver と evaluate は同じ費用表を使い、AI の提案と今の担当を**同じ物差し**で採点する

## 4. コンポーネントと責務

型・関数の形は §5。「決定的」＝乱数・`Date.now` を使わず、今日・今の時刻は引数で受ける純粋関数。

データの版は3（`DATA_VERSION`。版2で担当を訪問に持った。ADR-0053。版3は初期のプリセット「バランス」。ADR-0064）：担当は訪問に持ち（`Visit` の `staffId`・`start`・`pinned`）、AI の提案は「反映する」で訪問に書く。確定＝〈スタッフ〉に伝えた内容（`snapshots`）。その日の担当の並びは `lib/dayPlan` の `dayRoutes`。

確定（伝えた）の扱いはエキスパート機能（expert）の入り切りで分かれる（PRD D382。見せ方は `lib/settledView` の1か所）。
- 入：日・月・週の「確定（伝えた）」で `snapshots` に残し、あとの変更は「未連絡の変更」
- 切（既定）：確定の段階を出さない。今日〜1か月先（今日の1か月後の同じ日。無ければ月末）の日は、store の `update` が `lib/settled` の `autoTell` で伝えた記録を自動で付ける（書き方は `tellDay` と同じ）。そのあとの変更は訪問に「変更あり」の印（押すと連絡の一覧）、連絡の一覧の「連絡した」で今の担当・時刻を伝えた記録にする
- メールで送る・予約したときの伝えた記録は入切によらず付ける（`confirmByMail`）
- 記録する日（`lib/settled`。ADR-0089）：保存した訪問が変わった日と、訪問を変えない操作（勤務・休み・欠勤の直しなど compile の入力が変わる操作）で帯の種類が無くなった日（`clearedDays`）。帯の種類（担当なし・間に合わない・重なり・休みの人の訪問）が残る日は付けない（`tellIfNeeded`。自動の組みを待つ日・担当なしが残る日も）。日ごとの覚えは帯と同じ `lib/dayStatuses` の `dayBandOf`・`dayStatusMemo`。自動の組みが終わったら、書いたかに関わらず対象の日を `settleDates` で記録する（同じ1手）
- 自動の組みと伝えた日：切は伝えた日も担当なしの訪問を埋める（`lib/autoArrange` の `skipsToldDays`）。担当のある訪問は要対応でも伝えた日なら動かさず（`isMovable`。担当がその日に欠勤を持つ要対応の訪問だけは伝えた日も組み直す。帯の種類は `lib/dayStatuses` の `bandIssueKinds`。ADR-0111）、伝えた記録も書き換えない（足した訪問は「変更あり」）。入は伝えた日を飛ばす
- 記録を付ける update：`visits` を変える予定の直しすべて（組み・手直し・ドラッグ・まとめて直す・欠勤や最終勤務日の振り直し・空き時間に入れる・訪問の追加・取り消し・〈利用者さん〉の終了・仮押さえの取り消し・繰り返しの保存）。止める（`tell: false`）：名簿・予約の読み込み（ADR-0075）・古い記録を消す・訪問の種類を消す。visits を書き換えないほかの設定は記録されない
- 「変更あり」の印はマウスで押す（日・週・月のマスと札）。キーボードは日の画面の上の「変更あり N件」のチップ（Tab・Enter で連絡の一覧）。札の読み上げの名前に「変更あり：…」を含める

### store（データ一式の保存）
- 責務：`DemoData` の読み込み・保存・検査（zod）・版の確かめ（前の版（1・2）は移さず初期データで始める）・修復（repair）、JSON の書き出し・読み込み、初期状態に戻す、置き換える前の1世代の控え。書き換えは `update`・`replace`・`reset`・`restorePrevious`・`startFirstRun` だけ
- 画面へ：`useDemoData()`＝`data`・`update(fn, label?, opts?)`・`undo()`・`redo()`・`replace(d)`・`reset(features?)`・`saveError`・`keepPrevious(reason)`・`restorePrevious()`・`previous`・`restoreReleasePrevious()`・`releasePrevious`・`broken`・`outdated`・`brokenKept`・`dismissBroken()`・`needsFirstRun`・`redoingFirstRun`・`cancelFirstRun()`・`startFirstRun(answer)`・`askFirstRun()`・`externalReloads`・`replacedCount`・`previousDrops`・`releaseDrops`
- 持つデータ（持ち主）：localStorage の次のキー
  - `vrdemo:data:v1`：`DemoData`（1つの JSON）。`vrdemo:data:broken`：読めなかった元の文字
  - `vrdemo:data:prev`・`vrdemo:data:prev:info`：1世代の控え（置き換える前の `DemoData`）と `{ at, reason }`（時刻 ms・操作の名前）
  - `vrdemo:data:release-prev`・`vrdemo:data:release-prev:info`：更新前の控え（まだ見ていない更新があって開いたときに読んだ元の文字のまま）と `{ at, release }`（時刻 ms・更新の id）。1世代の控えとは別で、互いに上書きしない（ADR-0127。`store/releaseBackup.ts`・`releaseRestore.ts`）
  - DemoData の外（ブラウザごとの記録。版・書き出し・読み込み・初期状態に戻すの対象外。`src/contracts/` に足さない）：`vrdemo:features:start`（`all` なら最初の2問を出さない）・`vrdemo:booking:last`（最後の問2の答えの業種 `sitter`／`housekeeping`／`care`／`nursing`。前の版の `oneOff`／`regular` は ベビーシッター／訪問介護 として読む。ADR-0130）・`vrdemo:backup:last`（`{ date: 'YYYY-MM-DD', kind: 'json' | 'excel' }`）・`vrdemo:backup:reminded`（'YYYY-MM-DD'）
- 提供するAPI（`persist.ts`）：
  - `load()`・`loadWithStatus()`：保存データが無ければ、印 `all` なら `createInitialData(今日, {})`（すべて入）を書いて始め、無ければ最初の2問（`firstRun: true`。答えるまで書かず、読み直してもまた2問。仮のデータは空のデータ）。読めなければ元の文字を `vrdemo:data:broken` に退避して初期データで `broken: true`（退避が容量超過なら控えを捨ててもう1回。退避できたら初期データを書き、読み直すたびに作り直さない。できなければ元の文字を残して `brokenKept: false`）。前の版なら初期データで `outdated: true`（画面が「データの形が変わったので初期データで始めます」）
  - `brokenText()`：退避した元の文字（無ければ開いたときに覚えた文字、それも無ければ本体のキーの文字）
  - `save(data, onResult)`：300ms 間引き・`flushSave()`。結果は `(message, droppedPrevious, droppedRelease)`（容量超過なら1世代の控え → 更新前の控えの順に捨てて書き直す。捨てたか）
  - `startWithAnswer(answer)`：問2の答えを `vrdemo:booking:last` に残し、`lib/firstRun` の `createFirstRunData(answer, 今日)` を書く（呼び名・ひな形・データが答えで決まる）
  - `reset(features)`：features の既定は今の入り切り（今のデータが無ければ、印があれば答えのひな形、無ければ `{}`）。印 `vrdemo:booking:last` があれば `createFirstRunData({ start: 'demo', booking: 印 }, 今日, features)`、無い・印 `all` なら `createInitialData(今日, features)`
  - `exportJson`・`importJson`（前の版は `OUTDATED_MESSAGE` で断る）・`migrate(raw)`（既定値で読み必ず `repair`。§5「版と移行」）・`isOutdated(raw)`・`repair`
  - `backup()`：例外の画面の控え。待っている保存を先に書き、画面の最新のデータ（`rememberCurrent`。`load`・`save`・`reset` でも覚える）か保存してある文字と、退避した壊れた文字を別のファイルとして返し、保存の失敗の文言を添える
- 〈スタッフ〉のメモ `note`（PRD D497。ADR-0129）：任意・500字。空・無いは省く。Excel は「アイコン」の次の列「メモ」
- 〈スタッフ〉のアイコン `icon`（PRD D299）：zod は形だけ（前後の空白なし・32コード単位まで。無ければ ''。合わなければ読み込みを止める）。2文字までは入れる所（画面・Excel）で見る（`Intl.Segmenter` の無い環境でも読めるように）。repair は触らない。画像は持たない
- repair（いない物を指す参照を除き、ID の重複は最初の1件）：
  - 相性・上書き・振り直しの情報（`reassigns`）の `base*`（`absenceIds` は残す）・伝えた内容（`snapshots`。日付とキーがそろわない・いない訪問は外す）
  - 条件の重み・必須（`data.rules`）はいつも点数の基準のプリセットにそろえる（重みは1組）
  - プリセット：6つまで・0件なら初期の3種・重みは 0〜5・0.5刻み（`clampWeight`）・必須にできない型の必須は外す。`scorePresetId` が無効なら先頭
  - 欠勤は同じ人・同じ日の最後の1件。種類は20まで
  - パターン：いない〈利用者さん〉のものを除く、無効な `typeId`・`usualStaffId` は null、`weekdays`・`monthWeeks` は重なりなしの昇順（毎週系の `monthWeeks` は `[]`）、`dayTimes` はパターンの曜日だけ・曜日ごと最初の1件・曜日の順
  - 訪問：無効な `typeId`・`pattern` は null（訪問は残す）。取り消していない訪問の `cancelKind` は null。いない・休止中の担当は null（ピンも外す）。担当の無い訪問のピンは外す
  - `allowedStaffIds`：いない・休止中の人と重なりを除く（空になれば限らない）。active・tentative を段階に合わせる（`stageFlags`）
- 最初の2問・更新の知らせ（PRD D276・D379〜D381・D437）：
  - 出さない印は `store/start.ts` の `startsWithAll(getStorage)`（保存データが無いときだけ読む。画面からは書かない。e2e の `scripts/lib/startFeatures.cjs` と全機能を見せるデモの前準備）
  - 内部の `firstRun`（`'first'`＝初めて開いた・`'redo'`＝「最初の設定をやり直す」のあと・`'release'`＝まだ見ていないデモの更新がある（`loadWithStatus` の `releaseNotes`。`store/start.ts` の `seenRelease`／`rememberRelease`、キー `vrdemo:release:seen`）・`null`）が null 以外のあいだ `needsFirstRun` が真で、`components/FirstRunPage` の `FirstRunGate` が本体の代わりに2問を出す。`first` のあいだは仮の空データを保存しない（StrictMode の2回実行でも）
  - `startFirstRun(answer)`：`redo` なら先に `keepPrevious('最初の設定をやり直す')`、`release` なら今のデータが更新前の控えと違うときだけ `keepPrevious('デモの更新で始め直す')`（同じなら前からある1世代の控えを上書きしない。`releaseBackupHolds`）、`startWithAnswer` で書き、`replace` と同じに履歴を捨てて `replacedCount` を増やす（Ctrl+Z の対象外）。`askFirstRun()` は2問を出すだけ。`redoingFirstRun` のときだけ従のボタン「閉じる」（`cancelFirstRun()` で今のデータのまま）。`release` の「今のデータを使い続ける」も `cancelFirstRun()`（`keepAfterRelease` で今の版を見たことにする）。今の版の印は `startWithAnswer`・印 `all`・読めなかったデータでも書く（`rememberRelease` は今の印より新しいときだけ書く。id の新旧は `compareRelease`）。別のタブの保存を受けても `release` の知らせは閉じない
- デモを作った直後の1回の組み（PRD D409。ADR-0079）：`startWithAnswer`・`reset` は `store/start.ts` の `arrangesAfterStart({ kind: 'answer', start } | { kind: 'reset' })`（「デモで試す」・初期状態に戻すときだけ真）が真なら sessionStorage の印（`ARRANGE_PENDING_KEY`。`markArrangeAfterStart`）を書き、偽なら消す。store は起動時と作り直した直後に印を読み（`arrangePending`）`startArrange` を置く。`components/autoArrangeHost` が新しいデータで `requestBandArrange`（帯の［要対応を組む］と同じ依頼・知らせ・［元に戻す］）を1回出し、`takeStartArrange`・`clearArrangePending` で印を消す。例外の画面の「データを初期状態に戻す」（`main.tsx` の `reset` → 読み直し）でも組む。StrictMode の付け直しでは依頼し直す。開いただけ・ふつうの読み直しでは組まない
- 1世代の控え（PRD D227）：
  - `keepPrevious(data, reason, at)`：置き換える前のデータを書く（上書き）。書けなければ前の世代を消して1回試し直し、だめなら前の世代を書き戻して `{ kept: false, why: '控えを残せません：容量不足' }`（操作は止めない）。`cancel()` で前の世代に戻す。画面は確認で OK のあとに残し、確認の本文は `canKeepPrevious()` の見込み（保存が使えない・最後の保存が容量超過なら「容量不足」）
  - `previousInfo()`（`{ at, reason, release? }`）・`readPrevious()`（`importJson` を通す）・`exportPrevious()`（控えの JSON の Blob）・`samePreviousInfo(a, b)`（同じなら state を替えない）
  - 更新前の控え（PRD D489・D491・D494。ADR-0127）：`loadWithStatus` は知らせる更新があれば `keepBeforeRelease(読んだ元の文字, LATEST_RELEASE)`（`store/releaseBackup.ts`。`vrdemo:data:release-prev` に書く。同じ更新の控えがあれば時刻を変えずに返す。書けなければ古い更新前の控えを捨てて1回だけ試し直し、それでも書けなければ古い控えを書き戻して `{ kept: false, why }`。今のデータ・1世代の控えには触らない）を呼び、結果を `releaseBackup` で返す。戻すのは `restoreReleasePrevious(now)`（`store/releaseRestore.ts`。元の文字を `importJson` で migrate・repair に通し、いまのデータを `keepPrevious` で1世代の控えに残してから返す。残せなければ戻さない。更新前の控えは残す）。`keepPrevious` は書けなければ前の世代を書き戻す（cancel を呼ばなくても消えない）。react は `releaseBackup`（残せた控えは今のキーにまだあるときだけ）・`releasePrevious`・`releaseNotesAtOpen`（開いたときの未読の更新）・`freshStart`（保存データが無く2問で作った）を画面に渡す。更新の画面で作り直すときは、今のデータが更新前の控えと違えば（`releaseBackupHolds`）今のデータを1世代の控えに残してから作り直す
  - `swapPrevious(now)`（react の `restorePrevious()`）：いまのデータを「直前の状態に戻す」として控えてから控えのデータを返す（もう一度戻せる）。控えに残せなければ戻さず「いまのデータを控えに残せないため戻せません：容量不足」
  - 本体の保存（`writeNow`）が容量超過なら控えを捨ててもう1回書き、`previousDrops` を増やす（トースト「容量が足りないため、直前の状態の控えを消しました」）
- 最後に書き出した日：`store/backup.ts` の `backupMemory`（`lastExport()`・`markExported(kind, date)`・`lastReminded()`・`markReminded(date)`。`createBackupMemory(getStorage)`）。知らせるかは `lib/backupReminder` の `shouldRemindBackup`
- 自動の伝えた記録：`update(fn, label?, opts?)` が結果に `autoTell(before, after, today)` を通す（§4 冒頭。同じ1手で、元に戻すで一緒に戻る）。`opts.tell: false` で止める。`undo`・`redo`・`replace`・`reset`・`restorePrevious`・別のタブの読み直しは付けない
- 全体の元に戻す（PRD D329）：`update` の1回を1手として `lib/history` の `appHistory` に積む（StrictMode の2回目は同じ update の印で置き換える）。50手まで・保存しない。`undo()`・`redo()` は積まない。`replace`・`reset`・`restorePrevious`・別のタブの読み直しで履歴を捨てる
- 別のタブ：`storage` イベントで `vrdemo:data:v1` が変われば読み直し（書き戻さない）、`externalReloads` を増やす。丸ごとの差し替え（`replace`・`reset`・`restorePrevious`・別のタブ）で `replacedCount` を増やす（組んでいる月の AI で組むを止める）。控えのキーが変われば `previous` を読み直す
- 依存するもの：seed（`seed/plans` の `createInitialData` も）、presets（重みをそろえる）、zod
- 配置：`src/store/`（保存・読み込み・控え・検査は React に依存しない `persist.ts`、Provider と `useDemoData` は `react.tsx`、入口は `index.ts`）
- 完了の条件：
  - [ ] 壊れた JSON は元のデータを残して日本語のエラーを返す（画面が真っ白にならない）。前の版のデータは移さず初期データで始め、知らせる（テスト）
  - [ ] 書き出し → 読み込みで同じデータに戻る（欠勤・振り直し・種類・パターン・休み・伝えた内容を含む。テスト）
  - [ ] 容量超過で書き出しと「古い訪問を片づける」を促す（`QUOTA_MESSAGE`）
  - [ ] 置き換える前の1世代の控え・取り消しで前の世代・容量超過なら残さず理由（テスト）
  - [ ] 古いデータが §5 の既定値で読め、repair が効き、直す所の無い〈利用者さん〉は同じ物（テスト）

### seed（デモの初期データ）
- 責務：PoC本体 `scripts/seedDemo.ts` の生成（〈スタッフ〉8人・訪問先20か所・稼働時間帯の上書き）を写し（名前・住所・位置・移動手段は京都市の公共施設に置き換えた。範囲は市バスの密な中心部で、東山の山すそ・北区や左京区の住宅地など車を停めにくい所も混ぜる。移動手段は公共交通4・自転車1・徒歩1・車2）、項目・条件・相性・種類・繰り返し・プリセットの初期値を足す。起動したときの初期データは過去の日（前の月の1日〜昨日）を伝えた状態、今日からは繰り返しの担当のまま（AI で組まない。PRD D322）。日付だけで結果が決まる
- 持つデータ（持ち主）：なし
- 提供するAPI：
  - `createDemoData(today)`（繰り返しと繰り返しの担当。保存した回は入れない）
  - `seed/plans` の `createInitialData(today, features = {})`：機能の入り切りを入れ、今日からのその日に担当できない回を担当なしにし、過去の日を伝えた状態にする（store が起動・初期化で使う）
  - `seed/oneOff` の `createOneOffDemoData(today, features)`、`seed/blank` の `createBlankData(today, org, visitTypes)`・`ONE_OFF_VISIT_TYPES`・`REGULAR_VISIT_TYPES`
  - `seedPatternStart(today)`・`seedPatterns`、`INITIAL_PRESETS`・`initialPresets()`・`applyPreset(rules, preset)`・`matchesPreset`・`presetOf(rules, presets)`・`scorePresetOf(presets, id)`（無ければ先頭）・`scoreRulesOf(data)`（条件に点数の基準のプリセットを当てたもの。0件なら条件そのもの）
  - テスト用：`seed/plans.testkit.ts` の `withSeedPlans(data, today, days = 7)`（AI で組んだ日のあるデータ）
- 単発のデモ（`seed/oneOff.ts`。PRD D380）：ベビーシッター型の架空の事業所。お客様6・シッター4（京都市の公共施設の近く）と、今日から14日（`ONE_OFF_DEMO_DAYS`）の単発の予約（日の番号を7で割った余りで1〜3件、同じ日に同じお客様は重ならない。繰り返し・伝えた記録なし）。担当は `generateDay`（手作業らしい割当）。種類は「見守り・保育」（必要条件なし）
- 空のデータ（`seed/blank.ts`。PRD D381）：人・訪問・繰り返しなし。訪問の種類（定期＝介護・リハビリ、単発＝見守り・保育）・呼び名・機能の入り切りと、今の初期データと同じ項目・条件・プリセット。事業所名は `OWN_ORG_NAME`「自分の事業所」。単発のデモと共通の土台
- 初期データ：
  - 繰り返しは前の月の1日（`seedPatternStart`）から。前の月の1日〜昨日は `withPastTold` で伝えた内容を入れる（取り消していない訪問の繰り返しの担当。開始は null。確定の時刻はその日の18:00（日本時間））
  - 今日から14日（`DEMO_DAYS`）で繰り返しの担当がその日に担当できない回（`compile` の可否が否：s1 の時間休・s7 の遅出・休み・欠勤・必須の条件・相性×）は、`seed/plans` の `withUnfitUnassigned` で担当なし・開始なし・ピンなし・`edited: false` の保存した回にする（繰り返しの担当は変えない）。D409 の自動の組みが埋めるので、帯に重なり・休みの人が残らない
  - 繰り返しの担当（`seed/usualAssign` の `withUsualStaff`）：内部で作った割当でその〈利用者さん〉を多く担当した順に、繰り返しの曜日すべてでその回を担当でき（`compile` の可否。勤務の上書きは入れない）、同じ人のほかの回と30分（`USUAL_GAP_MINUTES`）より近く重ならず、それらを開始の順に回るルートが時刻の規則（`scheduleRoute` の strict）を満たす人。移動は計算と同じ（その人の手段の行列・公共交通の所要の表・公共交通で行けない組。ADR-0116）。いなければ null
  - 呼び方は「スタッフ」（`domain/terms.ts` の care の既定「ヘルパー」は写したまま）。訪問は希望の時刻ちょうど（c4 だけ終わりの 10:30。日曜に担当が足りなくなるため）
  - 項目：スタッフ側は性別・資格（介護福祉士/看護師/保育士/初任者研修/理学療法士/作業療法士/言語聴覚士の7つ。職員台帳のほかの資格・研修は、読み込んだときに値のある列だけを「資格」「研修」の選択肢に足す（`excel/staffLedgerItems`。PRD D443・ADR-0109））・経験年数（開始年。値は 2026 年の年数から逆算した年）・得意（高齢/子ども/障害/家事/話し相手/料理）・喫煙者・ペット可。訪問先側はペットあり・喫煙環境・対象（高齢/子ども/障害）
  - 性別希望（c6・c18 女性、c11 男性）は性別＋必要条件、NG（c2→s2、c12→s7）は相性 ×
  - 種類：介護（色0。資格に介護福祉士・初任者研修・看護師のどれか）、リハビリ（色3。理学療法士・作業療法士・言語聴覚士のどれか）。理学療法士は s4・s7
  - 繰り返し：〈利用者さん〉ごとに1つ（ID＝〈利用者さん〉の ID。平日の1曜日だけ休み・`weekend` の印で土日も。毎週。時刻・所要は `slot`。子どもは種類なし、ほかは介護）。リハビリ40分を c7（水 14:00・s4）・c14（金 15:00・s7）。回は保存せず見るときに計算する（ID `${日付}_${繰り返しID}`）
  - 決まりごとの例は c2・c4・c9・c13（`VISIT_RULE_SEEDS`）。欠勤・休みなし。`scorePresetId` は `balance`
- 依存するもの：domain、patterns（`seed/plans` が過去の日の回を計算する）、matching（`seed/plans` がその日に担当できるかを `compile` で見る。`seed/usualAssign` がいつもの担当を `compile`・`scheduleRoute` で確かめる。`seed/generate` が条件を判定する）。`seed/plans.testkit.ts` だけ solver・`lib/dayPlan`
- 配置：`src/seed/`
- 完了の条件：
  - [ ] 同じ日付で同じデータ。繰り返しの担当は重ならない人（テスト）
  - [ ] 初期データ → デモで始めるときの自動の組みのあと、帯に重なり・休みの人が無く、変更ありの日も無い（テスト `seed/plans.demoStart.test.ts`）
  - [ ] `createInitialData`：過去（前の月の1日〜昨日）は確定済み・今日からは伝えた内容が無く、保存した回はその日に担当できない回の担当なしだけ（ほかは繰り返しの担当のまま）（テスト）
  - [ ] 性別希望・NG・種類・繰り返し・訪問の ID が上のとおり、プリセットは §5 の3種（テスト）

### domain（日付・時刻・距離などの純粋関数）
- 責務：時刻（`hhmmToMinutes` など）、距離と移動の概算（`distanceMeters`・`estimateLeg`。係数は `Org.lineTravel`）、稼働時間帯（`availabilityOf`・`withinSlots`）、担当の列の時刻の補助（`domain/scheduleModel.ts`。PoC本体 `web/src/features/admin/schedule/model.ts` の `timeOrder`・`timesOf`・`windowText`）
- 持つデータ（持ち主）：なし
- 提供するAPI：PoC本体と同じ名前・引数（写したコミットをファイル先頭に書く）。デモ独自（コメントに明記）：`withoutAbsences(slots, absences)`（`domain/availability.ts`。「その日に働ける時間帯」を決めるのはこのファイルだけ）、`afterLastDay(base, date)`（`availabilityOf` は最終勤務日の後なら上書きがあっても空）、`leaveOn(leaves, clientId, date)`・`isOnLeave(leaves, visit)`（`domain/leaves.ts`。休みの判定はこれだけ）
- 依存するもの：なし（zod のみ）
- 配置：`src/domain/`
- 完了の条件：
  - [ ] PoC本体の該当テストを写して通る
  - [ ] `withoutAbsences`：終日で空、9〜18時から 9〜12時を引くと 12〜18時、15:00〜で 9〜15時、〜11:00 で 11〜18時、12〜13時で 9〜12・13〜18時、時間帯の外は変わらない、複数でも開始の順・重なりなし（テスト）
  - [ ] `leaveOn`：開始日・終了日の当日は休み、前日・翌日・別の人は休みでない（テスト）

### matching（項目・条件 → 費用表）
- 責務：項目・特性・必要条件・希望・相性・条件を、solver が読む**問題（`Problem`）**に変換する。①可否 ②割当費用（§5「費用の物差し」）③負担の均等の目安 ④移動・待ちの行列と係数。訪問×スタッフごとの**理由**も返す
- 持つデータ（持ち主）：なし
- 提供するAPI：`compile(data: CompileInput, date, pins?)`（問題に入る〈スタッフ〉は利用中の人。`pins` の訪問はその担当だけ可＝理由 `pin`「ピン（手直し）」）、`matches(cond, item, value, date)`（開始年の項目は date の年までの年数で比べる）・`yearsSince(startYear, date)`・`conditionText`・`scheduleRoute`（時刻の唯一の実装）・`routeCost`・`travelOf`（人の移動の行列。ADR-0116）・`blockedLegs`・`balancePoints`・`balanceOff`・`totalPoints`・`dropPointsOf`・`fitStart`・`naiveSeqs`、`bestInsertion(problem, routes, visitId, staffId)`（strict で最も安い位置、無ければ開始の順に lenient で入れて違反として見せる）
- 可否で外す原因（`points` は Infinity）：
  - 必須の条件、相性 ×（重み・必須によらない）
  - 稼働時間帯（`slot`）：欠勤は差し引き、文は `ABSENT_ALL_DAY`「欠勤（終日）」・`ABSENT_NO_HOURS`「欠勤で稼働時間がない」・`ABSENCE_OVERLAP`「欠勤の時間と重なる」。最終勤務日の後は `AFTER_LAST_DAY`「最終勤務日の後」
  - 種類（`visitType`）：種類の `requirements` を満たさない条件ごとに「種類（〈名前〉）：〈条件の文〉 ✗」。満たせば ✓・0点。いない種類は無視
  - 担当を限る（`allowedStaff`）：`allowedStaffIds` のうち問題にいる人が1人以上いればその人たちだけ可。理由「担当を限る：山田、佐藤 ✗／✓」（問題にいる限った人を並べた順）
  - 種類と担当を限るは常に必須で、条件の重み・プリセット・達成の件数に関係しない
- 期間つきの訪問先（住所2。ADR-0105）：その日の訪問先は `domain/place2` の `placeOn`・`clientOn` だけで決める（`Client.place2` の期間内なら住所2、ほかは `place`）。`compile` は〈利用者さん〉をその日の訪問先に置き換えてから移動の行列・遠方の印を作る。日の画面（`useDayModel`）・日のメール・訪問の詳細と道順も同じ置き換えを使い、置き換えた〈利用者さん〉でデータを書き換えない
- 移動の行列（`matching/travel` の `travelMatrices`）：〈利用者さん〉に移動時間（片道・分。`place.travelMinutes`）があれば、その地点への・からの移動はその分数（両側にあれば長いほう）・0 m（ADR-0096）。それ以外で位置が未登録の地点への移動は `UNPLACED_TRAVEL_MIN`（30分）・0 m とみる（ADR-0093。移動時間がある〈利用者さん〉には `noPlace` の点を足さない）。地点の鍵（訪問は `'c:'+clientId`、自宅は `'s:'+staffId`）が同じ地点どうしは位置が無くても 0 分（同じ〈利用者さん〉の続けた訪問を同じ担当が持てる）。車の区間で道路の所要の表（`DemoData.roads`。地点ごとに近い順 50 件。`matching/roads` の `roadModelOf` が緯度・経度の小数5桁で引き、索引は表ごとに1回だけ作る）に組があれば、移動＝`org.roadTravel.parkMinutes` ＋ `trafficFactor` × 所要（分）・距離＝道のり（ADR-0101）。無ければ `estimateLeg`（直線距離 × `org.lineTravel.detourFactor` ÷ 車は `driveKmh`・ほかは決まった速さ）。公共交通の区間は公共交通の所要の表（`DemoData.transit`。ADR-0115）に組があればその所要、表で「公共交通で行けない」組はその人の公共交通で行けないときの手段（自転車＝直線距離からの見積もり、車＝車の区間、なし＝つながない組 `TravelMatrix.blocked`。ADR-0116）。行列は手段の組（移動手段と、公共交通なら行けないときの手段）ごとに1つ作り（`Problem.travels`・`ProblemStaff.travel`。同じ組の人は共有）、自宅が絡む区間も訪問先どうしの区間も、その行列の人の手段で計る。行列・距離を引くのは `travelOf(problem, staff)` だけ。点数の下限（`normalize`）は担当できる人の行列の最小
- 同行の組（2人体制・研修同行。ADR-0125）：組の判定は `domain/companion` の `companionsOf`（同じ日・同じ〈利用者さん〉・同じ開始（早）・取り消していない訪問が2件以上で、うち1件以上に `accompany` があるもの）。組の訪問は `ProblemVisit.companion` を持ち、latest＝earliest（同じ人は組の2件を回れない）。`'trainee'` は人の条件（種類の必要条件・担当を限る・条件の点）を見ない。続く訪問（`chain`）の組にしない。1訪問1人のまま
- 遠方（出張。ADR-0096）：`place.farTrip` の〈利用者さん〉の訪問は `ProblemVisit.solo`。`scheduleRoute`（strict）・`routeCost` は遠方の訪問とほかの〈利用者さん〉の訪問が同じ列なら不可（`soloBroken`）、列の最初の遠方の訪問は家を出る時刻を勤務の開始に縛らない。可否（`allowed`）には入れない。理由のキー・文（`FAR_TRIP_RULE_ID`「遠方（出張）の日はほかの訪問を入れません」・`TRAVEL_TOO_FAR_RULE_ID`「移動が間に合わない（片道 約N分）」）は `matching/travel` に置き、evaluate の explain（担当なしの理由）と採点（守れない条件）が使う。つながない組（公共交通で行けない。ADR-0116）を含む列も `scheduleRoute`（strict）・`routeCost` で不可（可否には入れない）。担当なしの理由 `NO_TRANSIT_RULE_ID`「公共交通で行けない」は、どの位置に入れても来る・出る区間がつながらないとき（`staffCause`）。手で入れた担当は守れない条件。見分けと案内は `lib/travelReasons`
- 問題に入れない訪問：取り消し、休み（`leaveOn`）の〈利用者さん〉の訪問。AI で組む（担当を組む・比較）・空き状況・振り直しはどれも compile を通る
- いつもの担当（`continuity`）：訪問の `pattern` の繰り返しの `usualStaffId`（単発の訪問は無し）
- 機能の入り切り：`compat` が切なら相性（値・条件・×）を、`allowedStaff` が切なら `allowedStaffIds` を読まない。切ったときの問題はデータが空のときと同じ。休み・欠勤・希望休・最終勤務日・繰り返しは常に読む
- 案B：`problem.stay` があれば `routeCost` に、担当が `stay.staff[v]` と違う1件に `movePoints`、`stay.start[v]` からのずれ1分に `minutePoints`。`scheduleRoute`・採点には足さない。`dropPointsOf` は `stay.keep[v]` なら `KEEP_DROP_POINTS`（採点の `totalPoints` は常に `DROP_POINTS`）
- 依存するもの：domain、contracts の `org.features`（相性・担当を限るの入り切り）
- 配置：`src/matching/`
- 完了の条件：
  - [ ] 重み0の条件は費用にも理由にも出ない。必須を満たさない組は可否で外れる（テスト）
  - [ ] 項目を消すと参照する条件は「無効（項目がない）」になり、計算は止まらない
  - [ ] 担当の候補がいない訪問は `infeasible` に訪問と原因が入る
  - [ ] 欠勤・種類・担当を限る・休み・最終勤務日の可否と理由が上のとおり。それが無い問題は変わらない。限った人が休みの日は infeasible に原因（テスト）
  - [ ] `compat`・`allowedStaff` を切った問題、stay の減点が上のとおり（テスト）
  - [ ] 移動時間（片道・分）の行列・遠方（出張）の列の不可と家を出る時刻・担当なしの理由（`travelTooFar`・`farTrip`）が上のとおり（テスト `matching/travel.test.ts`）
  - [ ] 手段の組ごとの行列（同じ組の人は共有）・公共交通で行けない組の計り方（自転車・車・なし）・つながない組の不可と理由（`noTransit`）・印の無い古い表が上のとおり（テスト `matching/transitFallback.test.ts`）

### solver（最適化・Web Worker）
- 責務：`Problem` を受け、時間の約束・稼働時間帯・可否を破らずに `移動分 + 待ち分×係数 + 割当費用 + 均等の費用 + 落とした訪問の点` を最小にする割当と順番を返す。焼きなまし。決定的な乱数（seed）と**反復回数**で止める（時刻で止めない。PRD D10）
- 持つデータ（持ち主）：なし
- 提供するAPI：Worker メッセージ（§5）、純粋関数 `solve(problem, options, onProgress?)`・`createSolver`（テストは Worker なし）、`runSolve(problem, options)`（Worker。30秒で `stop`）、`defaultIterations(problem)`（目安3秒）、`mulberry32`
- 初期解：貪欲な初期解と素朴な案（`naiveSeqs`）の費用の低い方（AI の案 ≤ 素朴な案）。`options.initial` は、どの列も可・strict・件数の上限内のときだけ候補にし、費用（stay 込み）が高くなければそこから始める（同じならこちら）
- 落とした点は訪問ごと（`dropPointsOf`）で、入れる・外す・入れ替え（eject）の差分と全体の両方に入れる（途中で一時的に落とすのは許す）。`SolveResult.score` は stay を含まず evaluate と同じ。進み具合の `bestScore` は stay 込み
- 依存するもの：matching
- 配置：`src/solver/`
- 完了の条件：
  - [ ] 同じ問題・seed・反復回数で同じ結果（テスト）
  - [ ] 案は可否・時間の約束・稼働時間帯を必ず守る（性質テスト）
  - [ ] 8人・20件で3秒、30人・150件で30秒以内（中位のノートPC）。「止める」でそれまでの最良案
  - [ ] 重み0・移動だけで、近さを見ない割当より総移動が短い（テスト）
  - [ ] `initial` を渡すと結果 ≤ 候補の費用。可でない組を含む候補は使わない（テスト）

### evaluate（採点と説明）
- 責務：今の担当・AI の提案・振り直しの案・素朴な案を同じ `Problem` で採点する。合計点・移動・待ち・距離、条件ごとの達成/違反、訪問ごとの理由（`相性◎` `希望○ 女性` `資格✓` `継続` `移動+12分`。点の絶対値の大きい順に3つ）、守れなかった必須（手で入れた担当は警告だけ）、2つの割当の差
- 持つデータ（持ち主）：なし
- 提供するAPI：`score`・`explain`・`diff`・`normalize`・`toHundred`・`hundredBreakdown`・`ruleLowerBounds`・`naivePlan`・`achievements`（§5「点数」）
- stay は採点に入れない（案B も点数の基準で採点し、変更の数は `reassignDiff` で見せる）。条件の ID でない理由（`visitType`・`allowedStaff` など）は達成に数えない
- 遠方（出張。ADR-0096）：手で遠方の訪問とほかの〈利用者さん〉の訪問を同じ列に入れたら、遠方の訪問を守れない条件（`notAllowed`・`FAR_TRIP_LABEL`）。担当なしの理由（explain）は候補の担当ごとに、遠方の日なら `farTrip`、その訪問だけでも家からの移動で間に合わなければ `travelTooFar`「移動が間に合わない（片道 約N分）」、ほかは今までどおり（重なる訪問の時刻・件数の上限・兼ね合い）
- 担当なしの組めない理由（PRD D430。ADR-0098）：evaluate の `unplacedCauses(problem, routes, only?)` が、列に入っていない訪問ごとに担当1人ずつの原因（可の人は explain と同じ `staffCause` の1件、可でない人は null）を返す（判定は足さない）。`lib/unassignedReason` が、可でない人は problem.reasons の Infinity の理由（文の定数 `DAY_OFF`・`OUTSIDE_HOURS`・`AFTER_LAST_DAY`・欠勤の文、ruleId `allowedStaff`・相性の `level`）、可の人は原因の ruleId から型を決め、短い理由・内訳・案内・直す画面（`HardLink`）にまとめる。訪問の詳細・日の予定・「担当を変える ▾」・要対応の帯・自動の組みの知らせ・予約の読み込みの確認（`lib/bookingFit`）が同じ型と言葉を使う
- 依存するもの：matching、domain
- 配置：`src/evaluate/`
- 完了の条件：
  - [ ] solver の内部の費用と `score` が一致。AI の案 ≤ 素朴な案・点 > 0（seed の14日・各プリセット）、素朴な案は上限・必須を守る（テスト）
  - [ ] 点数：単調、0〜100、下限は100点、1件10分余計で90点、0件は100点、内訳の合計＝100−点数、下限 ≤ 必須を守るどの案（テスト）
  - [ ] 達成：分母は判定のある割当済みの訪問、分子は判定をすべて満たした訪問。相性は ◎○△× の件数、均等は帯に収まった人数（テスト）

### reassign（欠勤の振り直し。ADR-0011）
- 責務：欠勤を差し引いた問題と元の案から、振り直す訪問（`targetsOf`）、案A「空き時間に入れるだけ」（`reassign`）、候補（`candidatesFor`・`placeVisit`）、差（`reassignDiff`）、欠勤の人に残る訪問（`leftOf`）、案B「少し動かしてよい」の準備とまとめ（`prepareAnneal`・`finishAnneal`・`settleAnneal`・`annealCost`）、連絡の一覧（`contactsOf`）、空き状況の判定（`fitsOf`）を出す。決定的。いまの時刻は扱わない（過去の欠勤は登録しない前提）。`DemoData` は読み書きしない
- 持つデータ（持ち主）：なし
- 提供するAPI：§5「`contracts/reassign.ts`」
- 振り直す訪問（欠勤の人＝その日に欠勤のある全員）：
  - `absence`：元の案の時刻（`base.problem`＝その日の欠勤を除いた問題での lenient）が、差し引く前の稼働時間帯に収まり後には収まらない訪問すべて（後ろへずらせば入る訪問も）と、欠勤のせいで可にならない訪問
  - `notAllowed`：`base.problem` でも可でない元からの違反
  - `unreachable`：残りを列の順に足し、strict で回れなくなる訪問（欠勤明けに間に合わない等）
- 案A：
  - 位置は可・件数の上限内・その列の開始時刻を変えずに strict で回れる所（欠勤の人も欠勤でない時間なら可）
  - 入れられる人の少ない訪問から、同じなら regret（最良と次善の差。次善が無ければ最大）の大きい順、開始の早い順、問題の順。1件ごとに数え直す
  - 増える費用（移動＋待ち×係数＋割当＋均等の増分）が最も少ない位置。同じなら staff の順・前の位置
  - 入らない訪問は `unplaced`（欠勤の人に残さない）。元から入らない訪問・問題に無い人と訪問は触らない。`pins` は担当のいるすべての訪問
- 候補：fits の人（増える費用の順）→ ずらせば入る人（`shiftMinutes` の絶対値の順、同じなら遅らせる方。5分刻み・±120分。時刻以外の必須の原因が無く上限内の人だけ探す）→ 入らない人。同じなら staff の順。列が元から回れない人は `routeBroken`。上限・必須に合わない人にも入れられる（違反として見せる）
- `placeVisit`：候補の「入る」と同じ位置、無ければ strict の最良、無ければ開始の順（lenient）。訪問の時刻は変えない（遅れは `delayedCount`・`maxDelayMinutes` で画面が確認を出す）
- `leftOf`：今の担当に `targetsOf` を当てた `absence`・`unreachable`（手直しで戻した等）
- 案B：
  - `stay.staff`・`stay.start` は元の案の担当・開始（振り直す訪問・元の案に無い訪問の担当は null）。減点 `stayPointsOf(w)`：担当が変わる1件 w×10・ずれ1分 w×0.2（振り直す訪問の担当の変化は減点しない、時刻のずれは減点する）。元の案で入らなかった訪問は可にしない
  - `stay.keep`＝案A に入っている訪問すべて（案A で入れた振り直す訪問も。落とした点10倍。入れ替えをしない）。案A の列が使えない人（可でない・回れない・上限超え）は `held` として列ごと案A のまま
  - 初期解は案A。`finishAnneal` は問題に無い人・訪問を案A のまま、pins は担当のいるすべて、`placed`（`addedCost`・`addedTravel` は0）・`unplaced` は振り直す訪問
  - `settleAnneal`：`keep` の訪問を落とした（`keepDropped`）、案A の `annealCost` が有限でない・案B の方が高い（`notBetter`）なら案A と理由を返す
- `contactsOf`：元の案（`base.problem`）と振り直した担当の lenient の差。担当が変わる訪問（入らない訪問も）、開始が四捨五入で1分以上変わる訪問、スタッフごとの増える・外れる・開始が変わる訪問（staff の順・開始の順）。`reassignDiff` と同じ規則
- 依存するもの：contracts、matching（時刻と費用の計算だけ）。solver・evaluate・store・画面には依存しない
- 配置：`src/reassign/`（`greedy`＝targetsOf・leftOf・reassign、`candidates`＝candidatesFor・fitsOf・placeVisit、`diff`＝reassignDiff、`anneal`＝案B、`contacts`＝contactsOf、`shared`＝共通の下請け。`index.ts` はこれらと型を再 export するだけ）
- 完了の条件：
  - [ ] 3種の振り直す訪問が上のとおり。seed の s4 の終日・午前の欠勤で該当の訪問が振り直される（テスト）
  - [ ] 他の人の担当・順番・開始時刻は変わらず、振り直した訪問は可・strict・上限内（性質テスト：seed の14日・各スタッフの終日・午前・午後）
  - [ ] 入れる順・候補の並び・`placeVisit`・差が上のとおり。同じ入力で同じ結果（テスト）
  - [ ] 8人・20件で100ms、30人・150件で1秒以内
  - [ ] 案B：`annealCost` ≤ 案A、`unplaced` ⊆ 案A の `unplaced`（訪問ID の集合。seed の14日×全スタッフの終日、重み0と既定）、`settleAnneal` の3つの場合、重み5は0より変わる訪問が少ない、`SolveResult.score` は stay の無い問題と一致（テスト）

### patterns（繰り返しの回の計算。ADR-0012・ADR-0013・ADR-0053・ADR-0062）
- 責務：繰り返し（定期パターン）の回を**見るときに計算**し、保存した訪問（単発・変えた回）と合わせてその日・期間の訪問を返す。「いつから」で分けて直す（これ以降）、終わらせる・消す。決定的。新しい配列を返し、画面が `update` で入れる
- 持つデータ（持ち主）：なし
- 提供するAPI：`occursOn`・`expandPattern`・`visitsOn`・`visitsIn`・`findVisit`・`putVisits`・`splitPattern`・`removePattern`（§5）、`nthOfMonth`（(日 − 1)÷7 の切り捨て＋1）、`timesOn`（その曜日の開始）、`patternVisitId`・`parsePatternVisitId`、`visitOf`（その日の計算した回）、`byStart`（開始の順）
- 計算：
  - その日にある＝曜日が `weekdays` にあり `from` ≤ 日 ≤ `to`（null は無限）、かつ `'weekly'` なら `from` を含む週（日曜はじまり）を1週目として (週 − 1) が `everyWeeks` で割り切れる、`'monthly'` なら `nthOfMonth` が `monthWeeks` にある（第5の無い月は作らない）
  - 利用中でない〈利用者さん〉の回は計算しない
  - 計算した回：ID `${元の日}_${パターンID}`。中身はパターンの `clientId`・`typeId`・`windowKind`・開始（その曜日の `dayTimes` 優先）・所要、`staffId`＝パターンの `usualStaffId`、`start`＝その曜日の `usualStarts`（標準の開始。無ければ null）・`pinned: false`・`cancelled: false`・`note: ''`、`pattern: { id, date, edited: false }`
  - `visitsOn`：その日の保存した訪問と、同じ ID の保存した回が無い計算した回。開始（組んだ開始、無ければ開始（早））・ID の順。取り消し・休みの訪問も含む
  - `putVisits(visits, put)`：同じ ID は置き換え、無ければ足す（計算した回を書くと保存した回になる）
- `splitPattern`：`since` ≤ `from` なら同じ ID・元の `from` で置き換え。後なら元の `to` を min(元の `to`, `since` の前日) にし、新しい ID で `from`＝`since` を足す。max(`since`, 今日) 以降の元のパターンの保存した回のうち、この回だけ変えていない（取り消してもいない）回は消し（新しいパターンで計算し直す）、変えた回は新しいパターンの回として ID を付け直す
- `removePattern`：開始が今日より前なら昨日で終わらせて残す（今日より前の回はそのまま）。今日以降の保存した回のうち変えていない回は消し、変えた回は単発にする（`pattern` を null）。開始が今日以降ならパターンごと消す
- 画面側：`edited` は訪問の欄で日付・時間の決め方・開始・所要・種類・メモ・取り消しを変えたとき（担当・組んだ開始・ピンだけの違いは edited にしない）。日付を変えても担当は残す
- 依存するもの：contracts、domain（`addDays`・`weekday`）
- 配置：`src/patterns/`
- 完了の条件：
  - [ ] 毎週・隔週・4週ごと・第N（第5）・`from`/`to` の端・複数の曜日・曜日ごとの時刻・利用中でない人で、回が正しい（テスト）
  - [ ] 保存した回があれば計算した回を出さない、同じ入力で同じ訪問（順も）（テスト）
  - [ ] `splitPattern`・`removePattern` が上のとおり（テスト）。seed の20人・1か月の計算が1秒以内

### transit（公共交通の所要の表。ADR-0115・ADR-0116）
- 責務：GTFS-JP の zip から、地点×地点の公共交通の所要（停留所までの徒歩・待ち・乗車・乗換の徒歩を含む）と「公共交通で行けない」組を計算する。通信しない純粋な計算（取るのは `lib/transitTable`）
- 持つデータ（持ち主）：なし
- 結果の置き場所：画面が store の `update` で `DemoData.transit` に書く
- 中身：`zip`（標準の `DecompressionStream('deflate-raw')` で開く）→ `csv`・`gtfs`（stops・trips・stop_times・calendar・calendar_dates・feed_info。乗り降りできるのは pickup_type・drop_off_type が 0・空の停車だけ）→ `calendar`（代表日：作った日から4週の平日で走る便のあるフィードが多い日）→ `network`（地点→停留所の徒歩 1000m・乗換の徒歩 300m まで）→ `profile`（Connection Scan の profile 版。目的地ごとに1回）→ `table`（`buildTransitTable`。09:00〜17:00 に10分おきに出たときの所要の平均。直接歩くほうが早ければ歩き。経路が無く歩いて20分を超える出発は「行けない」、半分を超えて行けない組は `unreachable`）・`marks`（公共交通で行けない組の bit 列の base64）・`grid`（地点の格子索引）
- 提供するAPI：`buildTransitTable`・`feedNearPoints`・`pairSeconds`・`transitSeconds`・`nearestTransit`（`transit/index.ts`）
- 時間帯ごとの所要（ADR-0132）：`buildTransitTable` に `bands`（既定 `TRANSIT_BANDS_DEFAULT`＝朝 07:00〜10:00・日中 10:00〜16:00・夕 16:00〜19:00）を渡すと `TransitTable.bands` も作る（行き先は本体の `near` と共通）。移動の診断（`lib/transitBands`）で見るだけで、移動の行列は本体の平均のまま
- 実際の便の表（ADR-0133。PRD D503）：`scripts/build-seed-rides.ts`（`scripts/lib/rideTable.ts` の `buildRideTable`。期限から逆にたどる Connection Scan）で `seed/ridesKyoto.json` を作り、画面は `transit/rides` の `decodeRides`・`lib/rides` で引く。担当表の計算には使わない
- 移動の行列への反映（`matching/transit` の `transitModelOf`、`matching/travel`）：公共交通の人の区間は、表に組があればその所要、`unreachable` ならその人の `transitFallback`（自転車＝直線距離の見積もり・車＝車の区間・なし＝つながない `TravelMatrix.blocked`）、表に無い遠い組は直線距離の見積もりと表の一番遠い組の大きいほう。距離（交通費）は直線距離の見積もりのまま
- 依存するもの：contracts（`TransitTable`・`TRANSIT_WALK_MAX_MIN` ほか）だけ。React・store・画面を import しない（`code-rules.json`）
- 配置：`src/transit/`。デモの初期データには京都市営バス・地下鉄の表（`seed/transitKyoto.json`。ODPT の GTFS から `scripts/build-seed-transit.ts` で作る。取り寄せ先 odpt）を入れる。京都市オープンデータの地下鉄の時刻表（`scripts/lib/kyotoSubway.ts`。取り寄せ先 kyotoCity。ADR-0134）と1つの網で計算する。前の豊岡市の表は地点が合わないので外した
- 完了の条件：
  - [ ] zip・GTFS の読み取り、所要の平均・歩きとの比較・行けない組の判定が上のとおり（テスト `transit/*.test.ts`）
  - [ ] 同じ zip・地点・代表日から同じ表（`Date.now`・乱数を使わない）
  - [ ] 送るのは都道府県の番号とフィードの ID だけ（`lib/transitTable` の1か所）

### vacancy（空き状況・問い合わせの試算。ADR-0012・ADR-0013）
- 責務：先の数週（既定4週）の各日の**元の案**（`lib/absences` の `baseOf`＝その日の訪問の担当の並び）に、仮の訪問を他の人を変えずに入れられるかを曜日×開始時刻ごとに数える。空き状況の表（目安）・問い合わせの試算（移動込み）・日の混み具合（`dayLoad`）・案内文（`vacancyNotice`）。決定的。データは読むだけ
- 持つデータ（持ち主）：なし
- 提供するAPI：`vacancyOf`・`verdictOf`・`inquirySummary`・`dayLoad`・`vacancyNotice`（§5）
- 数え方：
  - 対象の日は `from` から `weeks`×7日。訪問があって案の無い日は `noPlanDates`、訪問の無い日は空の案
  - 開始時刻は `dayStart`〜`dayEnd` を `stepMinutes` 刻み（終わりが `dayEnd` を超える時刻は出さない）
  - 数える人：稼働時間帯がある（欠勤を除く）、種類の必要条件と `requirements` をその日に満たす（重み・必須によらず `matches`。開始年の年数は日ごと）、件数の上限内
  - 正確（`place` に緯度・経度がある。住所だけなら目安）：仮の〈利用者さん〉・訪問（幅 `dayStart`〜`dayEnd`）を足して日ごとに1回 compile し、開始時刻ごとに earliest・latest をその時刻にして `fitsOf` の人を数える
  - 目安：元の案を lenient で時刻にし、[開始 − `marginMinutes`, 終了＋`marginMinutes`) が稼働時間帯に収まり訪問と重ならない人
  - `verdictOf`：`weeksTotal` 0 は `unknown`、全日1人以上は `ok`（○）、一部は `partial`（△）、ほかは `ng`（×）
- `inquirySummary`：希望の曜日（無ければ全部。月曜はじめで月〜日。表・答えのカードと同じ並び）・時間帯の ○ の開始を曜日ごとに連続した範囲にまとめ、○ の曜日が週の回数以上なら「火・木の 10:00〜11:30 なら、〈開始日〉から週2回で対応できます」、足りなければ ○ と △（入らない日付）の曜日、どちらも無ければ「ご希望の曜日・時間帯では、いまは空きがありません」
- `dayLoad`：0:00〜24:00 の30分ごとに `working`（稼働時間帯が重なる人）と `free`（そのうち訪問の [開始 − 来る移動, 終了) に少しも重ならない人）。`typeId` の必要条件を満たす人だけ。訪問があって案が無い日は null
- `vacancyNotice`：`'dates'` は日ごとに1人以上が受けられる開始の範囲（「・10/20（火） 14:00〜15:00、16:30」。`notBefore` より前は載せない）、`'weekly'` は月〜日の ○ の範囲（「・火 14:00〜15:00」。案のある週が足りなければ「（4週中2週の予定で確認）」）。1行目「〈事業所名〉です。」、最後に目安である旨。空なら「いまはご案内できる空きがありません」
- 依存するもの：contracts、matching、reassign（`fitsOf`）、domain、lib/absences（`baseOf`）
- 配置：`src/vacancy/`
- 完了の条件：
  - [ ] ○・×・△ と入らない日付、案の無い日、条件・欠勤・休みの扱いが上のとおり（テスト）
  - [ ] 正確で入る人に `placeVisit` で入れても他の人が変わらず strict（性質テスト）
  - [ ] 要約・案内文の文（テスト）。同じ入力で同じ結果、データを書き換えない
  - [ ] 8人・約17件/日・4週・07〜20時で、正確が2秒、目安が500ms以内

### excel（Excel との変換。ADR-0006・ADR-0020・ADR-0068）
- 責務：`DemoData` ⇔ Excel のブック（§5「Excel のブックの形」）と、〈利用者さん〉・〈スタッフ〉の名簿（Excel・CSV）・予約と予定の CSV の変換。書き出しは見出し・列幅・プルダウン付き。読み込みは名前を ID に直し、シート・行・列付きの日本語のエラーを返す。データは書き換えない
- 持つデータ（持ち主）：なし
- 提供するAPI（`exportRosterCsv`・`importBookings`・`exportVisitsCsv`・`visitCsvTemplate` は同期、ほかは非同期）：
  - `exportWorkbook(data)`・`importWorkbook(buf, base)`：`base` からは版・基準日・機能の入り切り・伝えた内容（`snapshots`）・振り直しの情報（`reassigns`）など Excel に無いものだけ。最後に `migrate`。画面が件数を見せて `replace`
  - `exportRosterWorkbook(data, kind)`：人のシート1枚（`personSheetNames`）と、読み込まない「書き方」（列ごとの説明・例・空のとき。新しい人で既定値が入る列は「新しい人で空なら …」）「記入例」（架空の2〜3行）。人がいても付く（`excel/exportRosterGuide`）。`exportRosterCsv(data, kind)` は同じ列の CSV（BOM 付きの UTF-8）
  - `importRoster(buf, base, kind, mode, today)`：.xlsx か CSV を中身で見分け、CSV は文字コードを見分けて1枚のブックに写してから同じ読み方。結果の `source` に形と文字コード。列名がほかのソフトの形（`excel/rosterForms` の `ROSTER_FORMS`：顧客台帳・予約システムのスタッフ・顧客・職員台帳。PRD D386・D387・D396・D397・D421）なら形の `toRoster` で名簿の列に写す（形には今日と今の項目 `RosterFormEnv` を渡す。職員台帳の資格は項目「資格」へ）。形で空なら今の値を残す列は `keepBlank`（`rosterRows` の `pick`）、誤りの文は形の `errorMessage` でその形の列名に直す。結果の `otherForm`（形の名前 `label`・読まなかった列 `skippedColumns`。名簿の形・.xlsx は null）。今日は退職日で休止を決めるため
  - `importBookings(buf, base)`（PRD D408）：予約の CSV → 単発の訪問。`bookingForms` の `BOOKING_FORMS` で形を見分けて `Booking` に写し、〈利用者さん〉と名前で突き合わせ、ID `bk-〈形のID〉-〈予約番号〉` の訪問を足す・直す（形が `Booking.visitId` を持てばその ID。このアプリの形 `visitCsv` は訪問ID の列。繰り返しの回は直さない）
  - `exportVisitsCsv(data, from, to)`・`visitCsvTemplate(today)`（PRD D423・D498）：予定の CSV（単発の訪問。テンプレートは列名の行と記入例の3行。BOM 付きの UTF-8）
  - `rosterSummary`・`rosterWarning`（総入れ替えで今の人の半分を超えて外すときの注意。無ければ null）
- 名簿の読み込み：
  - 全体のブックもそのシートだけ読む。必須の列は名前（表示名）だけ。無い列は今の値（新しい人は既定値）
  - 同じ人は ID（今に無ければその ID で足す。使えない・ブック内で重なる・ほかの ID は止める）、空なら名前（`nameKey`。全角半角・空白を同一視）。2行が同じ人・当てたあとの名前の重なりは止める
  - 特性・条件は列のある項目だけ（並びだけ違う条件は同じ）。知らない項目の列は止める。いつもの担当・担当できる人は今の〈スタッフ〉の名前
  - 段階は「段階」の列が正、空なら利用中・仮押さえ、それも無ければ今の段階。新しい人で全部空なら利用中
  - 総入れ替え：ブックに無い〈利用者さん〉は `withStage(c, 'ended')`、〈スタッフ〉は休止。既に終了・休止の人は数えない。人の行が無いブックは止める
  - 件数は repair 後の人を今の人と比べる。訪問・伝えた内容・繰り返し・相性・稼働時間・欠勤・休みはそのまま。画面は確認中にデータが変われば入れず、`lastDaySet` があれば振り直しを促す
- 依存するもの：ExcelJS（動的 import）、contracts、store（`migrate`）、matching、lib/clientStage・lib/csv（文字コードの見分け・CSV の読み書き）
- 配置：`src/excel/`
  - 名簿：`importRoster.ts`・`rosterCsv.ts`・形の一覧 `rosterForms.ts`（顧客台帳 `ledgerCsv.ts`・予約システム `reserveCsv.ts`・職員台帳 `staffLedgerCsv.ts`・列名から読む `genericCsv.ts`）
  - `genericCsv.ts`：〈利用者さん〉は読まない列を「列名：値」でメモに残し、居宅介護支援事業所・担当ケアマネ・居宅電話番号を紹介元に写す（ADR-0129）。名前が空の行は飛ばし、読まなかった列に「〈名前の列〉（空の行 N件）」。住所の先頭の郵便番号は外す。〈スタッフ〉は名簿にしか無い列（移動手段・勤務する曜日・勤務開始・勤務終了・利用中・アイコン・特性）が1つも無ければこの形
  - 予約・予定の CSV：`importBookings.ts`（形の一覧 `bookingForms.ts`・予約システム `reserveBookings.ts`・このアプリの予定 `visitCsv.ts`）。形の共通の部品は `csvColumns.ts`、読み取りの部品は `importBook.ts`
- 完了の条件：
  - [ ] 書き出し → 読み込みで同じ（ID・並びも。テスト）。ID の空の行は追加、消した行は消える
  - [ ] §5「止めるもの」はシート名・行番号付きで止め、データはそのまま。古いブックは既定で読める（テスト）
  - [ ] 名簿：往復で変更なし、追加・更新・総入れ替え・止める場合が上のとおり、ほかのデータが残る（テスト）
  - [ ] 名簿の CSV：往復で変更なし、UTF-8（BOM の有無）・UTF-16・Shift_JIS・EUC-JP・タブ区切りを読む（テスト）
  - [ ] 外部への送信はしない

### features（機能の入り切り。ADR-0028）
- 責務：機能の表（ID・名前・説明・グループ・依存・URL（ルート・`?do=`）・隠れるもの・ひな形）と、入り切りの判定・ひな形・切るときの影響の数え方。純粋関数
- 持つデータ（持ち主）：なし（入り切りは store の `org.features`）
- 提供するAPI：`lib/features.ts` の `FEATURES`・`FEATURE_GROUPS`・`isOn`（依存先が切なら切）・`isSwitchOn`・`featureOfLocation(pathname, search)`・`featureOfHref`・`isHrefOn`（土台は null。パスは小文字・末尾の `/` を落とす）・`TEMPLATES`（`oneOff` 単発の予約／`basic` 定期の訪問（基本）／`laborContract` 定期＋勤務・契約／`monthlyField` 定期＋月の予定・現場共有／`all` すべての機能。名前・例・説明・入れる機能。ADR-0092）・`applyTemplate`・`matchTemplate`（違えば `custom`）・`templateDiff`・`templateBasicDelta`（基本との差）・`turnOffImpact(data, id, today)`・`withFeature`。画面から読むのは `components/useFeature.ts` の `useFeatures()`・`useFeature(id)`（`isOn` で依存も見る。欄・ボタンを出すかを部品の中で決める）
- 表の `doParams`：`sudden` は `/plan?do=absence`
- `turnOffImpact`（PRD D215）は計算に効くものだけ：相性は利用中の〈利用者さん〉×休止でない〈スタッフ〉、担当を限るは限った人に休止でない人がいる利用中の〈利用者さん〉、休み・希望休・欠勤は今日以降、空き状況は仮押さえの〈利用者さん〉
- 出し分け：`menuSections(terms, today, features)`、`app/App.tsx` のルート（切った URL は日の予定（`SCHEDULE_DEFAULT`）へ移し、知らせと `#/settings` へのリンク）、`lib/commandPalette`・`lib/attentionBand`・`lib/links`（切なら null）、画面の欄・ボタン（`useFeature`）。`rules` を切っても AI で組むのは点数の基準のプリセットの重み（`data.rules` はいつも基準にそろっている）。事実の表示（休みの人に N・振り直しの差・連絡の一覧）は残し、入力・操作の入口だけ隠す
- 管理者設定 `pages/SettingsPage.tsx`（`#/settings`。だれでも開ける。入切とも同じ見せ方）：ひな形（`TemplatesCard`。適用は `templateDiff` の確認）・グループごとのスイッチ（`featureRows`。データがあれば切る前に `turnOffImpact` の確認）・メールの予約送信。文は `lib/settingsView`（`featureRowText`・`currentTemplateName`）。画面の細部は [design/pages-data.md](design/pages-data.md)「管理者設定」
- 依存するもの：contracts、store（読むだけ）
- 配置：`src/lib/features.ts`・`src/components/useFeature.ts`・`src/components/FeatureOffNotice.tsx`（切った URL を開いたときの知らせ）・`src/pages/SettingsPage.tsx`
- 完了の条件：
  - [ ] `org.features` の無いデータで画面・計算が変わらない（テスト）
  - [ ] メニュー・パレット・要対応の帯・links の行き先が土台か表の機能に属する。依存（`vacancy`→`vacancyNotice`、`workload`→`fare`）、ひな形と `matchTemplate`（テスト）
  - [ ] 切った URL は日の予定（`SCHEDULE_DEFAULT`）へ移り知らせ。設定と土台は切れない（e2e `scripts/e2e-features.cjs`：ひな形5通り・390px・印刷）

### pages（画面）
関連 ADR：0039・0042・0051・0054〜0057・0063・0072〜0074・0077・0078・0100。関連 PRD：D248・D249・D258・D301〜D305・D327〜D343・D355・D356・D372〜D404・D435。

- 責務：管理者の画面（日・月・週の予定・担当を組む・提案を比べる・空き状況・〈利用者さん〉・〈スタッフ〉・相性・勤務時間（シフト）・勤務の見込み・訪問の種類・特性の項目・条件の重み・管理者設定・データ）。データの書き換えは store の `update(fn)` を通す
- 持つデータ（持ち主）：画面の一時状態のみ（空き状況の入力はタブの間だけ sessionStorage の `vrdemo:vacancy:input`）。範囲（日・週・月）の AI で組むの進み具合と提案は画面の外の入れ物 `lib/monthBatch`（ページを開いている間だけ。訪問には書かず、提案の帯の「反映する」で1回の update）。全体の元に戻すの履歴は `lib/history` の `appHistory`（store が積む）
- 提供するAPI：なし（ルートは [design/pages.md](design/pages.md) の表）
- 依存するもの：store・matching・solver（Worker）・evaluate・reassign・patterns・vacancy・features
- 配置：`src/pages/`・`src/components/`（部品と React のフック `use*`）・画面用の純粋関数は `src/lib/`（React・store を import しない）。殻は `src/app/`
- 実装の決まり（予定の共通の部品・自動の組み・例外だけ見せる・「詳しく ▾」・操作の行・来月の確認・「定期の予定を追加」（`AddPlanPanel`・`PlanCsvSection`）・人の画面・予定を組む・最初の2問・スマホ・キーボード・訪問の札と詳細の欄・読み込みの分け方・よく変わる値）：[design/pages.md](design/pages.md) の「pages の実装の決まり」
- 詳細（必要な画面のファイルだけ読む）：
  - 共通事項・ルート一覧・確認ダイアログ・機能の入り切り（画面側）：[design/pages.md](design/pages.md)。メニュー・コマンドパレット：[design/pages-nav.md](design/pages-nav.md)
  - 画面共通の部品（右の欄・訪問の詳細の欄・名前の詳細・用語・リンク・メール・道順）：[design/pages-common.md](design/pages-common.md)
  - 3段の時間帯のバー・ひと目で分かる表示：[design/pages-bars.md](design/pages-bars.md)
  - 進み具合の帯・日の状態：[design/pages-progress.md](design/pages-progress.md)
  - 日の予定：[design/pages-plan.md](design/pages-plan.md)／欠勤・キャンセル・振り直し・連絡：[design/pages-plan-absence.md](design/pages-plan-absence.md)
  - 月（希望休・まとめて確定・印刷）：[design/pages-month.md](design/pages-month.md)
  - 週：[design/pages-week.md](design/pages-week.md)
  - 空き状況：[design/pages-vacancy.md](design/pages-vacancy.md)
  - 移動の診断：[design/pages-transit.md](design/pages-transit.md)
  - 予定と相性の表：[design/pages-basics.md](design/pages-basics.md)
  - 〈利用者さん〉の一覧と、〈利用者さん〉・〈スタッフ〉の画面・住所・絞り込み：[design/pages-clients.md](design/pages-clients.md)
  - 相性：[design/pages-compat.md](design/pages-compat.md)
  - 〈スタッフ〉の一覧と画面・勤務時間（シフト）・勤務の見込み・スマホ画面：[design/pages-staff.md](design/pages-staff.md)
  - 条件・プリセット・種類・項目・比較：[design/pages-rules.md](design/pages-rules.md)
  - 担当を組む：[design/pages-arrange.md](design/pages-arrange.md)
  - データ・管理者設定：[design/pages-data.md](design/pages-data.md)
  - メールの予約送信：[design/mail-schedule.md](design/mail-schedule.md)
- 完了の条件：
  - [ ] 各画面ファイルの「完了の条件」を満たす
  - [ ] `npm test`・`npm run typecheck`・`npm run lint`・`npm run e2e`・`npm run e2e:perf` が通る

### deploy（公開）
- 責務：main への push で `npm ci → npm run lint（biome・競合の印）→ npm test → npm run build → Cloudflare Workers へ公開（`wrangler deploy`）`。確認用 URL：PR に「preview」のラベル（付いた PR への push も）か手動で、同じ検査とビルドのあと `wrangler versions upload --preview-alias` で本番を変えずに workers.dev のプレビュー URL に出し、PR のコメントに URL を書く。戻す：手動で `wrangler rollback`（版の ID を空にすると直前の版）。本番を変える公開と戻すは1つずつ（ADR-0120）。e2e は別のワークフローで、速い検査は PR の push ごと、`npm run e2e` は PR に「e2e」のラベルを付けたとき（付いた PR への push も）・手動・週1回の夜間、`npm run e2e:perf` は手動・夜間だけ（夜間は `FAKE_NOW` を月末の日にも替えて3通り。ADR-0104）。失敗したときだけ報告と記録を3日残す。公開は e2e を待たない
- 持つデータ（持ち主）：なし
- 提供するAPI：なし
- 依存するもの：GitHub Actions（`cloudflare/wrangler-action`。Secrets：`CLOUDFLARE_API_TOKEN`・`CLOUDFLARE_ACCOUNT_ID`）、e2e は `@playwright/test`（devDependency）と Chromium
- 配置：`.github/workflows/deploy.yml`、`wrangler.jsonc`、`.github/workflows/e2e.yml`、`vite.config.ts`（`base: './'`・vitest の設定）、`playwright.config.ts`・`e2e/`、`scripts/lib/`（e2e の共通の部品・段の型）、`scripts/check-conflict-markers.cjs`
- 完了の条件：
  - [ ] push から5分以内に Cloudflare Workers の公開URL に反映される
  - [ ] 「preview」のラベルを付けた PR に確認用 URL のコメントが付き、本番の URL は変わらない
  - [ ] 手動の rollback で本番が前の版に戻る
  - [ ] サブパスで再読込しても 404 にならない（HashRouter）。分けたチャンクもサブパスから読める（`base: './'`）
  - [ ] PR・夜間に e2e のワークフローが走り、報告（HTML）が残る。落ちたら test-results（trace・動画・スクリーンショット・記録）も残る
  - [ ] e2e の報告で段（test.step）ごと・確かめ（expect.soft）ごとに合否が見える。押したあとの待ちは画面の状態で待つ（`settle`。固定の待ちは速さの計測・外の遅れ・時間そのものを見る所だけ）
  - [ ] `npm test` は負荷のあるときも終了コード0（PRD D254）。競合の印がコミットされたら lint と PR の CI で落ちる（PRD D253）

## 5. API契約

サーバーの API はない。境界の契約は **TypeScript の型（`src/contracts/`）と Worker のメッセージ**。ここには一覧と意味を書く（関連する PRD の D番号・ADR番号は各節の見出しに）。

| コンポーネント | メソッド | エンドポイント | 概要 |
|---|---|---|---|
| store | 関数 | `load / save / reset / startWithAnswer / exportJson / importJson / migrate / isOutdated / repair / backup / rememberCurrent / keepPrevious / canKeepPrevious / swapPrevious / keepBeforeRelease / restoreReleasePrevious` | 保存・入出力・版の確かめ・例外の画面の控え |
| domain | 関数 | `withoutAbsences / afterLastDay / leaveOn / isOnLeave` | 欠勤・最終勤務日・休み（デモ独自） |
| matching | 関数 | `compile(data, date, pins?) → Problem` | 項目・条件 → 可否・費用表 |
| solver | Worker | `solve` → `progress`…`done`／`error`、`stop` | AI で割当と順番を解く。stop で最良案を返す |
| evaluate | 関数 | `score / explain / diff / normalize / toHundred / hundredBreakdown / naivePlan / achievements` | 採点・理由・差・点数・達成 |
| reassign | 関数 | `targetsOf / reassign / candidatesFor / placeVisit / reassignDiff / leftOf / fitsOf` | 欠勤の振り直し（案A）・候補・差 |
| reassign | 関数 | `prepareAnneal / finishAnneal / settleAnneal / annealCost / stayPointsOf / contactsOf` | 案B・連絡の一覧 |
| patterns | 関数 | `occursOn / expandPattern / visitsOn / visitsIn / findVisit / putVisits / splitPattern / removePattern` | 繰り返しの回の計算 |
| lib/dayPlan | 関数 | `dayProblemOf / routesOf / dayRoutes / pinsOf / standardPinsOf / aiPinsOf / unassignedOf / writeRoutes / settleDay / visitIssues / tellDay / toldChanges / toldStateOf / contactsBetween` | 日の割当（訪問の担当）・訪問ごとの検査・確定（伝えた内容） |
| lib/settled | 関数 | `autoTell / settleDates / settleUpdate / settledUntil` | 決まった予定（expert 切：保存した訪問が変わった日・訪問を変えない直しで帯の種類が無くなった日に自動で伝えた記録。帯の種類の訪問が残る日は付けない。store の `update` が呼ぶ） |
| lib/bandIssues | 関数 | `VisitBandKind / isBandIssue / visitBandKind / dayBandIssues` | 帯の種類（担当なし・間に合わない・重なり・休みの人）の分け方。帯・来月の確認・札・自動の組み・伝えた記録で共通（ADR-0089） |
| lib/settledView | 関数 | `showConfirmStep / shownDayState / dayStateText / headerToldChip / showContactedButton / changesText` | 確定の段階を出すかと「変更あり」の見せ方（expert 入切。画面はここを読む） |
| lib/firstRun・lib/startGuide | 関数 | `firstRunSetup / createFirstRunData / firstRunLanding / restartConfirmBody`・`startGuideSteps / startGuideIndex / startGuideHref / startGuidePlanPath` | 最初の2問の答え → 呼び名・ひな形・最初の画面・データ、登録の案内の3段 |
| lib/autoArrange | 関数 | `autoRange / rangeDays / changedDays / autoTargets / bandTargets / issueTargets / mergeTargets / isMovable / rearrangesIssues / targetCount / autoDayPlan / autoSolveOptions / applyAutoArrange` | 自動の組み（入れた分と、切なら要対応の訪問）。解く入れ物は `lib/autoArrangeBatch` の `autoArrange`・`requestAutoArrange`・`requestBandArrange` |
| vacancy | 関数 | `vacancyOf / verdictOf / inquirySummary / dayLoad / vacancyNotice` | 空き状況・試算・混み具合・案内文 |
| excel | 関数 | `exportWorkbook / importWorkbook / exportRosterWorkbook / exportRosterCsv / importRoster / rosterSummary / rosterWarning` | ブック・名簿（Excel・CSV） |
| features | 関数 | `isOn / featureOfLocation / featureOfHref / isHrefOn / applyTemplate / matchTemplate / templateDiff / turnOffImpact`、フック `useFeature` | 機能の入り切り |

### 型・データ・ブックの詳細

次の節は [design/contracts.md](design/contracts.md) に分けてある（見出しは同じ。「design.md §5「〈節の名前〉」」はそこを指す）：「データの1件ずつ」・「データ一式・伝えた内容・振り直し」・「項目・条件・プリセット」・「問題・結果・Worker」・「欠勤の振り直し」・「繰り返し」・「空き状況・試算・案内文」・「機能の入り切り」・「担当を限る・希望休・印刷・最終勤務日・勤務の見込み」・「郵便番号と住所の検索」・「メール」・「メールの予約送信」・「道順のリンク」・「Excel のブックの形」

### 費用の物差し（分換算）

| 条件 | 既定 | 費用 |
|---|---|---|
| 移動時間 | 常に有効 | 1分＝1点 |
| 必要条件（`clientRequirement`・`staffRequirement`） | 必須 | 必須なら外す。重みなら満たさない1つ＝重み×10 |
| 希望（`clientPreference`・`staffPreference`） | 3・2 | 満たさない1つ＝重み×10（必須も可） |
| 相性 | 3 | ◎＝−重み×10、○＝−重み×5、△＝＋重み×10、×＝外す（必須なら △ も外す） |
| いつもの担当 | 2 | 違う人＝重み×10（必須なら外す） |
| 負担の均等 | 3 | 稼働時間に比例した目安の帯 [floor, ceil] から外れた件数 e で 重み×10×e²（必須なら件数 ≤ ceil＋1） |
| 待ち | 3 | 1分＝重み×0.1（PoC本体の waitSeconds 0.3 と同じ） |
| 時間の約束・稼働時間帯・固定・種類・担当を限る | 必須（固定） | 破らない／外す |
| 落とした訪問 | 固定 | 1件 10000（案B の keep は 100000） |
| 変更の減点（案B） | 3（0〜5） | 担当が違う1件＝重み×10、ずれ1分＝重み×0.2。solver の費用だけ |

（重み1＝移動10分ぶん）

#### 点数（表示だけ。ADR-0007・ADR-0010）
費用はそのまま。画面の合計点だけを費用の単調な変換で100点満点にする。物差しは条件に点数の基準のプリセットを当てた `Problem`（`scoreRulesOf`）から決まり、カード・重みの欄で条件を変えても変わらない。

- `useDayModel` の `scoreProblem`・`scoreScale`・`scoreRulerName`（無ければ「いまの条件」）。同じ重み・必須なら `problem` を使い回し、compile は compile が読むフィールドだけに依存する。点数・内訳・必須の違反・達成・偏りは物差しで、理由・入らなかった理由・ドラッグの予告はいまの条件で出す
- 点数＝round(100 −（費用 − LB）÷ 訪問の件数)、0〜100（0件は100）。LB＝割当の下限（各訪問の可な担当の最小の割当費用。候補なしは落とした点）＋移動の下限（max(Σ 来る移動の最小, Σ 出る移動の最小)。来る元＝担当できる人の自宅か前に置けうる訪問（u の earliest＋作業＋移動 ≤ v の latest で両方を担当できる人がいる）。出る先も同様）。1件ごとの下限は10000まで
- 内訳：成分ごとの超過（移動・待ち×係数・割当−下限・均等・(入らない−候補なし)×10000）÷ 件数 を「−x点」（0未満は出さない）
- 素朴な案（`naiveSeqs`・`naivePlan`）：担当できる人の少ない順・開始の早い順に、可・上限内で strict に入る位置のうち増える移動が最も少ない所へ挟む（同じなら staff の順・前）。条件の点は見ない。点数の基準には使わない
- 必須の違反がある案の点は「参考」（「必須を守っていない案の点は比べられません」）。内部の費用は「費用 543（内部の値）」と残す

### エラー方針
| コード | HTTP | 意味 | 呼び出し側の対応 |
|---|---|---|---|
| INVALID_ARGUMENT | — | 読み込んだ JSON・Excel が契約に合わない | 原因（シート・行・列、項目名）を出し、元のデータを残す |
| INVALID_ARGUMENT | — | 欠勤の時間帯・パターンの期間と時刻・曜日0個が正しくない | 欄に理由を出して保存しない |
| FAILED_PRECONDITION | — | 訪問・稼働中のスタッフがいない、担当の候補がいない訪問がある | 原因を出し、解ける訪問だけで解く |
| FAILED_PRECONDITION | — | 振り直しの元の担当の並びを作れない（計算中・問題を作れない） | 振り直しのボタンを出さず「欠勤だけ登録」を主ボタンにする。欠勤だけは登録できる |
| FAILED_PRECONDITION | — | 担当を組むの組む日が無い | 「組む日がありません（今日より前の日・確定した日は組みません）」 |
| RESOURCE_EXHAUSTED | — | localStorage の容量超過 | 書き出しと、データの画面の「古い訪問を片づける」を促す（`QUOTA_MESSAGE`）。1世代の控えがあれば先に捨てて書き直し、捨てたことを知らせる。控えが残せない見込みなら確認の本文に出し、置き換えは止めない。いまのデータを控えに残せなければ「直前の状態に戻す」はしない |
| INVALID_ARGUMENT | — | 起動したとき、保存していたデータが読めない（壊れた JSON・契約に合わない） | 元の文字を `vrdemo:data:broken` に退避して初期データで開き、閉じられる知らせと「読めなかったデータを書き出す」 |
| ABORTED | — | 計算・範囲の AI で組むを止めた・画面を離れた（範囲の AI で組むはページを閉じた・読み直した） | 最良案を出す。範囲は組めた日を提案にし「〈名前〉の担当をN日分組んだところで止めました」。ページを閉じた・読み直したときは提案も消える |
| NOT_FOUND | — | 郵便番号・住所の候補が無い | 「見つかりませんでした」。地図のクリックで置ける |
| DEADLINE_EXCEEDED | — | 検索が8秒で返らない | 「時間内に応答がありませんでした」。もう一度押せる |
| UNAVAILABLE | — | 検索につながらない・応答の形が違う | 理由を出し、地図のクリックを促す |

Worker 内の例外は `error` で返し、内部の文言は出さない（「AI の計算中に問題が起きました」）。

### 冪等性・タイムアウト
- 同じ `Problem`・`seed`・`iterations` から同じ結果（時刻・`Math.random` を使わない）。案B も同じ入力・重み・種から同じ
- 反復回数の既定は問題の大きさから（目安3秒）。上限30秒で `stop` を送り最良案を採る
- 保存は上書きのみ（1キー）。読み込み・初期状態に戻すは置き換える前に確認し、確認で OK になってから1世代の控えを残す（次に置き換えると上書き）
- 検索は押すごとに8秒で打ち切り、再試行は利用者が押す。まとめて入れる（住所から緯度・経度）の再実行はまだ位置の無い人だけ
- 繰り返しの回の ID は決定的（`${元の日}_${繰り返しID}`）。同じ ID の保存した回があれば計算した回は出さない
- 範囲の AI で組む（担当を組む）は1日ずつ組んで提案にする（訪問には書かない。ほかの画面へ移っても続く。ページを閉じる・読み直すと止まり提案は消える）。確定した日・今日より前は組まない。「反映する」は組み始めたときのままの日だけを1回の update で書き（全体の元に戻すで1手戻る）、変わった日は反映しない
- 振り直しは同じ入力で同じ結果。2回押すと2回目は1回目の結果から振り直す

## 6. デプロイ構成
| コンテナ | 実行環境 | 台数・複製 | 理由 |
|---|---|---|---|
| 画面・最適化ワーカー | Cloudflare Workers（静的アセット配信） | 1 | 無料・push で即公開・サーバーなし |
| ビルド | GitHub Actions（ubuntu-latest, Node 22） | push ごと | テストを通ったものだけ公開 |

- 秘密情報の置き場所：なし（キー不要の地理院タイル・郵便番号検索・国土地理院の住所検索・OSRM の公開サーバー・GTFSデータリポジトリのみ。ビルド時の環境変数も使わない）
- Content-Security-Policy は置いていない（置くときは `connect-src` に `https://zipcloud.ibsnet.co.jp https://msearch.gsi.go.jp https://router.project-osrm.org https://api.gtfs-data.jp https://*.s3.amazonaws.com`、`script-src` に `https://zipcloud.ibsnet.co.jp`（JSONP）を足す）
- バックアップ・停止の許容：データは利用者のブラウザだけ。消えても「初期状態に戻す」で再開できる。大事な設定は JSON に書き出す
- 費用の目安：0円

## 7. 代替案とトレードオフ
選んだ案の一覧。不採用の案・理由・受け入れたことは各 ADR（一覧は [README.md](README.md)）。今の作りは §4 と `design/` の各節。

| 論点 | 選んだ案 | ADR |
|---|---|---|
| 置き場所 | ブラウザ完結の静的サイト・Cloudflare Workers | 0001・0071 |
| 保存 | localStorage（1キー JSON）。数百KB で足り、同期 API で単純 | — |
| データを守る | 1世代の控え・書き出した日の知らせ・古い訪問の片づけ | 0032 |
| 条件の表し方 | 項目＋条件の型＋重み0〜5＋必須 | 0002 |
| 最適化 | 焼きなまし（Web Worker） | 0003 |
| 時間の約束 | 必須のまま | — |
| 手直し・比較 | 担当は訪問に持ち、AI の提案は「反映する」で書く。手で替えた訪問はピン。比較はその場の提案どうし | 0004・0005・0053 |
| データの形（版3） | 担当・開始・ピンを訪問に、確定は `snapshots`、繰り返しの回は見るときに計算、要対応は訪問ごとの検査。前の版は移さない | 0053 |
| Excel | マスタと予定だけ・名前で参照・ExcelJS | 0006・0053 |
| 点数 | 100 −（費用 − 下限）÷ 件数、基準のプリセットで固定 | 0007・0010 |
| プリセット・条件の重み | データに持たせ、考え方として選ぶ。重みの保存は「調整した重み」1つに上書き。条件の重みは「組む」の子 | 0008・0035・0048・0100 |
| 予定と担当の手直し | 日の予定の1画面。AI で組むのは担当を組む | 0009・0063 |
| 欠勤・キャンセル | 別の記録 `absences`。案A＝空きに入れる、案B＝減点つき焼きなまし。欄は2段（選ぶ → 連絡・確定）、初めての訪問先に決まりごと | 0011・0038・0053・0082 |
| 定期の予定を追加 | 開始日と毎月の第N、文字のボタン、スマホ画面の日送り | 0083 |
| 一月分の予定 | 繰り返しの回は見るときに計算し、変えた回だけ保存。種類の条件は常に必須、AI で組むのは1日ずつ | 0012・0053 |
| 空き状況 | 元の案に他の人を変えずに仮の訪問を入れて数える。チップで聞き、答えのカード | 0012・0080 |
| 第N曜日・休み・決まりごと・案内文 | パターンに項目を足す、休みは別の記録で派生、固定の4項目、純粋関数で文 | 0013 |
| 担当を限る・希望休・印刷 | compile が可否で外す、欠勤のメモで見分ける、印刷専用の経路 | 0014 |
| 退職・拘束・段階 | 最終勤務日＋一括振り直し、上限は注意だけ、段階が正 | 0015 |
| 車の移動時間 | 押したときに OSRM の道路の所要の表を取り、地点ごとに近い50件を残す | 0101 |
| 公共交通の移動時間 | GTFS-JP を端末に取り込み、端末で乗り継ぎを探して所要の表を作る（担当表の計算は日中の平均1つ。朝・日中・夕の時間帯ごとは移動の診断で見るだけ。デモの地点は実際の便も見せる） | 0115・0132・0133・0134 |
| 公共交通で行けない組 | 表に bit 列で印し、〈スタッフ〉ごとの代わりの手段で計る。移動の行列は手段の組ごと | 0116 |
| 車が要る訪問 | 今の担当表の区間（手段は問わない）を公共交通と車（駐車込み）で比べ、◎ 差15分以内・△ 超える・× 行けない に分けて地区・訪問先ごとに数える。車は比べの基準だけで、車に替えた合計は出さない | 0131 |
| 位置の無い人・遠方 | 位置が無くても組む（移動は30分とみる）。遠方は手で決めた片道の分数 | 0093・0096 |
| 住所から位置 | 押したときだけ外部の検索。名簿の読み込みの続きで位置の無い人を自動で置く | 0016・0094 |
| 新しい〈スタッフ〉の既定の勤務 | 単発の予約なら毎日 7:00〜22:00、ほかは月〜金 9:00〜18:00（`lib/staffDefaultHours`） | 0095 |
| メール・道順 | `mailto:` と Maps URLs のリンク。日の予定は事業所の GAS で予約送信も | 0017・0018・0069 |
| メニュー・パレット | 6項目（切は「組む」を除く5つ）。ホームは無く、要対応は予定の上の帯 | 0019・0027・0034・0045・0047・0054・0063・0074・0077・0078・0100 |
| 見出し・ボタン | `PageHeader` の1つの型、塗り＝主／枠＝副／文字＝ついでの3段 | 0036 |
| 名簿 | 1シートを ID か名前で突き合わせ、総入れ替えは終了・休止。各一覧で Excel と CSV | 0020・0068 |
| 絞り込み・詳細・人の画面 | 共通の `ClientFilter`、吹き出し、人は全画面で節ごとに保存 | 0021・0022・0052 |
| スマホ・確認 | 下のタブ・要対応の帯・来月の確認の1行・`useConfirm` | 0024〜0026・0045・0073・0074・0080・0081 |
| スマホの予定・キーボード | 日ごとのリストと下から出る欄、広い画面は矢印キー | 0055 |
| 訪問の札の共通の部品 | 見た目・選ぶ・キー・落とし先を共通に。札は3段 | 0056・0057 |
| 機能の入り切り | 機能ごとに `org.features`、ひな形は一度書き込む。最初の2問の問2（業種）でひな形 | 0028・0045・0073・0086・0091・0092・0130 |
| 決まった予定（expert 切） | 確定の段階を出さず、自動で伝えた記録（§4 冒頭） | 0073・0089 |
| 初期データ・まとめて確定 | 過去の日を伝えた状態に。問題の無い日だけまとめて確定 | 0031 |
| 読み込みの分け方 | 重い画面5つと地図を `React.lazy` で分ける | 0039 |
| 週の組む・確定・要対応 | 週の主ボタンは確定。組むのは担当を組む | 0046・0053・0054 |
| 予定の日・週・月・元に戻す | 3画面で共通の部品。`update` の1回を1手として50手まで | 0054・0097 |
| 組み方の標準は置かない | 担当を組むは今の条件の重みで組み、同じ人はいつもの担当のピンで寄せる。AI で組むのは担当を組むと欠勤の振り直しだけ | 0062・0063・0100 |
| 訪問を直す欄 | 1つの欄 `VisitPanel` を殻に置き、読み書きは `lib/visitOps` 越し | 0051 |

## 8. 未決事項
| 項目 | いつ・何をもとに決めるか |
|---|---|
| 時間帯ごとの所要を担当表の計算に入れるか・最終便の判定（ADR-0115・0132） | 事業所で日中の平均では合わない組が出たら（時間帯ごとの所要は移動の診断で、デモの実際の便は日の予定で見られる。ADR-0133） |
| 幹線（全但バス・神姫バス・JR）の取り込み（ADR-0115） | GTFSデータリポジトリに幹線の GTFS が公開されたら |
| 「公共交通で行けない」の閾値（20分・出発の半分）を事業所ごとに変えるか（ADR-0116） | 事業所から求められたら |
| 時間の約束を緩める条件を足すか | 「少し遅れてもよい」訪問の話が出たら |
| 空き状況の余白（前後15分）・週の数（4週） | 空き状況の反応から |
| 連絡文のひな形・「変更を減らす」の既定（3） | 欠勤の振り直しの反応から |
| 希望休の見分け方・限った人が全員いなくなったら止めるか・印刷の1マスの件数（ADR-0014） | 訪問看護の事業所の反応から |
| 段階の名前・拘束の上限の既定（10時間）・見本の期間（28日）（ADR-0015） | 訪問介護の事業所の反応から |
| mailto の長さの目安・要点の項目・件名（ADR-0017） | 実際のメールアプリで開いた反応から |
| 道順のリンクの経由地の上限（3件）（ADR-0018） | 実機の Google マップで開いた反応から |
| ひな形の入・切と名前・機能の分け方（ADR-0028） | ほかの法人の反応から |
| 控えの世代数（1）・知らせの日数（14日）・片づけの既定（3か月前）（ADR-0032） | 一月分以上を使った容量と、戻したい場面の声から |
| 月のマスの中で訪問を直接選ぶ形（ADR-0057） | マスの中で直接選びたい声が多ければ |
