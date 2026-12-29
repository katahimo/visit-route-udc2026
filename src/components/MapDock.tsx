import { ArrowDownToLine, Map as MapIcon, Maximize2, X } from 'lucide-react';
import { type RefObject, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { scrollBehavior } from '../lib/motion';
import { hasStraightLine, type MapLine, type MapPoint, type MapStop, STRAIGHT_LINE_NOTE } from '../lib/routeView';
import { mapDockOpenKey, navOpenMemory } from '../store';
import { useFloatingEdge } from './floating';
import { RouteMap } from './RouteMap';
import { IconButton } from './ui';

/**
 * 画面の外にある地図を、右下に小さく浮かせて見せる。
 * 元の地図（target）が見えていないときだけ出す。勝手には開かず、右下の「地図」のボタンで開く。
 * 開けた・閉じたは端末に覚える（日・画面を替えても、読み直しても同じ。PRD D472。ADR-0123）。
 * 開いているあいだは、スタッフ・区間・訪問を選ぶと地図が強調される
 */
export function MapDock({
  target,
  points,
  lines,
  stops,
  title,
}: {
  /** ページの中の地図のカード（見えているあいだは浮かせない） */
  target: RefObject<HTMLElement | null>;
  points: MapPoint[];
  lines: MapLine[];
  stops?: MapStop[];
  title: string;
}) {
  const [inView, setInView] = useState(true);
  const stored = useSyncExternalStore(navOpenMemory.subscribe, navOpenMemory.read, navOpenMemory.cached);
  const open = stored[mapDockOpenKey] === true;
  const setOpen = (v: boolean) => navOpenMemory.write(mapDockOpenKey, v);
  const panelId = useId();
  const fabRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  // 開いたら閉じるボタンへ、閉じたら「地図」のボタンへフォーカスを移す（最初の描画では動かさない）
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) {
      moved.current = true;
      return;
    }
    (open ? closeRef : fabRef).current?.focus();
  }, [open]);
  // 左下の帯・知らせ（トースト）が避けられるよう、位置を CSS の変数（--map-dock-top・--map-dock-left）に出す
  const edgeRef = useFloatingEdge('map-dock');

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e?.isIntersecting ?? true), { threshold: 0.25 });
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, [target]);

  if (inView || lines.length === 0) return null;
  if (!open)
    return (
      <button
        type="button"
        ref={(el) => {
          edgeRef(el);
          fabRef.current = el;
        }}
        className="map-dock-fab"
        onClick={() => setOpen(true)}
        aria-label="地図を開く"
        aria-expanded="false"
        aria-controls={panelId}
      >
        <MapIcon size={18} aria-hidden="true" />
        地図
      </button>
    );
  return (
    <section ref={edgeRef} id={panelId} className="map-dock" aria-label="地図（浮かせた表示）">
      <div className="map-dock-head">
        <MapIcon size={15} aria-hidden="true" />
        <strong className="ellipsis">{title}</strong>
        <IconButton
          icon={ArrowDownToLine}
          label="ページの地図へ移る"
          onClick={() => target.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'center' })}
        />
        <IconButton
          icon={X}
          label="地図を閉じる"
          onClick={() => setOpen(false)}
          ref={closeRef}
          aria-expanded="true"
          aria-controls={panelId}
        />
      </div>
      <RouteMap points={points} lines={lines} stops={stops} height={260} />
      <span className="map-dock-note sub">
        <Maximize2 size={12} aria-hidden="true" />
        カードを押すと、ここに強調して出ます
      </span>
      {hasStraightLine(lines) && <span className="map-dock-note sub">{STRAIGHT_LINE_NOTE}</span>}
    </section>
  );
}
