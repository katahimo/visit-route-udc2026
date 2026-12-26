# 画面：移動の診断（`#/transit`）

要件は PRD D453〜D456・D499・D500（[../prd/contact.md](../prd/contact.md)）、判断は ADR-0117〜0119・0131・0132。表の作り方は ADR-0115・0116（design.md §4「transit」）。

## 構成

- `pages/TransitPage.tsx`：画面。`useDemoData` の `data.transit` から `diagnoseTransit` を `useMemo` で計算する（保存しない）
- `pages/transitParts.tsx`：部品 `TransitTiles`（数字の札）・`TransitMap`（地図と凡例）・`BandTable`（時間帯ごとの公共交通。PRD D500）・`AreaTable`（地区ごとの表）・`PlaceTable`（地点ごとの表）・`TransitSource`（出典）
- `pages/carNeedCard.tsx`：車が要る訪問のカード `CarNeedCard`（PRD D499。ADR-0131。表が無ければ出さない）。計算は `lib/carNeed.ts`（純粋関数・テスト `carNeed.test.ts`）：`carNeedOf`・`needLevelOf`・`SLOW_GAP_MINUTES`（15）・`needTotal`・`needCar`・`needCarRate`・段の名前 `NEED_LABEL`・印 `NEED_MARK`。月は `useDay` の日の月、区間は `activeDayVisits` の開始の順、バスの所要は `matching/travel` の `busMinutes`、地区は `areaName`。段の色は `transitParts` の `REACH_COLOR`（◎=good・△=part・×=none）
- `lib/transitBands.ts`（純粋関数・テスト `transitBands.test.ts`）：`transitBands`（表の `bands` が無ければ null）・`bandLabel`・`BAND_GAP_MIN`（0.3）。組の数え方は `diagnoseTransit` と同じ（`placesOf`・`RATIO_MIN_METERS`・`medianOf` を使う）
- `pages/transit.css`
- 公共交通と車の比べの車の所要は `matching/travel` の `carMinutes`（移動の行列と同じ計り方）、バスの所要は `busMinutes`
- `lib/transitDiagnosis.ts`（純粋関数・テスト `transitDiagnosis.test.ts`）：`diagnoseTransit`・`reachLevelOf`・`areaName`・`medianOf`・`areaReachCsv`・`diagnosisSummary`・`percentText`・段の名前 `REACH_LABEL`・印 `REACH_MARK`

## 並び

1. 見出し（`PageHeader`。アイコン Bus・「移動の診断」・「バスの時刻表から、訪問先と自宅が公共交通でどれだけ行き来できるかを見ます」）
2. 数字の札4つ（`transit-tiles`）：公共交通で行き来できない組（%・N 組のうち M 組）／公共交通が車より速い組（`transit-tile-car`。%・「車は駐車・玄関まで N 分を含む」）／時刻表の所要 ÷ 直線距離の見積もり（約N倍・組の数）／公共交通ではほぼ行けない〈利用者さん〉（N / M）
3. 車が要る訪問（`car-need`）：見出し「車が要る訪問はどこか（ほかは公共交通で回れる）」・横に「〈月〉の担当表」。区間の数の文、◎△× の札（`car-need-bus`・`-slow`・`-none`。割合・区間の数）、説明（`car-need-lead`）、地区ごとの表（`car-need-areas`。地区・◎・△・×（1以上は赤の太字）・△×の割合）、△×の多い〈利用者さん〉の上位5件（`car-need-clients`。名前は人の画面へのリンク。無ければ `car-need-clients-none`）、注記（`car-need-note`）。訪問が無い月は `car-need-empty`
4. 地図（`transit-map`。`RouteMap` 高さ 360）：〈利用者さん〉は段の印（◎△×?）、〈スタッフ〉の自宅は「家」。色は段（緑 #37734f・黄 #8a5a00・赤 #b8393a・灰 #6f6058。どれも白い文字で読める濃さ）。下に凡例（`.transit-legend`。印＋文字）
5. 時間帯ごとの公共交通（`transit-bands`。表に `bands` があるときだけ）：見出しの横に「担当表の計算は平均のまま」。行（`transit-band-main` は担当表の計算、`transit-band` は時間帯）：時間帯・出発・公共交通で行き来できない組（%（N / M 組））・時刻表の所要 ÷ 直線距離の見積もり（約N倍）。下に時間帯で差の大きい地点の表（`transit-band-gaps`）か、無ければ `transit-band-gaps-none`
6. 地区ごとの表（`transit-areas`）：地区・訪問先・公共交通ではほぼ行けない（1以上は赤の太字）・公共交通で行き来できる割合・公共交通が車より速い割合。下に［要約をコピー］（主ボタン。`transit-copy`）と［CSV を書き出す］（`transit-csv`。ファイル名 `移動の診断_地区_YYYY-MM-DD.csv`、BOM 付き UTF-8）
7. 〈利用者さん〉の表（`transit-client-table`）・〈スタッフ〉の自宅の表（`transit-staff-table`。移動手段の列つき）：名前（人の画面へのリンク）・地区・公共交通での行きやすさ（印＋文字）・行き来できる地点（N / M）・近い地点への公共交通の平均（分）・公共交通が車より速い地点（N / M）。行き来できる割合の低い順
8. 出典（`transit-source`）：代表日・時間帯・計り方・使った時刻表（`components/TransitAttribution` の `TransitFeedList`）・取り寄せ先の帰属と、公共交通オープンデータセンターのときの利用者への通知（`TransitAttribution`。`transit-attribution`・`transit-odpt-notice`。管理者設定の時刻表のカードと共通）・管理者設定へのリンク

9. 駐車許可の申請の下ごしらえ（`pages/parkingPermitCard`。`permit-card`）：期間（`permit-from`・`permit-to`）、〈スタッフ〉×警察署の表（`permit-table`。無ければ `permit-empty`）、表が無いときの注記（`permit-no-table`）、［一覧表を書き出す（Excel）］（副ボタン。`permit-download`。ファイル名 `駐車許可の一覧表_〈始め〉_〈終わり〉.xlsx`。押すとトースト「駐車許可の一覧表を書き出しました（名前の入った控えのシートは提出しません）」）。計算は `lib/parkingPermit`、ブックは `excel/parkingPermitBook`（`import('../excel')` で読む）

表が無いときは見出しと `transit-empty`（文と［管理者設定を開く］（主ボタン））と駐車許可のカードだけ。

## 文言

- 要約のコピーの知らせ：「要約をコピーしました（名前は含めていません）」・失敗は「コピーできませんでした」
- 要約の文は `diagnosisSummary`（1行目「【訪問のための移動の診断】事業所名」。時刻表の事業者・代表日・時間帯・組の数と割合・ほぼ行けない訪問先の数・比・届きにくい地区の上位3つ）

## e2e

`scripts/e2e-transit.cjs`（メニューから開く・札・車が要る訪問の ◎△× と地区の表・凡例・表・出典・要約と CSV に名前が無い・表が無いときの空の画面・駐車許可のカードと Excel・390px ではみ出さない）
