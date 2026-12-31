import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  Eye,
  EyeOff,
  Minus,
  MousePointer2,
  MoveVertical,
  Pencil,
  SlidersHorizontal,
  Square,
  Trash2,
  TrendingDown,
  TrendingUp,
  Type,
  Undo2,
  X,
} from "lucide-react";
import { formatPrice } from "../lib/useLiveMarket";

const DRAWINGS_STORAGE_PREFIX = "indifunded.drawings.v1.";

const DRAW_COLORS = [
  "#22c55e",
  "#f59e0b",
  "#38bdf8",
  "#f43f5e",
  "#a855f7",
  "#e2e8f0",
];

const FIB_LEVELS = [
  { ratio: 0, color: "#94a3b8" },
  { ratio: 0.236, color: "#f43f5e" },
  { ratio: 0.382, color: "#f59e0b" },
  { ratio: 0.5, color: "#22c55e" },
  { ratio: 0.618, color: "#38bdf8" },
  { ratio: 0.786, color: "#a855f7" },
  { ratio: 1, color: "#94a3b8" },
];

export const DRAWING_TOOLS = [
  { id: "cursor", label: "Select / Pan (Esc)", icon: MousePointer2, clicks: 0 },
  { id: "trendline", label: "Trendline", icon: TrendingUp, clicks: 2 },
  { id: "ray", label: "Extended Ray", icon: ArrowUpRight, clicks: 2 },
  { id: "hline", label: "Horizontal Line", icon: Minus, clicks: 1 },
  { id: "vline", label: "Vertical Line", icon: MoveVertical, clicks: 1 },
  { id: "rect", label: "Zone / Rectangle", icon: Square, clicks: 2 },
  {
    id: "fib",
    label: "Fib Retracement",
    icon: SlidersHorizontal,
    clicks: 2,
  },
  { id: "long", label: "Long Position (R:R)", icon: TrendingUp, clicks: 2 },
  { id: "short", label: "Short Position (R:R)", icon: TrendingDown, clicks: 2 },
  { id: "text", label: "Text Note", icon: Type, clicks: 1 },
];

function storageKeyFor(symbol) {
  const clean = String(symbol || "DEFAULT")
    .trim()
    .toUpperCase();
  return `${DRAWINGS_STORAGE_PREFIX}${clean}`;
}

function loadDrawings(symbol) {
  if (typeof window === "undefined" || !symbol) return [];
  try {
    const raw = window.localStorage.getItem(storageKeyFor(symbol));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (d) =>
        d &&
        typeof d.id === "string" &&
        typeof d.type === "string" &&
        Array.isArray(d.points) &&
        d.points.length >= 1,
    );
  } catch {
    return [];
  }
}

function saveDrawings(symbol, items) {
  if (typeof window === "undefined" || !symbol) return;
  try {
    if (!items.length) {
      window.localStorage.removeItem(storageKeyFor(symbol));
    } else {
      window.localStorage.setItem(storageKeyFor(symbol), JSON.stringify(items));
    }
  } catch {
    /* storage unavailable */
  }
}

function makeId() {
  return `d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function ChartDrawingLayer({
  symbol = "",
  projectApiRef,
  compact = false,
  isLight = false,
}) {
  const overlayRef = useRef(null);
  const [drawings, setDrawings] = useState([]);
  const [activeTool, setActiveTool] = useState("cursor");
  const [activeColor, setActiveColor] = useState(DRAW_COLORS[1]);
  const [hidden, setHidden] = useState(false);
  const [railOpen, setRailOpen] = useState(!compact);
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null); // { type, p1, p2 }
  const [pendingText, setPendingText] = useState(null); // { point, x, y, value }
  const [, setTick] = useState(0);

  const hydratedSymRef = useRef("");

  useEffect(() => {
    setRailOpen(!compact);
  }, [compact]);

  useEffect(() => {
    const clean = String(symbol || "").toUpperCase();
    hydratedSymRef.current = clean;
    setDrawings(loadDrawings(clean));
    setSelectedId(null);
    setDraft(null);
    setPendingText(null);
  }, [symbol]);

  useEffect(() => {
    const clean = String(symbol || "").toUpperCase();
    if (!clean || hydratedSymRef.current !== clean) return;
    saveDrawings(clean, drawings);
  }, [symbol, drawings]);

  // Subscribe to chart pan/zoom/resize redraw ticks
  useEffect(() => {
    const api = projectApiRef?.current;
    if (!api?.subscribeRedraw) return undefined;
    return api.subscribeRedraw(() => {
      setTick((t) => (t + 1) % 1000000);
    });
  }, [projectApiRef, symbol, drawings.length]);

  // Escape cancels active tool/draft/text; Delete/Backspace deletes selected drawing
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "Escape") {
        if (pendingText) setPendingText(null);
        else if (draft) setDraft(null);
        else if (activeTool !== "cursor") setActiveTool("cursor");
        else if (selectedId) setSelectedId(null);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
        setDrawings((prev) => prev.filter((d) => d.id !== selectedId));
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeTool, draft, pendingText, selectedId]);

  const toScreen = useCallback(
    (pt) => {
      const api = projectApiRef?.current;
      if (!api || !pt) return null;
      return api.pointToScreen(pt);
    },
    [projectApiRef],
  );

  const toData = useCallback(
    (clientX, clientY) => {
      const el = overlayRef.current;
      const api = projectApiRef?.current;
      if (!el || !api) return null;
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const pt = api.screenToPoint(x, y);
      if (!pt) return null;
      return { x, y, pt };
    },
    [projectApiRef],
  );

  const size = useMemo(() => {
    const api = projectApiRef?.current;
    if (api?.getPlotSize) {
      const s = api.getPlotSize();
      if (s && s.width > 0 && s.height > 0) return s;
    }
    const el = overlayRef.current;
    return {
      width: el?.clientWidth || 600,
      height: el?.clientHeight || 360,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectApiRef, drawings.length, activeTool, hidden, draft, pendingText]);

  const commitDrawing = useCallback((item) => {
    setDrawings((prev) => [...prev, item]);
    setSelectedId(item.id);
    setHidden(false);
    setDraft(null);
    setActiveTool("cursor");
  }, []);

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    if (activeTool === "cursor") return;
    e.stopPropagation();
    const res = toData(e.clientX, e.clientY);
    if (!res) return;

    if (activeTool === "hline" || activeTool === "vline") {
      commitDrawing({
        id: makeId(),
        type: activeTool,
        points: [res.pt],
        color: activeColor,
      });
      return;
    }

    if (activeTool === "text") {
      setPendingText({
        point: res.pt,
        x: Math.max(12, Math.min(res.x, size.width - 170)),
        y: Math.max(12, Math.min(res.y, size.height - 44)),
        value: "",
      });
      return;
    }

    if (!draft) {
      setDraft({ type: activeTool, p1: res.pt, p2: res.pt });
      return;
    }

    commitDrawing({
      id: makeId(),
      type: draft.type,
      points: [draft.p1, res.pt],
      color:
        draft.type === "long"
          ? "#089981"
          : draft.type === "short"
            ? "#F23645"
            : activeColor,
    });
  };

  const handlePointerMove = (e) => {
    if (!draft) return;
    const res = toData(e.clientX, e.clientY);
    if (!res) return;
    setDraft((prev) => (prev ? { ...prev, p2: res.pt } : null));
  };

  const submitPendingText = (e) => {
    e?.preventDefault();
    if (!pendingText) return;
    const label = pendingText.value.trim();
    if (label) {
      commitDrawing({
        id: makeId(),
        type: "text",
        points: [pendingText.point],
        color: activeColor,
        label,
      });
    } else {
      setActiveTool("cursor");
    }
    setPendingText(null);
  };

  const handleUndo = () => {
    setDrawings((prev) => prev.slice(0, -1));
    setSelectedId(null);
  };

  const handleDeleteSelected = () => {
    if (!selectedId) return;
    setDrawings((prev) => prev.filter((d) => d.id !== selectedId));
    setSelectedId(null);
  };

  const handleClearAll = () => {
    setDrawings([]);
    setSelectedId(null);
    setDraft(null);
    setPendingText(null);
  };

  const cycleColor = () => {
    const idx = DRAW_COLORS.indexOf(activeColor);
    const next = DRAW_COLORS[(idx + 1) % DRAW_COLORS.length];
    setActiveColor(next);
    if (selectedId) {
      setDrawings((prev) =>
        prev.map((d) => (d.id === selectedId ? { ...d, color: next } : d)),
      );
    }
  };

  const selectedDrawing = drawings.find((d) => d.id === selectedId) || null;
  const allItems = draft
    ? [
        ...drawings,
        {
          id: "__draft__",
          type: draft.type,
          points: [draft.p1, draft.p2],
          color:
            draft.type === "long"
              ? "#089981"
              : draft.type === "short"
                ? "#F23645"
                : activeColor,
          isDraft: true,
        },
      ]
    : drawings;

  const plotW = Math.max(
    overlayRef.current?.clientWidth || size.width || 600,
    100,
  );
  const plotH = Math.max(
    overlayRef.current?.clientHeight || size.height || 360,
    100,
  );

  const renderShape = (item) => {
    const isSel = item.id === selectedId;
    const color = item.color || "#f59e0b";
    const strokeW = isSel ? 2.4 : 1.6;
    const dash = item.isDraft ? "4 3" : undefined;

    const selectProps = item.isDraft
      ? {}
      : {
          style: { pointerEvents: "stroke", cursor: "pointer" },
          onClick: (ev) => {
            ev.stopPropagation();
            if (activeTool === "cursor") {
              setSelectedId(isSel ? null : item.id);
            }
          },
        };

    if (item.type === "hline") {
      const s1 = toScreen(item.points[0]);
      if (!s1 || s1.y == null) return null;
      const y = s1.y;
      const labelTxt = formatPrice(item.points[0].price);
      return (
        <g key={item.id}>
          <line
            x1={0}
            y1={y}
            x2={plotW}
            y2={y}
            stroke="transparent"
            strokeWidth={12}
            {...selectProps}
          />
          <line
            x1={0}
            y1={y}
            x2={plotW}
            y2={y}
            stroke={color}
            strokeWidth={strokeW}
            strokeDasharray={dash || "5 4"}
          />
          <g transform={`translate(${Math.max(4, plotW - 122)}, ${y - 9})`}>
            <rect
              width={66}
              height={18}
              rx={4}
              fill={color}
              fillOpacity={0.92}
            />
            <text
              x={33}
              y={12.5}
              textAnchor="middle"
              fontSize={10}
              fontWeight={700}
              fontFamily="IBM Plex Mono, monospace"
              fill={color === "#e2e8f0" ? "#0f172a" : "#0b1118"}
            >
              {labelTxt}
            </text>
          </g>
        </g>
      );
    }

    if (item.type === "vline") {
      const s1 = toScreen(item.points[0]);
      if (!s1 || s1.x == null) return null;
      const x = s1.x;
      return (
        <g key={item.id}>
          <line
            x1={x}
            y1={0}
            x2={x}
            y2={plotH}
            stroke="transparent"
            strokeWidth={12}
            {...selectProps}
          />
          <line
            x1={x}
            y1={0}
            x2={x}
            y2={plotH}
            stroke={color}
            strokeWidth={strokeW}
            strokeDasharray={dash || "5 4"}
          />
        </g>
      );
    }

    if (item.type === "text") {
      const s1 = toScreen(item.points[0]);
      if (!s1 || s1.x == null || s1.y == null) return null;
      const txt = String(item.label || "");
      const boxW = Math.max(46, txt.length * 7 + 16);
      return (
        <g
          key={item.id}
          transform={`translate(${s1.x}, ${s1.y - 12})`}
          style={
            item.isDraft
              ? undefined
              : { pointerEvents: "all", cursor: "pointer" }
          }
          onClick={(ev) => {
            ev.stopPropagation();
            if (!item.isDraft && activeTool === "cursor") {
              setSelectedId(isSel ? null : item.id);
            }
          }}
        >
          <rect
            width={boxW}
            height={22}
            rx={5}
            fill={isLight ? "rgba(255,255,255,0.92)" : "rgba(15,23,42,0.88)"}
            stroke={isSel ? "#ffffff" : color}
            strokeWidth={isSel ? 1.8 : 1.1}
          />
          <text
            x={8}
            y={14.5}
            fontSize={11}
            fontWeight={600}
            fontFamily="IBM Plex Mono, monospace"
            fill={color}
          >
            {txt}
          </text>
        </g>
      );
    }

    if (item.points.length < 2) return null;
    const s1 = toScreen(item.points[0]);
    const s2 = toScreen(item.points[1]);
    if (
      !s1 ||
      !s2 ||
      s1.x == null ||
      s1.y == null ||
      s2.x == null ||
      s2.y == null
    ) {
      return null;
    }

    if (item.type === "trendline" || item.type === "ray") {
      let x2 = s2.x;
      let y2 = s2.y;
      if (item.type === "ray") {
        const dx = s2.x - s1.x;
        const dy = s2.y - s1.y;
        if (Math.abs(dx) > 0.5) {
          const targetX = dx > 0 ? plotW : 0;
          const t = (targetX - s1.x) / dx;
          if (t > 1) {
            x2 = targetX;
            y2 = s1.y + dy * t;
          }
        }
      }
      return (
        <g key={item.id}>
          <line
            x1={s1.x}
            y1={s1.y}
            x2={x2}
            y2={y2}
            stroke="transparent"
            strokeWidth={12}
            {...selectProps}
          />
          <line
            x1={s1.x}
            y1={s1.y}
            x2={x2}
            y2={y2}
            stroke={color}
            strokeWidth={strokeW}
            strokeDasharray={dash}
          />
          {(isSel || item.isDraft) && (
            <>
              <circle
                cx={s1.x}
                cy={s1.y}
                r={4}
                fill={isLight ? "#fff" : "#0b1118"}
                stroke={color}
                strokeWidth={2}
              />
              <circle
                cx={s2.x}
                cy={s2.y}
                r={4}
                fill={isLight ? "#fff" : "#0b1118"}
                stroke={color}
                strokeWidth={2}
              />
            </>
          )}
        </g>
      );
    }

    if (item.type === "rect") {
      const rx = Math.min(s1.x, s2.x);
      const ry = Math.min(s1.y, s2.y);
      const rw = Math.max(2, Math.abs(s2.x - s1.x));
      const rh = Math.max(2, Math.abs(s2.y - s1.y));
      return (
        <g key={item.id}>
          <rect
            x={rx}
            y={ry}
            width={rw}
            height={rh}
            fill={color}
            fillOpacity={isSel ? 0.22 : 0.13}
            stroke={color}
            strokeWidth={strokeW}
            strokeDasharray={dash}
            style={
              item.isDraft
                ? undefined
                : { pointerEvents: "all", cursor: "pointer" }
            }
            onClick={(ev) => {
              ev.stopPropagation();
              if (!item.isDraft && activeTool === "cursor") {
                setSelectedId(isSel ? null : item.id);
              }
            }}
          />
        </g>
      );
    }

    if (item.type === "fib") {
      const xMin = Math.min(s1.x, s2.x);
      const xMax = Math.max(xMin + 90, Math.max(s1.x, s2.x));
      const pStart = Number(item.points[0].price);
      const pEnd = Number(item.points[1].price);
      const diff = pEnd - pStart;
      return (
        <g key={item.id}>
          <line
            x1={s1.x}
            y1={s1.y}
            x2={s2.x}
            y2={s2.y}
            stroke={color}
            strokeWidth={1}
            strokeDasharray="3 3"
            opacity={0.75}
            {...selectProps}
          />
          {FIB_LEVELS.map((lvl, idx) => {
            const levelPrice = pEnd - diff * lvl.ratio;
            const y = s2.y + (s1.y - s2.y) * lvl.ratio;
            const nextLvl = FIB_LEVELS[idx + 1];
            const nextY = nextLvl
              ? s2.y + (s1.y - s2.y) * nextLvl.ratio
              : null;
            return (
              <g key={lvl.ratio}>
                {nextY != null && (
                  <rect
                    x={xMin}
                    y={Math.min(y, nextY)}
                    width={xMax - xMin}
                    height={Math.abs(nextY - y)}
                    fill={lvl.color}
                    fillOpacity={0.07}
                  />
                )}
                <line
                  x1={xMin}
                  y1={y}
                  x2={xMax}
                  y2={y}
                  stroke={lvl.color}
                  strokeWidth={isSel ? 1.8 : 1.15}
                  {...selectProps}
                />
                <text
                  x={xMin + 4}
                  y={y - 3}
                  fontSize={9.5}
                  fontWeight={600}
                  fontFamily="IBM Plex Mono, monospace"
                  fill={lvl.color}
                >
                  {(lvl.ratio * 100).toFixed(1)}% · {formatPrice(levelPrice)}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    if (item.type === "long" || item.type === "short") {
      const isLong = item.type === "long";
      const xMin = Math.min(s1.x, s2.x);
      const xW = Math.max(84, Math.abs(s2.x - s1.x));
      const entryP = Number(item.points[0].price);
      const targetP = Number(item.points[1].price);
      const rewardPts = Math.abs(targetP - entryP);
      const riskPts = rewardPts > 0 ? rewardPts * 0.5 : Math.max(1, entryP * 0.005);
      const stopP = isLong ? entryP - riskPts : entryP + riskPts;
      const stopScreen = toScreen({ time: item.points[0].time, price: stopP });
      const stopY = stopScreen?.y ?? s1.y + (s1.y - s2.y) * 0.5;
      const rr = riskPts > 0 ? (rewardPts / riskPts).toFixed(2) : "—";

      const rewardTop = Math.min(s1.y, s2.y);
      const rewardH = Math.max(4, Math.abs(s2.y - s1.y));
      const riskTop = Math.min(s1.y, stopY);
      const riskH = Math.max(4, Math.abs(stopY - s1.y));

      return (
        <g
          key={item.id}
          style={
            item.isDraft
              ? undefined
              : { pointerEvents: "all", cursor: "pointer" }
          }
          onClick={(ev) => {
            ev.stopPropagation();
            if (!item.isDraft && activeTool === "cursor") {
              setSelectedId(isSel ? null : item.id);
            }
          }}
        >
          <rect
            x={xMin}
            y={rewardTop}
            width={xW}
            height={rewardH}
            fill="#089981"
            fillOpacity={0.18}
            stroke="#089981"
            strokeWidth={isSel ? 1.8 : 1}
          />
          <rect
            x={xMin}
            y={riskTop}
            width={xW}
            height={riskH}
            fill="#F23645"
            fillOpacity={0.18}
            stroke="#F23645"
            strokeWidth={isSel ? 1.8 : 1}
          />
          <line
            x1={xMin}
            y1={s1.y}
            x2={xMin + xW}
            y2={s1.y}
            stroke={isLight ? "#0f172a" : "#e2e8f0"}
            strokeWidth={1.3}
            strokeDasharray="4 2"
          />
          <rect
            x={xMin + 4}
            y={s1.y - 10}
            width={Math.min(xW - 8, 126)}
            height={18}
            rx={4}
            fill={isLong ? "#089981" : "#F23645"}
          />
          <text
            x={xMin + 10}
            y={s1.y + 2.5}
            fontSize={9.5}
            fontWeight={700}
            fontFamily="IBM Plex Mono, monospace"
            fill="#fff"
          >
            {isLong ? "LONG" : "SHORT"} R:R {rr}
          </text>
        </g>
      );
    }

    return null;
  };

  return (
    <>
      {/* Interactive SVG Drawing Overlay */}
      <div
        ref={overlayRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        className={`absolute inset-0 z-10 overflow-hidden ${
          activeTool !== "cursor"
            ? "pointer-events-auto cursor-crosshair"
            : "pointer-events-none"
        }`}
        data-drawing-tool={activeTool}
      >
        {!hidden && (
          <svg
            className="w-full h-full block"
            style={{ pointerEvents: "none" }}
          >
            {allItems.map(renderShape)}
          </svg>
        )}

        {/* Active drawing helper hint */}
        {activeTool !== "cursor" && !pendingText && (
          <div className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 rounded-full bg-[var(--bg-2)]/95 border border-[var(--border-hi)] px-2.5 py-0.5 text-[10px] font-mono text-[var(--text)] shadow">
            {DRAWING_TOOLS.find((t) => t.id === activeTool)?.label}:{" "}
            {draft ? "Click 2nd point" : "Click on chart"} · Esc to cancel
          </div>
        )}

        {/* Inline text annotation input (no window.prompt) */}
        {pendingText && (
          <form
            onSubmit={submitPendingText}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ left: pendingText.x, top: pendingText.y }}
            className="pointer-events-auto absolute z-30 flex items-center gap-1 rounded-lg border border-[var(--border-hi)] bg-[var(--bg-2)] p-1 shadow-xl"
          >
            <input
              autoFocus
              type="text"
              value={pendingText.value}
              onChange={(e) =>
                setPendingText((p) =>
                  p ? { ...p, value: e.target.value } : null,
                )
              }
              placeholder="Note..."
              className="w-32 bg-transparent px-1.5 py-0.5 text-[11px] font-mono text-[var(--text)] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded px-2 py-0.5 text-[10px] font-mono font-semibold bg-[var(--emerald)] text-white"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingText(null);
                setActiveTool("cursor");
              }}
              className="p-0.5 text-[var(--muted)] hover:text-[var(--text)]"
              aria-label="Cancel text note"
            >
              <X size={12} />
            </button>
          </form>
        )}
      </div>

      {/* Selected Drawing Floating Quick Actions */}
      {selectedDrawing && activeTool === "cursor" && (
        <div className="absolute top-2 right-16 z-30 flex items-center gap-1 rounded-lg border border-[var(--border-hi)] bg-[var(--bg-2)]/95 px-2 py-1 shadow-lg backdrop-blur">
          <span className="text-[10px] font-mono uppercase text-[var(--muted)] mr-1">
            {selectedDrawing.type}
          </span>
          <button
            type="button"
            onClick={cycleColor}
            title="Cycle color"
            className="w-4 h-4 rounded-full border border-white/40 cursor-pointer"
            style={{ background: selectedDrawing.color || activeColor }}
          />
          <button
            type="button"
            onClick={handleDeleteSelected}
            title="Delete selected (Del)"
            className="p-1 rounded text-[var(--rose)] hover:bg-[var(--rose)]/15 cursor-pointer"
          >
            <Trash2 size={12} />
          </button>
        </div>
      )}

      {/* Left Collapsible Drawing Toolbar */}
      <div className="absolute left-2 top-2 z-20 flex flex-col items-start gap-1">
        {!railOpen ? (
          <button
            type="button"
            onClick={() => setRailOpen(true)}
            title="Open drawing tools"
            data-testid="open-drawing-tools"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hi)] bg-[var(--bg-2)]/90 px-2 py-1.5 text-[10px] font-mono text-[var(--muted)] hover:text-[var(--text)] shadow backdrop-blur cursor-pointer"
          >
            <Pencil size={12} />
            {drawings.length > 0 && (
              <span className="text-[var(--emerald)] font-bold">
                {drawings.length}
              </span>
            )}
            <ChevronRight size={11} />
          </button>
        ) : (
          <div
            className={`flex flex-col items-center gap-0.5 rounded-xl border border-[var(--border-hi)] bg-[var(--bg-2)]/92 p-1 shadow-xl backdrop-blur ${
              compact ? "max-h-[245px] overflow-y-auto custom-scrollbar" : ""
            }`}
            role="toolbar"
            aria-label="Chart drawing tools"
            data-testid="drawing-toolbar"
          >
            {DRAWING_TOOLS.map((tool) => {
              const Icon = tool.icon;
              const isOn = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  title={tool.label}
                  aria-label={tool.label}
                  aria-pressed={isOn}
                  onClick={() => {
                    setActiveTool(isOn && tool.id !== "cursor" ? "cursor" : tool.id);
                    setDraft(null);
                    setPendingText(null);
                  }}
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    isOn
                      ? "bg-[var(--emerald)] text-white shadow-sm"
                      : "text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--text)]"
                  }`}
                >
                  <Icon size={13} />
                </button>
              );
            })}

            <div className="my-0.5 h-px w-5 bg-[var(--border)]" />

            <button
              type="button"
              onClick={cycleColor}
              title="Drawing color"
              aria-label="Cycle drawing color"
              className="p-1.5 rounded-lg hover:bg-[var(--bg)] cursor-pointer"
            >
              <span
                className="block w-3 h-3 rounded-full border border-white/50"
                style={{ background: activeColor }}
              />
            </button>

            <button
              type="button"
              onClick={() => setHidden((v) => !v)}
              title={hidden ? "Show drawings" : "Hide drawings"}
              aria-label={hidden ? "Show drawings" : "Hide drawings"}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                hidden
                  ? "text-amber-400 bg-amber-500/15"
                  : "text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--text)]"
              }`}
            >
              {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
            </button>

            <button
              type="button"
              onClick={handleUndo}
              disabled={!drawings.length}
              title="Undo last drawing"
              aria-label="Undo last drawing"
              className="p-1.5 rounded-lg text-[var(--muted)] hover:bg-[var(--bg)] hover:text-[var(--text)] disabled:opacity-35 cursor-pointer"
            >
              <Undo2 size={13} />
            </button>

            <button
              type="button"
              onClick={handleClearAll}
              disabled={!drawings.length}
              title="Clear all drawings"
              aria-label="Clear all drawings"
              className="p-1.5 rounded-lg text-[var(--rose)]/85 hover:bg-[var(--rose)]/15 hover:text-[var(--rose)] disabled:opacity-35 cursor-pointer"
            >
              <Trash2 size={13} />
            </button>

            {compact && (
              <button
                type="button"
                onClick={() => setRailOpen(false)}
                title="Collapse toolbar"
                aria-label="Collapse drawing toolbar"
                className="p-1 rounded text-[var(--muted-2)] hover:text-[var(--text)] cursor-pointer"
              >
                <X size={11} />
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}
