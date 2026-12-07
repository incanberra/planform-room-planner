"use client";

import { computeDiningChairs, defaultDiningChairCount, isDiningTable, isFloorLayer } from "./geometry.mjs";

export type LohalsSizeOption = {
  id: string;
  label: string;
  shortLabel: string;
  width: number;
  depth: number;
  areaM2: number;
  color: string;
  layer: "floor";
  category: "Rugs";
  rugFamily: "ikea-lohals";
  source: string;
  dimensionBasis: string;
};

export const LOHALS_RUG_SIZES: LohalsSizeOption[] = [
  {
    id: "lohals-80x150",
    label: "IKEA LOHALS rug · 80 × 150 cm",
    shortLabel: "80 × 150",
    width: 1500,
    depth: 800,
    areaM2: 1.2,
    color: "#d8c5a8",
    layer: "floor",
    category: "Rugs",
    rugFamily: "ikea-lohals",
    source: "https://www.ikea.com/au/en/p/lohals-rug-flatwoven-natural-20277394/",
    dimensionBasis: "Product dimensions",
  },
  {
    id: "lohals-133x195",
    label: "IKEA LOHALS rug · 133 × 195 cm",
    shortLabel: "133 × 195",
    width: 1950,
    depth: 1330,
    areaM2: 2.59,
    color: "#d8c5a8",
    layer: "floor",
    category: "Rugs",
    rugFamily: "ikea-lohals",
    source: "https://www.ikea.com/au/en/p/lohals-rug-flatwoven-natural-70277392/",
    dimensionBasis: "Product dimensions",
  },
  {
    id: "lohals-160x230",
    label: "IKEA LOHALS rug · 160 × 230 cm",
    shortLabel: "160 × 230",
    width: 2300,
    depth: 1600,
    areaM2: 3.68,
    color: "#d8c5a8",
    layer: "floor",
    category: "Rugs",
    rugFamily: "ikea-lohals",
    source: "https://www.ikea.com/au/en/p/lohals-rug-flatwoven-natural-20277394/",
    dimensionBasis: "Product dimensions",
  },
  {
    id: "lohals-200x300",
    label: "IKEA LOHALS rug · 200 × 300 cm",
    shortLabel: "200 × 300",
    width: 3000,
    depth: 2000,
    areaM2: 6.0,
    color: "#d8c5a8",
    layer: "floor",
    category: "Rugs",
    rugFamily: "ikea-lohals",
    source: "https://www.ikea.com/au/en/p/lohals-rug-flatwoven-natural-60307282/",
    dimensionBasis: "Product dimensions",
  },
];

export function RugPatternDefs() {
  return (
    <pattern id="lohalsJuteWeave" width="140" height="140" patternUnits="userSpaceOnUse">
      <rect width="140" height="140" fill="#d9c8ae" fillOpacity="0.35" />
      <path
        d="M 0 35 H 140 M 0 105 H 140 M 35 0 V 140 M 105 0 V 140"
        stroke="#b59d7a"
        strokeWidth="8"
        strokeOpacity="0.45"
      />
      <path
        d="M 0 70 H 140 M 70 0 V 140"
        stroke="#efe5d3"
        strokeWidth="6"
        strokeOpacity="0.55"
      />
    </pattern>
  );
}

type PlanArtItem = {
  id: string;
  label: string;
  category: string;
  width: number;
  depth: number;
  color: string;
  rotation: number;
  layer?: "floor" | "furniture";
  rugFamily?: string;
  locked?: boolean;
  diningChairs?: boolean;
  chairCount?: number;
  chairStance?: "tucked" | "pulled";
};

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

function inferKind(item: PlanArtItem) {
  if (isFloorLayer(item)) return "rug";
  const text = `${item.id} ${item.label} ${item.category}`.toLowerCase();
  if (text.includes("island")) return "island";
  if (text.includes("sofa") || text.includes("lounge") || text.includes("loveseat")) return "sofa";
  if (text.includes("chair") || text.includes("armchair")) return "chair";
  if (text.includes("ottoman")) return "ottoman";
  if (text.includes("desk")) return "desk";
  if (text.includes("dining") || text.includes("meeting") || text.includes("coffee") || text.includes("table")) return "table";
  if (text.includes("sideboard") || text.includes("buffet") || text.includes("tv") || text.includes("billy") || text.includes("bookcase") || text.includes("filing") || text.includes("storage")) return "storage";
  return "generic";
}

export function FurniturePlanArt({ item, showDiningChairs = true }: { item: PlanArtItem; showDiningChairs?: boolean }) {
  const w = Math.max(50, item.width);
  const d = Math.max(50, item.depth);
  const halfW = w / 2;
  const halfD = d / 2;
  const kind = inferKind(item);
  const normalizedRot = ((item.rotation % 360) + 360) % 360;
  const flipText = normalizedRot > 90 && normalizedRot < 270;

  if (kind === "rug") {
    const inset = clamp(Math.min(w, d) * 0.045, 30, 75);
    const hemOffset = clamp(w * 0.025, 22, 48);
    const areaM2 = ((w * d) / 1_000_000).toFixed(2);
    const cornerFont = clamp(Math.min(w * 0.055, d * 0.11, 120), 62, 120);
    const subFont = clamp(cornerFont * 0.78, 50, 92);
    const cornerX = -halfW + inset + 35;
    const cornerY = halfD - inset - 28;
    const textTransform = flipText
      ? `rotate(180 ${cornerX + 260} ${cornerY - cornerFont * 0.6})`
      : undefined;

    return (
      <>
        <rect
          className="selection-ring"
          x={-halfW - 45}
          y={-halfD - 45}
          width={w + 90}
          height={d + 90}
          rx={36}
        />
        <rect
          className="furniture-body rug-body"
          x={-halfW}
          y={-halfD}
          width={w}
          height={d}
          rx={18}
          fill={item.color}
          fillOpacity={0.78}
        />
        <rect
          x={-halfW}
          y={-halfD}
          width={w}
          height={d}
          rx={18}
          fill="url(#lohalsJuteWeave)"
          pointerEvents="none"
        />
        <rect
          x={-halfW + inset}
          y={-halfD + inset}
          width={Math.max(10, w - inset * 2)}
          height={Math.max(10, d - inset * 2)}
          rx={8}
          fill="none"
          stroke="#8a7252"
          strokeWidth={14}
          strokeDasharray="48 28"
          strokeOpacity={0.65}
          pointerEvents="none"
        />
        <line
          x1={-halfW + hemOffset}
          y1={-halfD + 16}
          x2={-halfW + hemOffset}
          y2={halfD - 16}
          stroke="#7e6648"
          strokeWidth={18}
          strokeOpacity={0.55}
          pointerEvents="none"
        />
        <line
          x1={halfW - hemOffset}
          y1={-halfD + 16}
          x2={halfW - hemOffset}
          y2={halfD - 16}
          stroke="#7e6648"
          strokeWidth={18}
          strokeOpacity={0.55}
          pointerEvents="none"
        />
        <g transform={textTransform} pointerEvents="none">
          <text
            className="rug-label"
            x={cornerX}
            y={cornerY - subFont - 16}
            fontSize={cornerFont}
            textAnchor="start"
          >
            {item.label}
          </text>
          <text
            className="rug-size"
            x={cornerX}
            y={cornerY}
            fontSize={subFont}
            textAnchor="start"
          >
            {Math.round(w / 10)} × {Math.round(d / 10)} cm · {areaM2} m²
          </text>
        </g>
      </>
    );
  }

  const radius = kind === "table" || kind === "island" ? Math.min(70, d / 9) : Math.min(95, d / 7);
  const labelFontSize = clamp(
    Math.min((w * 0.84) / Math.max(item.label.length * 0.56, 4), d * 0.28, 150),
    52,
    150,
  );
  const sizeFontSize = clamp(Math.min(labelFontSize * 0.66, d * 0.19, 92), 40, 92);
  const compactSingleLine = d < 360;
  const sizeY = Math.min(halfD - 55, labelFontSize * 0.98);

  const chairs =
    showDiningChairs && isDiningTable(item) && item.diningChairs !== false
      ? computeDiningChairs(
          w,
          d,
          item.chairCount ?? defaultDiningChairCount(w, d),
          item.chairStance ?? "tucked",
        )
      : [];

  return (
    <>
      {chairs.length > 0 && (
        <g className="dining-chairs" pointerEvents="none">
          {chairs.map((chair, idx) => (
            <g key={idx} transform={`translate(${chair.cx} ${chair.cy}) rotate(${chair.angle})`}>
              <rect
                x={-chair.width / 2}
                y={-chair.depth / 2 + 55}
                width={chair.width}
                height={chair.depth - 55}
                rx={75}
                className="dining-chair-seat"
              />
              <path
                d={`M ${-chair.width / 2 + 24} ${-chair.depth / 2 + 95} Q 0 ${-chair.depth / 2 + 8} ${chair.width / 2 - 24} ${-chair.depth / 2 + 95}`}
                className="dining-chair-back"
              />
            </g>
          ))}
        </g>
      )}
      <rect
        className="selection-ring"
        x={-halfW - 45}
        y={-halfD - 45}
        width={w + 90}
        height={d + 90}
        rx={60}
      />
      <rect
        className="furniture-body"
        x={-halfW}
        y={-halfD}
        width={w}
        height={d}
        rx={radius}
        fill={item.color}
      />

      {kind === "sofa" && (
        <g pointerEvents="none" stroke="#2f3531" strokeOpacity={0.34} fill="none">
          {(() => {
            const backDepth = clamp(d * 0.22, 130, 230);
            const armWidth = clamp(w * 0.08, 100, 180);
            const cushions = w >= 2100 ? 3 : 2;
            const innerW = w - armWidth * 2;
            return (
              <>
                <rect x={-halfW + 16} y={-halfD + 16} width={w - 32} height={backDepth} rx={36} strokeWidth={14} fill="#00000010" />
                <rect x={-halfW + 16} y={-halfD + backDepth} width={armWidth} height={d - backDepth - 24} rx={26} strokeWidth={13} fill="#0000000a" />
                <rect x={halfW - armWidth - 16} y={-halfD + backDepth} width={armWidth} height={d - backDepth - 24} rx={26} strokeWidth={13} fill="#0000000a" />
                {Array.from({ length: cushions - 1 }, (_, i) => {
                  const seamX = -halfW + armWidth + (innerW * (i + 1)) / cushions;
                  return (
                    <line
                      key={i}
                      x1={seamX}
                      y1={-halfD + backDepth + 16}
                      x2={seamX}
                      y2={halfD - 22}
                      strokeWidth={12}
                      strokeDasharray="34 24"
                    />
                  );
                })}
              </>
            );
          })()}
        </g>
      )}

      {kind === "chair" && (
        <g pointerEvents="none" stroke="#2f3531" strokeOpacity={0.38} fill="none">
          <path
            d={`M ${-halfW + 45} ${-halfD + 55} Q 0 ${-halfD + 16} ${halfW - 45} ${-halfD + 55}`}
            strokeWidth={24}
            strokeLinecap="round"
          />
          <rect
            x={-halfW + 55}
            y={-halfD + 95}
            width={Math.max(40, w - 110)}
            height={Math.max(40, d - 150)}
            rx={32}
            strokeWidth={12}
          />
        </g>
      )}

      {kind === "table" && (
        <g pointerEvents="none" stroke="#2f3531" strokeOpacity={0.28} fill="none">
          <rect
            x={-halfW + 52}
            y={-halfD + 52}
            width={Math.max(40, w - 104)}
            height={Math.max(40, d - 104)}
            rx={Math.max(12, radius - 22)}
            strokeWidth={12}
          />
        </g>
      )}

      {kind === "island" && (
        <g pointerEvents="none" stroke="#2f3531" strokeOpacity={0.34} fill="none">
          <line
            x1={-halfW + 40}
            y1={halfD - Math.min(220, d * 0.25)}
            x2={halfW - 40}
            y2={halfD - Math.min(220, d * 0.25)}
            strokeWidth={14}
            strokeDasharray="48 26"
          />
        </g>
      )}

      {kind === "storage" && (
        <g pointerEvents="none" stroke="#2f3531" strokeOpacity={0.36} fill="none">
          <line
            x1={-halfW + 30}
            y1={halfD - Math.min(65, d * 0.18)}
            x2={halfW - 30}
            y2={halfD - Math.min(65, d * 0.18)}
            strokeWidth={14}
          />
        </g>
      )}

      {kind === "desk" && (
        <g pointerEvents="none" stroke="#2f3531" strokeOpacity={0.34} fill="none">
          <line
            x1={-halfW + 45}
            y1={-halfD + 70}
            x2={halfW - 45}
            y2={-halfD + 70}
            strokeWidth={12}
            strokeDasharray="40 24"
          />
          <circle cx={0} cy={-halfD + 115} r={26} strokeWidth={12} />
        </g>
      )}

      <g transform={flipText ? "rotate(180)" : undefined} pointerEvents="none">
        <text
          className="furniture-label"
          textAnchor="middle"
          dominantBaseline="middle"
          fontSize={labelFontSize}
          y={compactSingleLine ? 0 : -sizeFontSize * 0.35}
        >
          {item.label}
        </text>
        {!compactSingleLine && (
          <text
            className="furniture-size"
            textAnchor="middle"
            fontSize={sizeFontSize}
            y={sizeY}
          >
            {Math.round(w)} × {Math.round(d)}
          </text>
        )}
      </g>
    </>
  );
}
