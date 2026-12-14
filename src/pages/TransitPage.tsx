import { Bus, ClipboardCopy, Download } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../components/Toast';
import { PageHeader, WithIcon } from '../components/ui';
import { jstDate } from '../domain/time';
import { copyText } from '../lib/clipboard';
import { CSV_BOM, CSV_MIME } from '../lib/csv';
import { saveBlob } from '../lib/download';
import { transitBands } from '../lib/transitBands';
import { areaReachCsv, diagnoseTransit, diagnosisSummary } from '../lib/transitDiagnosis';
import { useDemoData } from '../store';
import { DriveCompareCard } from './driveCompareCard';
import { ParkingPermitCard } from './parkingPermitCard';
import { AreaTable, BandTable, PlaceTable, TransitMap, TransitSource, TransitTiles } from './transitParts';
import './transit.css';

/**
 * 移動の診断（PRD D453。ADR-0117。#/transit）：GTFS の時刻表から作った公共交通の所要の表で、訪問先・〈スタッフ〉の自宅が
 * バスでどれだけ行き来できるか、時刻表の所要が直線距離からの見積もりの何倍か、地区ごとのバスの届きにくさを見る。
 * 地区ごとの集計は名前を含めず、要約のコピーと CSV で自治体・地域の公共交通の会議へ渡せる（アプリは送らない）
 */
export default function TransitPage() {
  const { data } = useDemoData();
  const toast = useToast();
  const terms = data.org.terms;
  const table = data.transit;
  const d = useMemo(() => diagnoseTransit(data), [data]);
  const bands = useMemo(() => transitBands(data), [data]);

  const header = (
    <PageHeader
      icon={Bus}
      title="移動の診断"
      lead="バスの時刻表から、訪問先と自宅がバスでどれだけ行き来できるかを見ます"
    />
  );
  if (!table || !d) {
    return (
      <div className="stack" data-testid="transit-page">
        {header}
        <section className="card stack" data-testid="transit-empty">
          <p>
            公共交通の所要の表がありません。管理者設定の「公共交通の時刻表（GTFS）」で、時刻表から移動時間を作ると診断できます。
          </p>
          <div className="row">
            <Link className="btn btn-primary" to="/settings">
              管理者設定を開く
            </Link>
          </div>
        </section>
        <DriveCompareCard />
        <ParkingPermitCard />
      </div>
    );
  }

  const copySummary = async () => {
    const ok = await copyText(diagnosisSummary(d, table, data.org.name));
    toast(ok ? '要約をコピーしました（名前は含めていません）' : 'コピーできませんでした');
  };
  const saveCsv = () => {
    saveBlob(
      new Blob([CSV_BOM + areaReachCsv(d.areas)], { type: CSV_MIME }),
      `移動の診断_地区_${jstDate(Date.now())}.csv`,
    );
  };
  const staffById = new Map(data.staff.map((s) => [s.id, s]));

  return (
    <div className="stack" data-testid="transit-page">
      {header}
      <TransitTiles d={d} clientTerm={terms.client} />
      <DriveCompareCard />
      <TransitMap places={d.places} staffTerm={terms.staff} />
      {bands && <BandTable b={bands} />}
      <AreaTable
        areas={d.areas}
        actions={
          <>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void copySummary()}
              data-testid="transit-copy"
            >
              <WithIcon icon={ClipboardCopy}>要約をコピー</WithIcon>
            </button>
            <button type="button" className="btn" onClick={saveCsv} data-testid="transit-csv">
              <WithIcon icon={Download}>CSV を書き出す</WithIcon>
            </button>
          </>
        }
      />
      <PlaceTable places={d.places.filter((p) => p.kind === 'client')} title={terms.client} />
      <PlaceTable
        places={d.places.filter((p) => p.kind === 'staff')}
        title={`${terms.staff}の自宅`}
        modeOf={(id) => staffById.get(id)?.travelMode}
      />
      <ParkingPermitCard />
      <TransitSource table={table} />
    </div>
  );
}
