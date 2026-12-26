# 京都市営地下鉄の時刻表と駅の位置（ADR-0134）

デモの公共交通の表を作るときに、市バスの時刻表と合わせて使う（`scripts/lib/kyotoSubway.ts`）。アプリには入らない。

| ファイル | 出典 | ライセンス | 加工 |
|---|---|---|---|
| `tn*.csv` | [京都市営地下鉄時刻表（令和8年3月14日近鉄ダイヤ変更）](https://data.city.kyoto.lg.jp/dataset/00692/)（京都市。京都市オープンデータ） | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja) | ファイル名だけ短くした。中身は公開されているまま |
| `stations.json` | [国土数値情報（鉄道データ）2025年度版](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html)（国土交通省） | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja) | 運営会社が京都市の駅の線の中点（烏丸御池は2路線の平均） |

CSV の番号：`tn01`＝東西線・`tn02`＝烏丸線、次の2桁 `01`＝平日・`02`＝土曜・休日、最後の2桁 `00`＝下り・`01`＝上り。

ダイヤが変わったら：京都市オープンデータで「地下鉄 時刻表」を探し、8枚を置き換え、`kyotoSubway.ts` の `VERSION`・`SUBWAY_META`・`PERIOD`・`HOLIDAY_WEEKDAYS` を直して表を作り直す。
