import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUpRight,
  ChevronRight,
  Eye,
  EyeOff,
  Lock,
  Minus,
  MousePointer2,
  MoveVertical,
  Pencil,
  Redo2,
  SlidersHorizontal,
  Square,
  Trash2,
  TrendingDown,
  TrendingUp,
  Type,
  Undo2,
  Unlock,
  X,
} from "lucide-react";
import { formatPrice } from "../lib/useLiveMarket";

const DRAWINGS_STORAGE_PREFIX = "indifunded.drawings.v1.";

const DRAW_COLORS = [
  "#2962FF",
  "#089981",
  "#F23645",
  "#f59e0b",
  "#a855f7",
  "#131722",
];

const DRAW_COLORS_DARK = [
  "#38bdf8",
  "#089981",
  "#F23645",
  "#f59e0b",
  "#a855f7",
  "#e2e8f0",
];

const STROKE_WIDTHS = [1, 2, 3, 4];

const FIB_LEVELS = [
  { ratio: 0, color: "#94a3b8" },
  { ratio: 0.236, color: "#F23645" },
  { ratio: 0.382, color: "#f59e0b" },
  { ratio: 0.5, color: "#089981" },
  { ratio: 0.618, color: "#2962FF" },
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

const MAX_HISTORY = 40;

export function ChartDrawingLayer({
  symbol = "",
  projectApiRef,
  drawingApiRef = null,
  onStateChange = null,
  compact = false,
  isLight = false,
  dockedLeft = false,
  railHostEl = null,
}) {
  const overlayRef = useRef(null);
  const palette = isLight ? DRAW_COLORS : DRAW_COLORS_DARK;
  const [drawings, setDrawings] = useState([]);
  const [past, setPast] = useState([]);
  const [future, setFuture] = useState([]);
  const [activeTool, setActiveTool] = useState("cursor");
  const [activeColor, setActiveColor] = useState(
    isLight ? DRAW_COLORS[0] : DRAW_COLORS_DARK[0],
  );
  const [activeWidth, setActiveWidth] = useState(2);
  const [hidden, setHidden] = useState(false);
  const [lockedAll, setLockedAll] = useState(false);
  const [railOpen, setRailOpen] = useState(!compact);
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(null); // { type, p1, p2 }
  const [pendingText, setPendingText] = useState(null); // { point, x, y, value }
  const [colorPopoverOpen, setColorPopoverOpen] = useState(false);
  const [, setTick] = useState(0);

  const hydratedSymRef = useRef("");

  useEffect(() => {
    setRailOpen(!compact || dockedLeft);
  }, [compact, dockedLeft]);

  useEffect(() => {
    const clean = String(symbol || "").toUpperCase();
    hydratedSymRef.current = clean;
    setDrawings(loadDrawings(clean));
    setPast([]);
    setFuture([]);
    setSelectedId(null);
    setDraft(null);
    setPendingText(null);
  }, [symbol]);

  useEffect(() => {
    const clean = String(symbol || "").toUpperCase();
    if (!clean || hydratedSymRef.current !== clean) return;
    saveDrawings(clean, drawings);
  }, [symbol, drawings]);

  const applyDrawingsChange = useCallback((updater) => {
    setDrawings((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      if (next === prev) return prev;
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), prev]);
      setFuture([]);
      return next;
    });
  }, []);

  // Subscribe to chart pan/zoom/resize redraw ticks
  useEffect(() => {
    const api = projectApiRef?.current;
    if (!api?.subscribeRedraw) return undefined;
    return api.subscribeRedraw(() => {
      setTick((t) => (t + 1) % 1000000);
    });
  }, [projectApiRef, symbol, drawings.length]);

  const handleUndo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      const previous = p[p.length - 1];
      setDrawings((cur) => {
        setFuture((f) => [cur, ...f.slice(0, MAX_HISTORY - 1)]);
        return previous;
      });
      setSelectedId(null);
      return p.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      const next = f[0];
      setDrawings((cur) => {
        setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), cur]);
        return next;
      });
      setSelectedId(null);
      return f.slice(1);
    });
  }, []);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    applyDrawingsChange((prev) => prev.filter((d) => d.id !== selectedId));
    setSelectedId(null);
  }, [selectedId, applyDrawingsChange]);

  const handleClearAll = useCallback(() => {
    setDrawings((cur) => {
      if (!cur.length) return cur;
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), cur]);
      setFuture([]);
      return [];
    });
    setSelectedId(null);
    setDraft(null);
    setPendingText(null);
  }, []);

  const toggleHide = useCallback(() => setHidden((v) => !v), []);
  const toggleLockAll = useCallback(() => {
    setLockedAll((v) => {
      if (!v) setSelectedId(null);
      return !v;
    });
  }, []);

  // Expose imperative API for parent top toolbar (Undo/Redo/etc.)
  useEffect(() => {
    if (drawingApiRef) {
      drawingApiRef.current = {
        undo: handleUndo,
        redo: handleRedo,
        clearAll: handleClearAll,
        toggleHide,
        toggleLockAll,
        setActiveTool,
        canUndo: past.length > 0,
        canRedo: future.length > 0,
        count: drawings.length,
        hidden,
        lockedAll,
        activeTool,
      };
    }
    if (typeof onStateChange === "function") {
      onStateChange({
        canUndo: past.length > 0,
        canRedo: future.length > 0,
        count: drawings.length,
        hidden,
        lockedAll,
        activeTool,
      });
    }
  }, [
    drawingApiRef,
    onStateChange,
    handleUndo,
    handleRedo,
    handleClearAll,
    toggleHide,
    toggleLockAll,
    past.length,
    future.length,
    drawings.length,
    hidden,
    lockedAll,
    activeTool,
  ]);

  // Escape cancels active tool/draft/text; Delete/Backspace deletes selected; Ctrl/Cmd+Z / Y undo/redo
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (e.shiftKey) {
          if (future.length) {
            e.preventDefault();
            handleRedo();
          }
        } else if (past.length) {
          e.preventDefault();
          handleUndo();
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        if (future.length) {
          e.preventDefault();
          handleRedo();
        }
        return;
      }
      if (e.key === "Escape") {
        if (pendingText) setPendingText(null);
        else if (draft) setDraft(null);
        else if (activeTool !== "cursor") setActiveTool("cursor");
        else if (selectedId) setSelectedId(null);
        setColorPopoverOpen(false);
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedId &&
        !lockedAll
      ) {
        const sel = drawings.find((d) => d.id === selectedId);
        if (sel && !sel.locked) {
          handleDeleteSelected();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    activeTool,
    draft,
    pendingText,
    selectedId,
    lockedAll,
    drawings,
    past.length,
    future.length,
    handleUndo,
    handleRedo,
    handleDeleteSelected,
  ]);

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

  const commitDrawing = useCallback(
    (item) => {
      applyDrawingsChange((prev) => [...prev, item]);
      setSelectedId(item.id);
      setHidden(false);
      setDraft(null);
      setActiveTool("cursor");
    },
    [applyDrawingsChange],
  );

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    if (activeTool === "cursor" || lockedAll) return;
    e.stopPropagation();
    const res = toData(e.clientX, e.clientY);
    if (!res) return;

    if (activeTool === "hline" || activeTool === "vline") {
      commitDrawing({
        id: makeId(),
        type: activeTool,
        points: [res.pt],
        color: activeColor,
        strokeWidth: activeWidth,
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
      strokeWidth: activeWidth,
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

  const pickColor = (hex) => {
    setActiveColor(hex);
    setColorPopoverOpen(false);
    if (selectedId && !lockedAll) {
      applyDrawingsChange((prev) =>
        prev.map((d) =>
          d.id === selectedId && !d.locked ? { ...d, color: hex } : d,
        ),
      );
    }
  };

  const pickWidth = (w) => {
    setActiveWidth(w);
    if (selectedId && !lockedAll) {
      applyDrawingsChange((prev) =>
        prev.map((d) =>
          d.id === selectedId && !d.locked ? { ...d, strokeWidth: w } : d,
        ),
      );
    }
  };

  const toggleSelectedLock = () => {
    if (!selectedId) return;
    applyDrawingsChange((prev) =>
      prev.map((d) => (d.id === selectedId ? { ...d, locked: !d.locked } : d)),
    );
  };

  const selectedDrawing = drawings.find((d) => d.id === selectedId) || null;
  const currentColor = selectedDrawing?.color || activeColor;
  const currentWidth = Number(selectedDrawing?.strokeWidth || activeWidth);

  const allItems = draft
    ? [
        ...drawings,
        {
          id: "__draft__",
          type: draft.type,
          points: [draft.p1, draft.p2],
          strokeWidth: activeWidth,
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
    const isItemLocked = Boolean(lockedAll || item.locked);
    const color = item.color || "#2962FF";
    const baseW = Number(item.strokeWidth || 2);
    const strokeW = isSel ? Math.min(5, baseW + 0.8) : baseW;
    const dash = item.isDraft ? "4 3" : undefined;

    const selectProps = item.isDraft
      ? {}
      : {
          style: {
            pointerEvents: isItemLocked ? "none" : "stroke",
            cursor: isItemLocked ? "default" : "pointer",
          },
          onClick: (ev) => {
            ev.stopPropagation();
            if (!isItemLocked && activeTool === "cursor") {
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
          <g transform={`translate(${Math.max(4, plotW - 140)}, ${y - 9})`}>
            <rect width={70} height={18} rx={3} fill={color} />
            <text
              x={35}
              y={12.5}
              textAnchor="middle"
              fontSize={10}
              fontWeight={600}
              fontFamily="IBM Plex Mono, monospace"
              fill={color === "#e2e8f0" ? "#0f172a" : "#ffffff"}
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
            item.isDraft || isItemLocked
              ? undefined
              : { pointerEvents: "all", cursor: "pointer" }
          }
          onClick={(ev) => {
            ev.stopPropagation();
            if (!item.isDraft && !isItemLocked && activeTool === "cursor") {
              setSelectedId(isSel ? null : item.id);
            }
          }}
        >
          <rect
            width={boxW}
            height={22}
            rx={4}
            fill={isLight ? "rgba(255,255,255,0.95)" : "rgba(19,23,34,0.92)"}
            stroke={isSel ? "#2962FF" : color}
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
                fill={isLight ? "#ffffff" : "#131722"}
                stroke={color}
                strokeWidth={2}
              />
              <circle
                cx={s2.x}
                cy={s2.y}
                r={4}
                fill={isLight ? "#ffffff" : "#131722"}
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
            fillOpacity={isSel ? 0.2 : 0.12}
            stroke={color}
            strokeWidth={strokeW}
            strokeDasharray={dash}
            style={
              item.isDraft || isItemLocked
                ? undefined
                : { pointerEvents: "all", cursor: "pointer" }
            }
            onClick={(ev) => {
              ev.stopPropagation();
              if (!item.isDraft && !isItemLocked && activeTool === "cursor") {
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
      const riskPts =
        rewardPts > 0 ? rewardPts * 0.5 : Math.max(1, entryP * 0.005);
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
            item.isDraft || isItemLocked
              ? undefined
              : { pointerEvents: "all", cursor: "pointer" }
          }
          onClick={(ev) => {
            ev.stopPropagation();
            if (!item.isDraft && !isItemLocked && activeTool === "cursor") {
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
            fillOpacity={0.16}
            stroke="#089981"
            strokeWidth={isSel ? 1.8 : 1}
          />
          <rect
            x={xMin}
            y={riskTop}
            width={xW}
            height={riskH}
            fill="#F23645"
            fillOpacity={0.16}
            stroke="#F23645"
            strokeWidth={isSel ? 1.8 : 1}
          />
          <line
            x1={xMin}
            y1={s1.y}
            x2={xMin + xW}
            y2={s1.y}
            stroke={isLight ? "#131722" : "#e2e8f0"}
            strokeWidth={1.3}
            strokeDasharray="4 2"
          />
          <rect
            x={xMin + 4}
            y={s1.y - 10}
            width={Math.min(xW - 8, 126)}
            height={18}
            rx={3}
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

  const panelBg = isLight
    ? "bg-white border-[#E0E3EB] text-[#131722]"
    : "bg-[#131722] border-[#2A2E39] text-[#D1D4DC]";
  const hoverCls = isLight
    ? "hover:bg-[#F0F3FA] text-[#5D606B] hover:text-[#131722]"
    : "hover:bg-[#2A2E39] text-[#787B86] hover:text-[#D1D4DC]";
  const dividerCls = isLight ? "bg-[#E0E3EB]" : "bg-[#2A2E39]";

  const showPropertiesBar =
    !compact && (selectedDrawing || activeTool !== "cursor");

  const toolbarButtons = (
    <>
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
            className={`w-7 h-7 rounded-md grid place-items-center transition-colors duration-150 cursor-pointer ${
              isOn
                ? "bg-[#2962FF]/12 text-[#2962FF]"
                : hoverCls
            }`}
          >
            <Icon size={15} strokeWidth={1.7} />
          </button>
        );
      })}

      <div className={`my-1 h-px w-5 ${dividerCls}`} />

      <div className="relative">
        <button
          type="button"
          onClick={() => setColorPopoverOpen((v) => !v)}
          title="Drawing color"
          aria-label="Drawing color"
          className={`w-7 h-7 rounded-md grid place-items-center cursor-pointer ${hoverCls}`}
        >
          <span
            className="block w-3.5 h-3.5 rounded-full border border-black/15"
            style={{ background: currentColor }}
          />
        </button>
        {colorPopoverOpen && (
          <div
            className={`absolute left-9 top-0 z-40 flex items-center gap-1.5 rounded-lg border p-1.5 shadow-lg ${panelBg}`}
          >
            {palette.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => pickColor(hex)}
                aria-label={`Color ${hex}`}
                className={`w-4 h-4 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                  currentColor === hex
                    ? "ring-2 ring-[#2962FF] ring-offset-1"
                    : "border-black/15"
                }`}
                style={{ background: hex }}
              />
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={toggleLockAll}
        title={lockedAll ? "Unlock all drawings" : "Lock all drawings"}
        aria-label={lockedAll ? "Unlock all drawings" : "Lock all drawings"}
        aria-pressed={lockedAll}
        className={`w-7 h-7 rounded-md grid place-items-center transition-colors duration-150 cursor-pointer ${
          lockedAll ? "bg-[#2962FF]/12 text-[#2962FF]" : hoverCls
        }`}
      >
        {lockedAll ? <Lock size={14} strokeWidth={1.7} /> : <Unlock size={14} strokeWidth={1.7} />}
      </button>

      <button
        type="button"
        onClick={toggleHide}
        title={hidden ? "Show drawings" : "Hide drawings"}
        aria-label={hidden ? "Show drawings" : "Hide drawings"}
        aria-pressed={hidden}
        className={`w-7 h-7 rounded-md grid place-items-center transition-colors duration-150 cursor-pointer ${
          hidden ? "bg-amber-500/15 text-amber-500" : hoverCls
        }`}
      >
        {hidden ? <EyeOff size={14} strokeWidth={1.7} /> : <Eye size={14} strokeWidth={1.7} />}
      </button>

      <button
        type="button"
        onClick={handleUndo}
        disabled={!past.length}
        title="Undo drawing (Ctrl+Z)"
        aria-label="Undo last drawing"
        className={`w-7 h-7 rounded-md grid place-items-center transition-colors duration-150 disabled:opacity-30 cursor-pointer ${hoverCls}`}
      >
        <Undo2 size={14} strokeWidth={1.7} />
      </button>

      <button
        type="button"
        onClick={handleRedo}
        disabled={!future.length}
        title="Redo drawing (Ctrl+Y)"
        aria-label="Redo drawing"
        className={`w-7 h-7 rounded-md grid place-items-center transition-colors duration-150 disabled:opacity-30 cursor-pointer ${hoverCls}`}
      >
        <Redo2 size={14} strokeWidth={1.7} />
      </button>

      <button
        type="button"
        onClick={handleClearAll}
        disabled={!drawings.length}
        title="Clear all drawings"
        aria-label="Clear all drawings"
        className="w-7 h-7 rounded-md grid place-items-center text-[#F23645]/80 hover:bg-[#F23645]/10 hover:text-[#F23645] disabled:opacity-30 cursor-pointer transition-colors duration-150"
      >
        <Trash2 size={14} strokeWidth={1.7} />
      </button>
    </>
  );

  return (
    <>
      {/* Interactive SVG Drawing Overlay */}
      <div
        ref={overlayRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        className={`absolute inset-0 z-10 overflow-hidden ${
          activeTool !== "cursor" && !lockedAll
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
          <div
            className={`pointer-events-none absolute top-11 left-1/2 -translate-x-1/2 rounded-md border px-2.5 py-0.5 text-[10px] font-mono shadow-sm ${panelBg}`}
          >
            {DRAWING_TOOLS.find((t) => t.id === activeTool)?.label}:{" "}
            {draft ? "Click 2nd point" : "Click on chart"} · Esc to cancel
          </div>
        )}

        {/* Inline text annotation input */}
        {pendingText && (
          <form
            onSubmit={submitPendingText}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ left: pendingText.x, top: pendingText.y }}
            className={`pointer-events-auto absolute z-30 flex items-center gap-1 rounded-md border p-1 shadow-lg ${panelBg}`}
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
              className="w-32 bg-transparent px-1.5 py-0.5 text-[11px] font-mono focus:outline-none"
            />
            <button
              type="submit"
              className="rounded px-2 py-0.5 text-[10px] font-mono font-semibold bg-[#2962FF] text-white cursor-pointer"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => {
                setPendingText(null);
                setActiveTool("cursor");
              }}
              className="p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
              aria-label="Cancel text note"
            >
              <X size={12} />
            </button>
          </form>
        )}
      </div>

      {/* Floating Drawing Properties Bar (matches screenshot top-center clean pill bar) */}
      {showPropertiesBar && (
        <div
          className={`absolute top-2 right-20 z-30 flex items-center gap-1.5 rounded-lg border px-2 py-1 shadow-md ${panelBg}`}
          role="toolbar"
          aria-label="Drawing properties"
        >
          <div className="flex items-center gap-1 pr-1.5 border-r border-current/10">
            {palette.slice(0, 5).map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => pickColor(hex)}
                aria-label={`Set color ${hex}`}
                className={`w-3.5 h-3.5 rounded-full cursor-pointer transition-transform hover:scale-110 ${
                  currentColor === hex ? "ring-2 ring-[#2962FF] ring-offset-1" : ""
                }`}
                style={{ background: hex }}
              />
            ))}
          </div>

          <div className="flex items-center gap-0.5 pr-1.5 border-r border-current/10">
            {STROKE_WIDTHS.map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => pickWidth(w)}
                title={`${w}px stroke`}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums cursor-pointer transition-colors ${
                  currentWidth === w
                    ? "bg-[#2962FF]/12 text-[#2962FF] font-semibold"
                    : hoverCls
                }`}
              >
                {w}px
              </button>
            ))}
          </div>

          {selectedDrawing && (
            <>
              <button
                type="button"
                onClick={toggleSelectedLock}
                title={selectedDrawing.locked ? "Unlock drawing" : "Lock drawing"}
                className={`p-1 rounded cursor-pointer ${
                  selectedDrawing.locked
                    ? "bg-[#2962FF]/12 text-[#2962FF]"
                    : hoverCls
                }`}
              >
                {selectedDrawing.locked ? <Lock size={13} /> : <Unlock size={13} />}
              </button>
              <button
                type="button"
                onClick={handleDeleteSelected}
                title="Delete selected (Del)"
                className="p-1 rounded text-[#F23645] hover:bg-[#F23645]/10 cursor-pointer"
              >
                <Trash2 size={13} />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setActiveTool("cursor");
            }}
            title="Done"
            className={`p-1 rounded cursor-pointer ${hoverCls}`}
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Docked Far-Left Rail (standalone Supercharts) OR Floating Collapsible Rail (split/compact/embedded) */}
      {dockedLeft ? (
        railHostEl
          ? createPortal(
              <div
                className={`flex flex-col items-center gap-0.5 py-1.5 px-1.5 border-r h-full shrink-0 z-20 overflow-y-auto custom-scrollbar ${panelBg}`}
                role="toolbar"
                aria-label="Chart drawing tools"
                data-testid="drawing-toolbar"
                style={{ width: 42 }}
              >
                {toolbarButtons}
              </div>,
              railHostEl,
            )
          : null
      ) : (
        <div className="absolute left-2 top-2 z-20 flex flex-col items-start gap-1">
          {!railOpen ? (
            <button
              type="button"
              onClick={() => setRailOpen(true)}
              title="Open drawing tools"
              data-testid="open-drawing-tools"
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-[10px] font-mono shadow-sm cursor-pointer ${panelBg}`}
            >
              <Pencil size={12} />
              {drawings.length > 0 && (
                <span className="text-[#089981] font-bold">
                  {drawings.length}
                </span>
              )}
              <ChevronRight size={11} />
            </button>
          ) : (
            <div
              className={`flex flex-col items-center gap-0.5 rounded-lg border p-1 shadow-md ${panelBg} ${
                compact ? "max-h-[245px] overflow-y-auto custom-scrollbar" : ""
              }`}
              role="toolbar"
              aria-label="Chart drawing tools"
              data-testid="drawing-toolbar"
            >
              {toolbarButtons}
              {compact && (
                <button
                  type="button"
                  onClick={() => setRailOpen(false)}
                  title="Collapse toolbar"
                  aria-label="Collapse drawing toolbar"
                  className={`p-1 rounded cursor-pointer ${hoverCls}`}
                >
                  <X size={11} />
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
