"use client";

import dynamic from "next/dynamic";

const DesignSelectorContent = dynamic(
  () => import("./DesignSelectorContent"),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen bg-[#07090e] text-white flex items-center justify-center font-sans">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-[#E8192C] border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-[14px] font-bold">デモ画面を読み込み中...</p>
        </div>
      </div>
    ),
  }
);

const ANALYTICS_THEME_IDS = ["analytics-calendar", "analytics-kpi", "analytics-flow"];
type AnalyticsBackground = "light" | "dark";
type AnalyticsColorVariant = {
  readonly id: string;
  readonly name: string;
  readonly desc: string;
  readonly primary: string;
  readonly secondary: string;
  readonly tertiary: string;
  readonly quaternary: string;
  readonly textAccent: string;
  readonly chartSoft: string;
};

const ANALYTICS_COLOR_VARIANTS: readonly AnalyticsColorVariant[] = [
  {
    id: "original",
    name: "Original Mix",
    desc: "現在の水色・紫・ピンク",
    primary: "#28d1df",
    secondary: "#8b4df4",
    tertiary: "#f35bed",
    quaternary: "#60a5fa",
    textAccent: "#555da4",
    chartSoft: "#e7e8ec",
  },
  {
    id: "citrus",
    name: "Citrus Heat",
    desc: "コーラル・ゴールド・ライム",
    primary: "#ff6b57",
    secondary: "#f59e0b",
    tertiary: "#84cc16",
    quaternary: "#14b8a6",
    textAccent: "#8c4a22",
    chartSoft: "#f3ece4",
  },
  {
    id: "lagoon",
    name: "Lagoon Gold",
    desc: "青・ターコイズ・ゴールド",
    primary: "#0ea5e9",
    secondary: "#2563eb",
    tertiary: "#f8b84e",
    quaternary: "#22c55e",
    textAccent: "#31508f",
    chartSoft: "#e7edf6",
  },
];

const ORIGINAL_ANALYTICS_COLORS = ANALYTICS_COLOR_VARIANTS[0];

function formatRejectionReason(reason: unknown): string {
  if (reason instanceof Error) return reason.message;
  if (typeof reason === "string") return reason;
  try {
    return JSON.stringify(reason) ?? String(reason);
  } catch {
    return String(reason);
  }
}

const ANALYTICS_TABLE_STYLE = {
  bg: "#ffffff",
  cardBg: "#f7f8fb",
  border: "#edf0f4",
  borderWidth: "1px",
  borderStyle: "solid",
  text: "#555da4",
  textMuted: "#aeb4c1",
  fontFamily: '"Avenir Next", "Helvetica Neue", Arial, sans-serif',
  cardRadius: "18px",
  buttonRadius: "9999px",
  shadow: "0 18px 38px rgba(50, 57, 74, 0.08)",
  backdropBlur: "0px",
  glow: false,
};

const ANALYTICS_TABLE_PALETTE = {
  primary: "#8b4df4",
  secondary: "#28d1df",
  warning: "#f35bed",
  primaryBg: "linear-gradient(135deg, #28d1df, #8b4df4)",
  glow: "rgba(139, 77, 244, 0.32)",
};

type LineTrendProps = {
  readonly color: string;
  readonly fill: string;
  readonly values: readonly number[];
  readonly bubble?: string;
  readonly height?: number;
};

function makeChartPoints(values: readonly number[], width: number, height: number) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(max - min, 1);
  return values.map((v, i) => {
    const x = (i / Math.max(values.length - 1, 1)) * width;
    const y = height - 20 - ((v - min) / range) * (height - 52);
    return { x, y, v };
  });
}

function LineTrend({ color, fill, values, bubble, height = 128 }: LineTrendProps) {
  const width = 300;
  const points = makeChartPoints(values, width, height);
  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  const areaPath = `M ${points[0].x.toFixed(1)} ${height - 18} ${points
    .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ")} L ${points[points.length - 1].x.toFixed(1)} ${height - 18} Z`;
  const peak = points.reduce((best, p) => (p.v > best.v ? p : best), points[0]);

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[128px] w-full overflow-visible">
        <defs>
          <linearGradient id={`line-fill-${color.replace("#", "")}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={fill} stopOpacity="0.42" />
            <stop offset="100%" stopColor={fill} stopOpacity="0" />
          </linearGradient>
          <filter id={`dot-shadow-${color.replace("#", "")}`} x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor={color} floodOpacity="0.35" />
          </filter>
        </defs>
        <path d={areaPath} fill={`url(#line-fill-${color.replace("#", "")})`} />
        <path d={linePath} fill="none" stroke={color} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        {points.slice(1, -1).map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r="6" fill="#fff" stroke={color} strokeWidth="4" filter={`url(#dot-shadow-${color.replace("#", "")})`} />
        ))}
      </svg>
      {bubble && (
        <div
          className="absolute rounded-[6px] bg-[#dfe2e6] px-2 py-0.5 text-[12px] font-bold text-[#33363b]"
          style={{ left: `${Math.max(12, Math.min(peak.x - 18, 250))}px`, top: `${Math.max(8, peak.y - 36)}px` }}
        >
          {bubble}
        </div>
      )}
      <div className="mt-1 grid grid-cols-10 text-center text-[10px] font-bold text-[#a8adb5]">
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i}>{String(i + 1).padStart(2, "0")}</span>
        ))}
      </div>
    </div>
  );
}

function SectionTitle({ children, dark = false }: { readonly children: React.ReactNode; readonly dark?: boolean }) {
  return (
    <h3 className={`text-[18px] font-bold tracking-[0.12em] ${dark ? "text-[#eef2f7]" : "text-[#2a2d33]"}`}>
      {children}
    </h3>
  );
}

function ChartLabel({ children, dark = false }: { readonly children: React.ReactNode; readonly dark?: boolean }) {
  return (
    <div className={`mb-2 mt-4 text-[13px] font-bold tracking-[0.06em] ${dark ? "text-[#aeb7c6]" : "text-[#747b89]"}`}>
      {children}
    </div>
  );
}

function RingMetric({
  value,
  percent,
  accent,
  label,
  yAxis,
  xAxis,
  yTicks,
  xTicks,
  dark = false,
}: {
  readonly value: string;
  readonly percent: number;
  readonly accent: string;
  readonly label: string;
  readonly yAxis: string;
  readonly xAxis: string;
  readonly yTicks: readonly string[];
  readonly xTicks: readonly string[];
  readonly dark?: boolean;
}) {
  return (
    <div className="flex flex-col items-center">
      <div className={`mb-3 max-w-[128px] text-center text-[12px] font-semibold leading-tight ${dark ? "text-[#9aa3b3]" : "text-[#8d94a3]"}`}>{label}</div>
      <div
        className="grid h-[104px] w-[104px] place-items-center rounded-full"
        style={{ background: `conic-gradient(${accent} ${percent * 3.6}deg, #e7e8ec 0deg)` }}
      >
        <div className={`grid h-[78px] w-[78px] place-items-center rounded-full text-center ${dark ? "bg-[#151821]" : "bg-white"}`}>
          <div className="text-[22px] font-bold text-[#4f5aa3]">{value}</div>
        </div>
      </div>
      <MiniSparkline accent="#29cfe0" dark={dark} yAxis={yAxis} xAxis={xAxis} yTicks={yTicks} xTicks={xTicks} />
      <div className="mt-2 text-[30px] font-bold text-[#5860a7]">{percent}%</div>
    </div>
  );
}

function MiniSparkline({
  accent,
  dark = false,
  yAxis,
  xAxis,
  yTicks,
  xTicks,
}: {
  readonly accent: string;
  readonly dark?: boolean;
  readonly yAxis: string;
  readonly xAxis: string;
  readonly yTicks: readonly string[];
  readonly xTicks: readonly string[];
}) {
  const rawPoints = [
    [0, 30],
    [7, 28],
    [14, 18],
    [20, 24],
    [27, 8],
    [33, 21],
    [39, 11],
    [47, 18],
    [56, 25],
    [64, 21],
    [70, 28],
  ] as const;
  const left = 28;
  const top = 6;
  const width = 82;
  const height = 36;
  const scaleX = (x: number) => left + (x / 70) * width;
  const scaleY = (y: number) => top + (y / 34) * height;
  const linePath = rawPoints.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${scaleX(x).toFixed(1)} ${scaleY(y).toFixed(1)}`).join(" ");
  const areaPath = `M ${scaleX(0).toFixed(1)} ${scaleY(34).toFixed(1)} ${rawPoints.map(([x, y]) => `L ${scaleX(x).toFixed(1)} ${scaleY(y).toFixed(1)}`).join(" ")} L ${scaleX(70).toFixed(1)} ${scaleY(34).toFixed(1)} Z`;
  const axisColor = dark ? "#596273" : "#c7ccd6";
  const tickColor = dark ? "#858d9c" : "#9aa1ae";

  return (
    <div className="mt-3 flex flex-col items-center">
      <svg viewBox="0 0 118 64" className="h-[70px] w-[128px] overflow-visible">
        {[0, 1, 2].map((i) => {
          const y = top + i * (height / 2);
          return <line key={i} x1={left} x2={left + width} y1={y} y2={y} stroke={axisColor} strokeWidth="0.7" opacity={i === 2 ? 0.9 : 0.45} />;
        })}
        <line x1={left} x2={left} y1={top} y2={top + height} stroke={axisColor} strokeWidth="0.8" />
        <line x1={left} x2={left + width} y1={top + height} y2={top + height} stroke={axisColor} strokeWidth="0.8" />
        <path d={areaPath} fill={accent} opacity="0.2" />
        <path d={linePath} fill="none" stroke={accent} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        {rawPoints.filter((_, i) => i === 2 || i === 4 || i === 6).map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={scaleX(x)} cy={scaleY(y)} r="2.5" fill={dark ? "#151821" : "#fff"} stroke={accent} strokeWidth="1.8" />
        ))}
        {yTicks.map((tick, i) => (
          <text key={tick} x="0" y={top + i * (height / 2) + 3} fill={tickColor} fontSize="7" fontWeight="700">
            {tick}
          </text>
        ))}
        {xTicks.map((tick, i) => (
          <text key={tick} x={left + i * (width / 2)} y="55" fill={tickColor} fontSize="7" fontWeight="700" textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}>
            {tick}
          </text>
        ))}
      </svg>
      <div className={`mt-1.5 text-center text-[8px] font-semibold leading-tight ${dark ? "text-[#858d9c]" : "text-[#a5abb6]"}`}>
        <div>縦軸: {yAxis}</div>
        <div>横軸: {xAxis}</div>
      </div>
    </div>
  );
}

function MiniCalendar({ colors = ORIGINAL_ANALYTICS_COLORS }: { readonly colors?: AnalyticsColorVariant }) {
  const days = Array.from({ length: 30 }, (_, i) => i + 1);
  const active = new Set([2, 6, 21]);
  return (
    <div>
      <div className="mt-5 flex items-center justify-center gap-5 text-[10px] font-semibold">
        <span className="text-[#e1e4ea]">SEPTEMBER</span>
        <span
          className="rounded-full px-5 py-2 text-white"
          style={{ background: `linear-gradient(90deg, ${colors.primary}, ${colors.secondary})` }}
        >
          OCTOBER
        </span>
        <span className="text-[#e1e4ea]">NOVEMBER</span>
      </div>
      <div className="mt-4 grid grid-cols-7 text-center text-[14px] font-semibold">
        {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d, i) => (
          <span key={d} style={{ color: i === 0 || i === 6 ? colors.tertiary : colors.textAccent }}>{d}</span>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-7 gap-y-2.5 text-center text-[16px] font-medium" style={{ color: colors.textAccent }}>
        <span />
        <span />
        <span />
        <span />
        {days.map((d) => (
          <span
            key={d}
            className={active.has(d) ? "mx-auto grid h-7 w-7 place-items-center rounded-full text-white" : ""}
            style={{ background: active.has(d) ? colors.primary : undefined, color: !active.has(d) && (d % 7 === 0 || d % 7 === 1) ? colors.tertiary : undefined }}
          >
            {d}
          </span>
        ))}
      </div>
    </div>
  );
}

function BarChart({ dark = false, colors = ORIGINAL_ANALYTICS_COLORS }: { readonly dark?: boolean; readonly colors?: AnalyticsColorVariant }) {
  const bars = [30, 20, 40, 27, 35, 21, 30, 35, 29, 41];
  return (
    <div>
      <div className={`relative mt-3 h-[148px] border-b ${dark ? "border-[#2a303b]" : "border-[#eef0f4]"}`}>
        {[0, 1, 2, 3].map((i) => <div key={i} className={`absolute left-0 right-0 border-t ${dark ? "border-[#252a34]" : "border-[#edf0f4]"}`} style={{ top: `${i * 25}%` }} />)}
        <div className="absolute inset-x-2 bottom-0 flex h-[130px] items-end justify-between">
          {bars.map((h, i) => (
            <div key={i} className="relative flex w-[20px] items-end justify-center">
              {[234, 176, 547, 223, 512, 198, 243, 498, 231, 538][i] && (
                <span className="absolute -top-6 rounded-[5px] bg-[#475d72] px-1.5 py-1 text-[8px] font-semibold text-white">
                  {[234, 176, 547, 223, 512, 198, 243, 498, 231, 538][i]}
                </span>
              )}
              <div
                className="w-full rounded-t-full"
                style={{ height: `${h * 2.6}px`, background: `linear-gradient(0deg, ${colors.secondary}, ${colors.primary})` }}
              />
            </div>
          ))}
        </div>
      </div>
      <div className="mt-2 grid grid-cols-10 text-center text-[9px] font-medium text-[#9fa5b0]">
        {["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT"].map((m) => <span key={m}>{m}</span>)}
      </div>
    </div>
  );
}

function KpiTriplet({ colors = ORIGINAL_ANALYTICS_COLORS }: { readonly colors?: AnalyticsColorVariant }) {
  const items = [
    ["8.375", colors.secondary, "今月獲得ポイント"],
    ["9.945", colors.tertiary, "プロモ達成見込み"],
    ["4.468", colors.primary, "交換可能ポイント"],
  ];
  return (
    <div className="mt-6 grid grid-cols-3 gap-4">
      {items.map(([value, color, label]) => (
        <div key={value}>
          <div className="text-[26px] font-bold leading-none" style={{ color: colors.textAccent }}>{value}</div>
          <div className="mt-2 h-1.5 w-14 rounded-full" style={{ background: color }} />
          <p className="mt-3 text-[8px] font-bold leading-snug text-[#bec3cd]">{label}</p>
        </div>
      ))}
    </div>
  );
}

function AreaWave({
  compact = false,
  colors = ORIGINAL_ANALYTICS_COLORS,
}: {
  readonly compact?: boolean;
  readonly colors?: AnalyticsColorVariant;
}) {
  const suffix = colors.id;
  return (
    <svg viewBox="0 0 300 140" className={compact ? "h-[140px] w-full" : "h-[104px] w-full"}>
      <defs>
        <linearGradient id={`waveA-${suffix}`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stopColor={colors.primary} />
          <stop offset="100%" stopColor={colors.secondary} />
        </linearGradient>
        <linearGradient id={`waveB-${suffix}`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stopColor={colors.quaternary} />
          <stop offset="100%" stopColor={colors.tertiary} />
        </linearGradient>
      </defs>
      <path d="M0 94 C25 72, 38 114, 58 78 C80 34, 94 96, 118 70 C148 38, 154 118, 184 91 C220 58, 245 88, 300 50 L300 140 L0 140 Z" fill={`url(#waveB-${suffix})`} opacity="0.78" />
      <path d="M0 108 C30 54, 45 120, 70 82 C95 42, 114 110, 138 82 C174 44, 204 118, 230 92 C258 65, 274 84, 300 68 L300 140 L0 140 Z" fill={`url(#waveA-${suffix})`} opacity="0.68" />
    </svg>
  );
}

function PointHistoryLineChart({
  dark = false,
  colors = ORIGINAL_ANALYTICS_COLORS,
}: {
  readonly dark?: boolean;
  readonly colors?: AnalyticsColorVariant;
}) {
  const width = 300;
  const height = 156;
  const left = 42;
  const top = 18;
  const chartWidth = 242;
  const chartHeight = 92;
  const months = ["JAN", "MAR", "MAY", "JUL", "SEP", "OCT"];
  const cumulative = [2800, 3600, 5200, 6100, 7600, 9000];
  const exchangeable = [1200, 1800, 2700, 3300, 4100, 5200];
  const max = 10000;
  const axisColor = dark ? "#3a4251" : "#dfe3eb";
  const tickColor = dark ? "#8f98a8" : "#9fa5b0";

  const makePath = (values: readonly number[]) =>
    values
      .map((value, index) => {
        const x = left + (index / (values.length - 1)) * chartWidth;
        const y = top + chartHeight - (value / max) * chartHeight;
        return `${index === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(" ");

  return (
    <div className={`mt-2 rounded-[16px] p-3 ${dark ? "bg-[#151821]" : "bg-white"}`}>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[9px] font-bold">
        <span className={dark ? "text-[#aeb7c6]" : "text-[#747b89]"}>
          縦軸: ポイント数
        </span>
        <span className={dark ? "text-[#aeb7c6]" : "text-[#747b89]"}>
          横軸: 月
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[156px] w-full overflow-visible">
        <defs>
          <linearGradient id={`point-history-total-${colors.id}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor={colors.primary} />
            <stop offset="100%" stopColor={colors.secondary} />
          </linearGradient>
          <linearGradient id={`point-history-exchange-${colors.id}`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor={colors.tertiary} />
            <stop offset="100%" stopColor={colors.quaternary} />
          </linearGradient>
        </defs>
        {[10000, 5000, 0].map((tick) => {
          const y = top + chartHeight - (tick / max) * chartHeight;
          return (
            <g key={tick}>
              <line x1={left} x2={left + chartWidth} y1={y} y2={y} stroke={axisColor} strokeWidth="1" />
              <text x="0" y={y + 3} fill={tickColor} fontSize="9" fontWeight="700">
                {tick.toLocaleString()}
              </text>
            </g>
          );
        })}
        <line x1={left} x2={left} y1={top} y2={top + chartHeight} stroke={axisColor} strokeWidth="1.2" />
        <line x1={left} x2={left + chartWidth} y1={top + chartHeight} y2={top + chartHeight} stroke={axisColor} strokeWidth="1.2" />
        <path d={makePath(cumulative)} fill="none" stroke={`url(#point-history-total-${colors.id})`} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <path d={makePath(exchangeable)} fill="none" stroke={`url(#point-history-exchange-${colors.id})`} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        {cumulative.map((value, index) => {
          const x = left + (index / (cumulative.length - 1)) * chartWidth;
          const y = top + chartHeight - (value / max) * chartHeight;
          return <circle key={`total-${value}`} cx={x} cy={y} r="4" fill={dark ? "#151821" : "#fff"} stroke={colors.primary} strokeWidth="2" />;
        })}
        {months.map((month, index) => (
          <text key={month} x={left + (index / (months.length - 1)) * chartWidth} y={top + chartHeight + 22} fill={tickColor} fontSize="9" fontWeight="700" textAnchor="middle">
            {month}
          </text>
        ))}
        <g transform={`translate(${left}, ${height - 14})`}>
          <circle cx="0" cy="0" r="4" fill={colors.primary} />
          <text x="9" y="3" fill={tickColor} fontSize="9" fontWeight="700">累計ポイント</text>
          <circle cx="104" cy="0" r="4" fill={colors.tertiary} />
          <text x="113" y="3" fill={tickColor} fontSize="9" fontWeight="700">交換可能ポイント</text>
        </g>
      </svg>
    </div>
  );
}

function PillBars({ colors = ORIGINAL_ANALYTICS_COLORS }: { readonly colors?: AnalyticsColorVariant }) {
  const vals = [88, 76, 92, 66, 83, 54, 96, 74, 86, 68, 90];
  return (
    <div className="mt-6 flex items-end justify-between">
      {vals.map((v, i) => (
        <div key={i} className="flex flex-col items-center gap-2">
          <div className="flex h-[72px] w-[16px] items-end overflow-hidden rounded-full border-[3px] bg-white" style={{ borderColor: colors.secondary }}>
            <div
              className="w-full rounded-full"
              style={{ height: `${v}%`, background: `linear-gradient(0deg, ${colors.secondary}, ${colors.primary})` }}
            />
          </div>
          <span className="text-[9px] font-semibold" style={{ color: colors.textAccent }}>{String(i + 1).padStart(2, "0")}</span>
        </div>
      ))}
    </div>
  );
}

function RecentPointRows({
  compact = false,
  dark = false,
  colors = ORIGINAL_ANALYTICS_COLORS,
}: {
  readonly compact?: boolean;
  readonly dark?: boolean;
  readonly colors?: AnalyticsColorVariant;
}) {
  const rows = [
    { label: "稼働ポイント付与", date: "2026/06/06 23:00", value: "+56" },
    { label: "プロモ進捗反映", date: "2026/06/06 17:22", value: "+461" },
    { label: "交換可能ポイント更新", date: "2026/06/05 21:10", value: "+128" },
  ];

  return (
    <div className={compact ? "mt-3 space-y-2.5" : "mt-4 space-y-3"}>
      {rows.map((row, i) => (
        <div key={row.date} className="grid grid-cols-[1fr_auto] items-center gap-3">
          <div className="flex items-center gap-3">
            <span
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[10px] font-semibold text-white"
              style={{ background: i === 1 ? `linear-gradient(135deg,${colors.secondary},${colors.primary})` : `linear-gradient(135deg,${colors.primary},${colors.quaternary})` }}
            >
              {i + 1}
            </span>
            <div>
              <div className="text-[12px] font-semibold leading-tight" style={{ color: dark ? "#dfe7ff" : colors.textAccent }}>{row.label}</div>
              <div className={`mt-1 text-[8px] font-medium ${dark ? "text-[#7f8794]" : "text-[#b7bcc7]"}`}>{row.date}</div>
            </div>
          </div>
          <div className="text-[20px] font-bold" style={{ color: colors.textAccent }}>{row.value}</div>
        </div>
      ))}
    </div>
  );
}

function BalancePanel({
  label,
  delta,
  tone = "cyan",
  dark = false,
  colors = ORIGINAL_ANALYTICS_COLORS,
}: {
  readonly label: string;
  readonly delta: string;
  readonly tone?: "cyan" | "purple" | "pink";
  readonly dark?: boolean;
  readonly colors?: AnalyticsColorVariant;
}) {
  const gradient = {
    cyan: `linear-gradient(135deg,${colors.primary},${colors.quaternary})`,
    purple: `linear-gradient(135deg,${colors.secondary},${colors.primary})`,
    pink: `linear-gradient(135deg,${colors.tertiary},${colors.secondary})`,
  }[tone];

  return (
    <div className={`mt-3 rounded-[22px] p-4 shadow-[0_18px_38px_rgba(50,57,74,0.08)] ${dark ? "bg-[#151821]" : "bg-white"}`}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className={`text-[12px] font-semibold tracking-[0.08em] ${dark ? "text-[#8f98a8]" : "text-[#b5bac4]"}`}>{label}</div>
          <div className="mt-2 text-[50px] font-bold leading-none" style={{ color: colors.textAccent }}>4,517</div>
          <div className={`mt-1 text-[13px] font-medium ${dark ? "text-[#9aa3b3]" : "text-[#a1a8b3]"}`}>現在の保有ポイント</div>
        </div>
        <div className="rounded-[16px] px-3 py-2 text-right text-white" style={{ background: gradient }}>
          <div className="text-[8px] font-bold leading-none opacity-90">本日増加</div>
          <div className="mt-1 text-[14px] font-bold leading-none">{delta} pt</div>
        </div>
      </div>
      <div className={`mt-4 h-3 overflow-hidden rounded-full ${dark ? "bg-[#252a34]" : "bg-[#eef1f5]"}`}>
        <div className="h-full w-[72%] rounded-full" style={{ background: gradient }} />
      </div>
      <div className={`mt-2 flex justify-between text-[9px] font-medium ${dark ? "text-[#818a99]" : "text-[#b5bac4]"}`}>
        <span>交換可能</span>
        <span>目標 6,000pt</span>
      </div>
    </div>
  );
}

function AnalyticsPlayerPreview({
  variant,
  background,
  colors,
}: {
  readonly variant: string;
  readonly background: AnalyticsBackground;
  readonly colors: AnalyticsColorVariant;
}) {
  const dark = background === "dark";

  if (variant === "analytics-kpi") {
    return (
      <div className={`space-y-6 px-1 pb-3 ${dark ? "text-[#eef2f7]" : "text-[#2b2d35]"}`}>
        <section>
          <SectionTitle dark={dark}>ポイント残高</SectionTitle>
          <BalancePanel label="AVAILABLE POINTS" delta="+12.4%" tone="purple" dark={dark} colors={colors} />
        </section>
        <section>
          <SectionTitle dark={dark}>進行中のプロモ</SectionTitle>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <div>
              <div className="text-[26px] font-bold leading-none" style={{ color: colors.textAccent }}>40h</div>
              <div className="mt-2 h-1.5 w-12 rounded-full" style={{ background: colors.secondary }} />
              <p className={`mt-2 text-[8px] font-medium leading-snug ${dark ? "text-[#7f8794]" : "text-[#bec3cd]"}`}>必要稼働時間</p>
            </div>
            <div>
              <div className="text-[26px] font-bold leading-none" style={{ color: colors.textAccent }}>12h</div>
              <div className="mt-2 h-1.5 w-12 rounded-full" style={{ background: colors.tertiary }} />
              <p className={`mt-2 text-[8px] font-medium leading-snug ${dark ? "text-[#7f8794]" : "text-[#bec3cd]"}`}>消化済み</p>
            </div>
            <div>
              <div className="text-[26px] font-bold leading-none" style={{ color: colors.textAccent }}>30%</div>
              <div className="mt-2 h-1.5 w-12 rounded-full" style={{ background: colors.primary }} />
              <p className={`mt-2 text-[8px] font-medium leading-snug ${dark ? "text-[#7f8794]" : "text-[#bec3cd]"}`}>達成率</p>
            </div>
          </div>
          <ChartLabel dark={dark}>月別プロモ消化時間グラフ</ChartLabel>
          <BarChart dark={dark} colors={colors} />
        </section>
        <section>
          <SectionTitle dark={dark}>ポイント履歴</SectionTitle>
          <ChartLabel dark={dark}>累計ポイント・交換可能ポイント推移グラフ</ChartLabel>
          <PointHistoryLineChart dark={dark} colors={colors} />
          <RecentPointRows compact dark={dark} colors={colors} />
        </section>
      </div>
    );
  }

  if (variant === "analytics-flow") {
    return (
      <div className={`space-y-6 px-1 pb-3 ${dark ? "text-[#eef2f7]" : "text-[#292b31]"}`}>
        <section>
          <SectionTitle dark={dark}>ポイント残高</SectionTitle>
          <BalancePanel label="CURRENT POINTS" delta="+678" tone="pink" dark={dark} colors={colors} />
        </section>
        <section>
          <SectionTitle dark={dark}>進行中のプロモ</SectionTitle>
          <ChartLabel dark={dark}>プロモ進捗の波形グラフ</ChartLabel>
          <div className={`relative mt-4 overflow-hidden rounded-[16px] px-2 pt-4 ${dark ? "bg-[#151821]" : "bg-[#f1f1f4]"}`}>
            <div className="absolute left-[68px] top-3 rounded-full bg-white/80 px-2 py-0.5 text-[14px] font-bold text-[#b9bdc6]">40h</div>
            <div className="absolute right-[58px] top-[70px] rounded-full bg-white/80 px-2 py-0.5 text-[14px] font-bold text-[#b9bdc6]">30%</div>
            <AreaWave compact colors={colors} />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div className={`rounded-[14px] p-3 ${dark ? "bg-[#151821]" : "bg-[#f6f6f8]"}`}>
              <div className="text-[22px] font-bold" style={{ color: colors.textAccent }}>12 / 40</div>
              <div className={`text-[9px] font-medium ${dark ? "text-[#7f8794]" : "text-[#a4a8b2]"}`}>消化時間</div>
            </div>
            <div className={`rounded-[14px] p-3 ${dark ? "bg-[#151821]" : "bg-[#f6f6f8]"}`}>
              <div className="text-[22px] font-bold" style={{ color: colors.textAccent }}>4,000pt</div>
              <div className={`text-[9px] font-medium ${dark ? "text-[#7f8794]" : "text-[#a4a8b2]"}`}>ミッション残高</div>
            </div>
          </div>
        </section>
        <section>
          <SectionTitle dark={dark}>ポイント履歴</SectionTitle>
          <RecentPointRows compact dark={dark} colors={colors} />
          <ChartLabel dark={dark}>日別ポイント獲得量グラフ</ChartLabel>
          <PillBars colors={colors} />
        </section>
      </div>
    );
  }

  return (
    <div className={`space-y-6 px-1 pb-3 ${dark ? "text-[#eef2f7]" : "text-[#25272d]"}`}>
      <section>
        <SectionTitle dark={dark}>ポイント残高</SectionTitle>
        <BalancePanel label="CURRENT BALANCE" delta="+448" dark={dark} colors={colors} />
      </section>
      <section>
        <SectionTitle dark={dark}>進行中のプロモ</SectionTitle>
        <ChartLabel dark={dark}>プロモ達成率ゲージ</ChartLabel>
        <div className="mt-4 grid grid-cols-2 gap-10 px-3">
          <RingMetric value="4000" percent={100} accent={colors.primary} label="ポイント条件達成" yAxis="獲得pt" xAxis="日付" yTicks={["4000", "2000", "0"]} xTicks={["6/1", "6/4", "6/7"]} dark={dark} />
          <RingMetric value="12h" percent={30} accent={colors.secondary} label="稼働時間進捗" yAxis="稼働h" xAxis="日付" yTicks={["40h", "20h", "0"]} xTicks={["6/1", "6/4", "6/7"]} dark={dark} />
        </div>
      </section>
      <section>
        <SectionTitle dark={dark}>ポイント履歴</SectionTitle>
        <RecentPointRows dark={dark} colors={colors} />
        <ChartLabel dark={dark}>ポイント付与日カレンダー</ChartLabel>
        <MiniCalendar colors={colors} />
      </section>
    </div>
  );
}

function AdminMetricCard({
  label,
  value,
  sub,
  tone = "cyan",
  dark = false,
  colors = ORIGINAL_ANALYTICS_COLORS,
}: {
  readonly label: string;
  readonly value: string;
  readonly sub: string;
  readonly tone?: "cyan" | "purple" | "pink";
  readonly dark?: boolean;
  readonly colors?: AnalyticsColorVariant;
}) {
  const toneColor = {
    cyan: colors.primary,
    purple: colors.secondary,
    pink: colors.tertiary,
  }[tone];

  return (
    <div className={`rounded-[18px] p-4 shadow-[0_16px_34px_rgba(28,38,54,0.08)] ${dark ? "bg-[#151821]" : "bg-white"}`}>
      <div className={`text-[10px] font-bold tracking-[0.08em] ${dark ? "text-[#8f98a8]" : "text-[#a5abb6]"}`}>{label}</div>
      <div className="mt-2 text-[28px] font-bold leading-none" style={{ color: toneColor }}>{value}</div>
      <div className={`mt-2 text-[9px] font-semibold ${dark ? "text-[#788292]" : "text-[#a7adba]"}`}>{sub}</div>
    </div>
  );
}

function AdminReviewRows({
  dark = false,
  colors = ORIGINAL_ANALYTICS_COLORS,
}: {
  readonly dark?: boolean;
  readonly colors?: AnalyticsColorVariant;
}) {
  const rows = [
    ["taro_poker", "本人確認待ち", "2026/06/08"],
    ["mika_77", "プロモ確認", "2026/06/08"],
    ["ken_table", "付与承認待ち", "2026/06/07"],
  ];

  return (
    <div className={`mt-3 overflow-hidden rounded-[18px] ${dark ? "bg-[#151821]" : "bg-white"}`}>
      {rows.map(([name, status, date], i) => (
        <div key={name} className={`grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 ${i > 0 ? dark ? "border-t border-[#252a34]" : "border-t border-[#edf0f4]" : ""}`}>
          <div>
            <div className={`text-[13px] font-semibold ${dark ? "text-[#e7ebf3]" : ""}`} style={{ color: dark ? undefined : colors.textAccent }}>{name}</div>
            <div className={`mt-1 text-[9px] font-medium ${dark ? "text-[#7f8794]" : "text-[#aeb4c1]"}`}>{date}</div>
          </div>
          <span className="rounded-full px-3 py-1 text-[9px] font-bold text-white" style={{ background: `linear-gradient(90deg, ${colors.primary}, ${colors.secondary})` }}>
            {status}
          </span>
        </div>
      ))}
    </div>
  );
}

function AnalyticsAdminPreview({
  variant,
  background,
  colors,
}: {
  readonly variant: string;
  readonly background: AnalyticsBackground;
  readonly colors: AnalyticsColorVariant;
}) {
  const dark = background === "dark";
  const isFlow = variant === "analytics-flow";
  const isKpi = variant === "analytics-kpi";

  return (
    <div className={`space-y-6 px-1 pb-3 ${dark ? "text-[#eef2f7]" : "text-[#2b2d35]"}`}>
      <section>
        <div className="flex items-end justify-between gap-3">
          <div>
            <SectionTitle dark={dark}>管理者ダッシュボード</SectionTitle>
            <div className={`mt-1 text-[11px] font-medium ${dark ? "text-[#8f98a8]" : "text-[#a5abb6]"}`}>承認・付与・プロモ進捗を集計</div>
          </div>
          <span className="rounded-full px-3 py-1 text-[10px] font-bold text-white" style={{ background: `linear-gradient(90deg, ${colors.primary}, ${colors.secondary})` }}>LIVE</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <AdminMetricCard label="承認待ち" value="12" sub="本日 +3件" tone={isFlow ? "pink" : "cyan"} dark={dark} colors={colors} />
          <AdminMetricCard label="付与ポイント" value="18.4k" sub="今月合計" tone={isKpi ? "purple" : "pink"} dark={dark} colors={colors} />
        </div>
      </section>

      <section>
        <SectionTitle dark={dark}>ポイント付与状況</SectionTitle>
        <ChartLabel dark={dark}>{isKpi ? "月別ポイント付与グラフ" : "日別承認・付与推移グラフ"}</ChartLabel>
        {isFlow ? (
          <div className={`overflow-hidden rounded-[18px] px-2 pt-3 ${dark ? "bg-[#151821]" : "bg-[#f1f1f4]"}`}>
            <AreaWave compact colors={colors} />
          </div>
        ) : (
          <BarChart dark={dark} colors={colors} />
        )}
      </section>

      <section>
        <SectionTitle dark={dark}>確認タスク</SectionTitle>
        <AdminReviewRows dark={dark} colors={colors} />
      </section>

      <section>
        <SectionTitle dark={dark}>プロモ管理</SectionTitle>
        <div className={`mt-3 rounded-[18px] p-4 ${dark ? "bg-[#151821]" : "bg-white"}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className={`text-[15px] font-bold ${dark ? "text-[#eef2f7]" : ""}`} style={{ color: dark ? undefined : colors.textAccent }}>40時間プロモ</div>
              <div className={`mt-1 text-[9px] font-semibold leading-relaxed ${dark ? "text-[#7f8794]" : "text-[#aeb4c1]"}`}>
                プレイヤーが必要稼働時間をどこまで消化したかを管理
              </div>
            </div>
            <span className="shrink-0 rounded-full px-3 py-1 text-[10px] font-bold text-white" style={{ background: `linear-gradient(90deg, ${colors.primary}, ${colors.secondary})` }}>進行中</span>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3">
            <div>
              <div className="text-[24px] font-bold leading-none" style={{ color: colors.secondary }}>40h</div>
              <div className={`mt-2 text-[9px] font-bold ${dark ? "text-[#a6afbf]" : "text-[#7d8494]"}`}>必要稼働時間</div>
              <div className={`mt-1 text-[8px] font-medium ${dark ? "text-[#747d8d]" : "text-[#b0b6c2]"}`}>達成条件</div>
            </div>
            <div>
              <div className="text-[24px] font-bold leading-none" style={{ color: colors.primary }}>12h</div>
              <div className={`mt-2 text-[9px] font-bold ${dark ? "text-[#a6afbf]" : "text-[#7d8494]"}`}>消化済み時間</div>
              <div className={`mt-1 text-[8px] font-medium ${dark ? "text-[#747d8d]" : "text-[#b0b6c2]"}`}>現在の実績</div>
            </div>
            <div>
              <div className="text-[24px] font-bold leading-none" style={{ color: colors.tertiary }}>28h</div>
              <div className={`mt-2 text-[9px] font-bold ${dark ? "text-[#a6afbf]" : "text-[#7d8494]"}`}>残り必要時間</div>
              <div className={`mt-1 text-[8px] font-medium ${dark ? "text-[#747d8d]" : "text-[#b0b6c2]"}`}>40h - 12h</div>
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {[
              ["必要稼働時間", "40h / 40h", "100%", colors.secondary],
              ["消化済み時間", "12h / 40h", "30%", colors.primary],
              ["残り必要時間", "28h / 40h", "70%", colors.tertiary],
            ].map(([label, value, width, color]) => (
              <div key={label}>
                <div className={`mb-1.5 flex justify-between text-[9px] font-bold ${dark ? "text-[#a6afbf]" : "text-[#7d8494]"}`}>
                  <span>{label}</span>
                  <span>{value}</span>
                </div>
                <div className={`h-2.5 overflow-hidden rounded-full ${dark ? "bg-[#252a34]" : "bg-[#eef1f5]"}`}>
                  <div className="h-full rounded-full" style={{ width, background: color }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

export default function DesignSelectorPage() {
  return <DesignSelectorContent />;
}
