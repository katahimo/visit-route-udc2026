// 豊岡市のデモデータに初めから入れておく公共交通の所要の表（PRD D451。ADR-0115）を作り、src/seed/transitToyooka.json に書く。
// 使い方：npx vite-node scripts/build-seed-transit.ts（GTFSデータリポジトリにつながること。プロキシの内側では NODE_USE_ENV_PROXY=1）
// 送るのは都道府県の番号とフィードの ID だけ（アプリの［時刻表から移動時間を作る］と同じ lib/transitTable を使う）
import { writeFileSync } from 'node:fs';
import { roadPointsOf } from '../src/lib/roadTable';
import { fetchTransitTable, PREF_HYOGO } from '../src/lib/transitTable';
import { createDemoData } from '../src/seed';

const OUT = 'src/seed/transitToyooka.json';

async function main() {
  const data = createDemoData('2026-11-16');
  const points = roadPointsOf(data);
  const r = await fetchTransitTable(points, {
    pref: PREF_HYOGO,
    detourFactor: data.org.lineTravel.detourFactor,
    onProgress: (p) => process.stdout.write(`\r${p.phase} ${p.done}/${p.total}   `),
  });
  process.stdout.write('\n');
  if (!r.ok) throw new Error(`作れませんでした：${r.reason}`);
  writeFileSync(OUT, `${JSON.stringify(r.table)}\n`);
  console.log(
    `${OUT}：${r.table.points.length}地点・時刻表 ${r.table.feeds.map((f) => `${f.orgName}/${f.feedName}`).join('、')}・代表日 ${r.table.date}`,
  );
}

void main();
