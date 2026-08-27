"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type FurnitureTemplate = {
  id: string;
  label: string;
  category: string;
  width: number;
  depth: number;
  color: string;
};

type FurnitureItem = FurnitureTemplate & {
  instanceId: string;
  x: number;
  y: number;
  rotation: number;
};

type SavedLayout = {
  id: string;
  name: string;
  updatedAt: string;
  planWidth: number;
  calibrationLocked: boolean;
  items: FurnitureItem[];
};

type NormalizedPoint = { x: number; y: number };

const PLAN_RATIO = 466 / 525;
// The supplied drawing resolves to ~39.3 mm per source pixel from its printed dimensions.
const DEFAULT_PLAN_WIDTH = 20650;
const RETIRED_TEMPLATE_IDS = new Set(["sofa-3", "armchair", "queen"]);
const DEFAULT_TEMPLATES: FurnitureTemplate[] = [
  { id: "dining-6", label: "Dining table · 6", category: "Tables", width: 1800, depth: 900, color: "#8caf99" },
  { id: "coffee", label: "Coffee table", category: "Tables", width: 1200, depth: 600, color: "#b89a7f" },
  { id: "sideboard", label: "Sideboard", category: "Storage", width: 1600, depth: 450, color: "#9b8fb8" },
  { id: "dining-2200", label: "Dining table", category: "Tables", width: 2200, depth: 850, color: "#769b83" },
  { id: "lounge-2500", label: "Lounge", category: "Seating", width: 2500, depth: 1000, color: "#c77d5f" },
  { id: "island-2500", label: "Island bench", category: "Tables", width: 2500, depth: 950, color: "#7f8e8a" },
];

const DEFAULT_ITEMS: FurnitureItem[] = [
  { ...DEFAULT_TEMPLATES[0], instanceId: "demo-table", x: 10850, y: 8650, rotation: 0 },
];

const mm = (value: number) => `${Math.round(value).toLocaleString()} mm`;
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
const now = () => new Date().toISOString();

const createDefaultLayout = (): SavedLayout => ({
  id: "layout-default",
  name: "Living + dining study",
  updatedAt: now(),
  planWidth: DEFAULT_PLAN_WIDTH,
  calibrationLocked: true,
  items: DEFAULT_ITEMS,
});

function mergeTemplateLibrary(saved: FurnitureTemplate[] = []) {
  const defaultIds = new Set(DEFAULT_TEMPLATES.map((template) => template.id));
  const custom = new Map<string, FurnitureTemplate>();
  saved.forEach((template) => {
    if (!defaultIds.has(template.id) && !RETIRED_TEMPLATE_IDS.has(template.id) && !custom.has(template.id)) custom.set(template.id, template);
  });
  return [...DEFAULT_TEMPLATES, ...custom.values()];
}

const removeRetiredItems = (items: FurnitureItem[] = []) => items.filter((item) => !RETIRED_TEMPLATE_IDS.has(item.id));

function rotatedBounds(item: FurnitureItem) {
  const radians = (item.rotation * Math.PI) / 180;
  const width = Math.abs(item.width * Math.cos(radians)) + Math.abs(item.depth * Math.sin(radians));
  const height = Math.abs(item.width * Math.sin(radians)) + Math.abs(item.depth * Math.cos(radians));
  return { left: item.x - width / 2, right: item.x + width / 2, top: item.y - height / 2, bottom: item.y + height / 2 };
}

function fieldsFromTemplate(template?: FurnitureTemplate) {
  return {
    label: template?.label ?? "",
    category: template?.category ?? "Other",
    width: template?.width ?? 1200,
    depth: template?.depth ?? 600,
    color: template?.color ?? "#c98768",
  };
}

export default function Home() {
  const [templates, setTemplates] = useState<FurnitureTemplate[]>(DEFAULT_TEMPLATES);
  const [items, setItems] = useState<FurnitureItem[]>(DEFAULT_ITEMS);
  const [layouts, setLayouts] = useState<SavedLayout[]>([createDefaultLayout()]);
  const [activeLayoutId, setActiveLayoutId] = useState("layout-default");
  const [selectedId, setSelectedId] = useState<string | null>("demo-table");
  const [projectName, setProjectName] = useState("Living + dining study");
  const [planWidth, setPlanWidth] = useState(DEFAULT_PLAN_WIDTH);
  const [planWidthDraft, setPlanWidthDraft] = useState(String(DEFAULT_PLAN_WIDTH));
  const [calibrationLocked, setCalibrationLocked] = useState(true);
  const [isCalibrating, setIsCalibrating] = useState(false);
  const [calibrationPoints, setCalibrationPoints] = useState<NormalizedPoint[]>([]);
  const [calibrationDistance, setCalibrationDistance] = useState("2000");
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [measurementPoints, setMeasurementPoints] = useState<NormalizedPoint[]>([]);
  const [zoom, setZoom] = useState(1);
  const [snap, setSnap] = useState(50);
  const [showGrid, setShowGrid] = useState(true);
  const [showPlan, setShowPlan] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [form, setForm] = useState(fieldsFromTemplate());
  const [saveState, setSaveState] = useState("Saved locally");
  const [hydrated, setHydrated] = useState(false);
  const [drag, setDrag] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const planHeight = planWidth * PLAN_RATIO;
  const selected = items.find((item) => item.instanceId === selectedId) ?? null;
  const scaleNeedsCheck = !calibrationLocked || Math.abs(planWidth - DEFAULT_PLAN_WIDTH) / DEFAULT_PLAN_WIDTH > 0.15;
  const measurementDistance = measurementPoints.length === 2
    ? Math.hypot(measurementPoints[1].x - measurementPoints[0].x, measurementPoints[1].y - measurementPoints[0].y) * planWidth
    : null;

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const storedLibrary = localStorage.getItem("planform-library-v1");
        if (storedLibrary) {
          const parsed = JSON.parse(storedLibrary);
          const savedLayouts = (Array.isArray(parsed.layouts) && parsed.layouts.length
            ? parsed.layouts as SavedLayout[]
            : [createDefaultLayout()]).map((layout) => ({ ...layout, items: removeRetiredItems(layout.items) }));
          const nextTemplates = mergeTemplateLibrary(Array.isArray(parsed.templates) ? parsed.templates : []);
          const nextActiveId = savedLayouts.some((layout) => layout.id === parsed.activeLayoutId)
            ? parsed.activeLayoutId
            : savedLayouts[0].id;
          const active = savedLayouts.find((layout) => layout.id === nextActiveId) ?? savedLayouts[0];
          setTemplates(nextTemplates);
          setLayouts(savedLayouts);
          setActiveLayoutId(nextActiveId);
          setItems(active.items);
          setProjectName(active.name);
          setPlanWidth(active.planWidth);
          setPlanWidthDraft(String(Math.round(active.planWidth)));
          setCalibrationLocked(active.calibrationLocked ?? false);
        } else {
          const legacy = localStorage.getItem("planform-state-v2");
          if (legacy) {
            const parsed = JSON.parse(legacy);
            const legacyWidth = typeof parsed.planWidth === "number" ? parsed.planWidth : DEFAULT_PLAN_WIDTH;
            const migrated: SavedLayout = {
              id: "layout-migrated",
              name: typeof parsed.projectName === "string" ? parsed.projectName : "Living + dining study",
              updatedAt: now(),
              planWidth: legacyWidth,
              calibrationLocked: false,
              items: Array.isArray(parsed.items) ? removeRetiredItems(parsed.items) : DEFAULT_ITEMS,
            };
            setTemplates(mergeTemplateLibrary(Array.isArray(parsed.templates) ? parsed.templates : []));
            setLayouts([migrated]);
            setActiveLayoutId(migrated.id);
            setItems(migrated.items);
            setProjectName(migrated.name);
            setPlanWidth(migrated.planWidth);
            setPlanWidthDraft(String(Math.round(migrated.planWidth)));
            setCalibrationLocked(false);
          }
        }
      } catch {
        // Keep the useful starter layout if browser storage cannot be read.
      }
      setHydrated(true);
    });
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      setLayouts((current) => {
        const snapshot: SavedLayout = { id: activeLayoutId, name: projectName, updatedAt: now(), planWidth, calibrationLocked, items };
        const next = current.some((layout) => layout.id === activeLayoutId)
          ? current.map((layout) => layout.id === activeLayoutId ? snapshot : layout)
          : [...current, snapshot];
        localStorage.setItem("planform-library-v1", JSON.stringify({ version: 1, templates, layouts: next, activeLayoutId }));
        setSaveState("Saved locally");
        return next;
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [templates, items, projectName, planWidth, calibrationLocked, activeLayoutId, hydrated]);

  const saveNow = () => {
    setLayouts((current) => {
      const snapshot: SavedLayout = { id: activeLayoutId, name: projectName, updatedAt: now(), planWidth, calibrationLocked, items };
      const next = current.some((layout) => layout.id === activeLayoutId)
        ? current.map((layout) => layout.id === activeLayoutId ? snapshot : layout)
        : [...current, snapshot];
      localStorage.setItem("planform-library-v1", JSON.stringify({ version: 1, templates, layouts: next, activeLayoutId }));
      return next;
    });
    setSaveState("Saved just now");
  };

  const rescalePlan = useCallback((nextWidth: number, lockScale = true) => {
    if (!Number.isFinite(nextWidth) || nextWidth < 1000 || nextWidth > 100000) return false;
    const ratio = nextWidth / planWidth;
    setItems((current) => current.map((item) => ({ ...item, x: item.x * ratio, y: item.y * ratio })));
    setPlanWidth(nextWidth);
    setPlanWidthDraft(String(Math.round(nextWidth)));
    setCalibrationLocked(lockScale);
    setSaveState("Scale updated");
    return true;
  }, [planWidth]);

  const applyManualPlanWidth = () => {
    const nextWidth = Number(planWidthDraft);
    if (!rescalePlan(nextWidth)) setPlanWidthDraft(String(Math.round(planWidth)));
  };

  const startCalibration = () => {
    setIsMeasuring(false);
    setMeasurementPoints([]);
    setIsCalibrating(true);
    setCalibrationPoints([]);
    setSelectedId(null);
  };

  const cancelCalibration = () => {
    setIsCalibrating(false);
    setCalibrationPoints([]);
  };

  const toggleMeasurement = () => {
    if (isMeasuring) {
      setIsMeasuring(false);
      setMeasurementPoints([]);
      return;
    }
    cancelCalibration();
    setIsMeasuring(true);
    setMeasurementPoints([]);
    setSelectedId(null);
  };

  const applyCalibration = () => {
    if (calibrationPoints.length !== 2) return;
    const [a, b] = calibrationPoints;
    const normalizedDistance = Math.hypot(b.x - a.x, b.y - a.y);
    const knownDistance = Number(calibrationDistance);
    if (normalizedDistance <= 0 || knownDistance < 50) return;
    const nextWidth = knownDistance / normalizedDistance;
    if (rescalePlan(nextWidth)) cancelCalibration();
  };

  const currentLayoutSnapshot = (): SavedLayout => ({
    id: activeLayoutId,
    name: projectName,
    updatedAt: now(),
    planWidth,
    calibrationLocked,
    items,
  });

  const layoutsWithCurrentSaved = () => {
    const snapshot = currentLayoutSnapshot();
    return layouts.some((layout) => layout.id === activeLayoutId)
      ? layouts.map((layout) => layout.id === activeLayoutId ? snapshot : layout)
      : [...layouts, snapshot];
  };

  const loadLayout = (layout: SavedLayout, nextLayouts = layouts) => {
    setLayouts(nextLayouts);
    setActiveLayoutId(layout.id);
    setProjectName(layout.name);
    setItems(removeRetiredItems(layout.items));
    setPlanWidth(layout.planWidth);
    setPlanWidthDraft(String(Math.round(layout.planWidth)));
    setCalibrationLocked(layout.calibrationLocked ?? false);
    setSelectedId(null);
    cancelCalibration();
    setIsMeasuring(false);
    setMeasurementPoints([]);
    setSaveState("Layout opened");
  };

  const switchLayout = (layoutId: string) => {
    const nextLayouts = layoutsWithCurrentSaved();
    const target = nextLayouts.find((layout) => layout.id === layoutId);
    if (target) loadLayout(target, nextLayouts);
  };

  const createBlankLayout = () => {
    const nextLayouts = layoutsWithCurrentSaved();
    const layout: SavedLayout = {
      id: uid(),
      name: `Untitled layout ${nextLayouts.length + 1}`,
      updatedAt: now(),
      planWidth,
      calibrationLocked,
      items: [],
    };
    loadLayout(layout, [...nextLayouts, layout]);
  };

  const duplicateLayout = () => {
    const nextLayouts = layoutsWithCurrentSaved();
    const layout: SavedLayout = {
      ...currentLayoutSnapshot(),
      id: uid(),
      name: `${projectName} copy`,
      updatedAt: now(),
      items: items.map((item) => ({ ...item, instanceId: uid() })),
    };
    loadLayout(layout, [...nextLayouts, layout]);
  };

  const exportBackup = () => {
    const nextLayouts = layoutsWithCurrentSaved();
    const blob = new Blob([JSON.stringify({ version: 1, exportedAt: now(), templates, layouts: nextLayouts }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `planform-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setSaveState("Backup exported");
  };

  const importBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.layouts) || !parsed.layouts.length) throw new Error("No layouts");
      const importedLayouts: SavedLayout[] = parsed.layouts.map((layout: SavedLayout) => ({
        ...layout,
        id: uid(),
        name: `${layout.name || "Imported layout"} · imported`,
        updatedAt: now(),
        calibrationLocked: layout.calibrationLocked ?? false,
        items: Array.isArray(layout.items) ? removeRetiredItems(layout.items).map((item) => ({ ...item, instanceId: uid() })) : [],
      }));
      const nextLayouts = [...layoutsWithCurrentSaved(), ...importedLayouts];
      setTemplates(mergeTemplateLibrary([...(Array.isArray(parsed.templates) ? parsed.templates : []), ...templates]));
      loadLayout(importedLayouts[0], nextLayouts);
      setSaveState(`${importedLayouts.length} layout${importedLayouts.length === 1 ? "" : "s"} imported`);
    } catch {
      setSaveState("Import failed · choose a Planform backup");
    }
  };

  const addItem = (template: FurnitureTemplate) => {
    const instance: FurnitureItem = {
      ...template,
      instanceId: uid(),
      x: Math.round(planWidth * 0.48),
      y: Math.round(planHeight * 0.56),
      rotation: 0,
    };
    setItems((current) => [...current, instance]);
    setSelectedId(instance.instanceId);
  };

  const updateSelected = useCallback((changes: Partial<FurnitureItem>) => {
    if (!selectedId) return;
    setItems((current) => current.map((item) => item.instanceId === selectedId ? { ...item, ...changes } : item));
  }, [selectedId]);

  const duplicateSelected = () => {
    if (!selected) return;
    const copy = { ...selected, instanceId: uid(), label: `${selected.label} copy`, x: selected.x + 250, y: selected.y + 250 };
    setItems((current) => [...current, copy]);
    setSelectedId(copy.instanceId);
  };

  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    setItems((current) => current.filter((item) => item.instanceId !== selectedId));
    setSelectedId(null);
  }, [selectedId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.matches("input, textarea, select")) return;
      if ((event.key === "Delete" || event.key === "Backspace") && selectedId) {
        event.preventDefault();
        deleteSelected();
      }
      if (event.key.toLowerCase() === "r" && selectedId) updateSelected({ rotation: ((selected?.rotation ?? 0) + 15) % 360 });
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key) && selected) {
        event.preventDefault();
        const step = event.shiftKey ? 100 : snap;
        updateSelected({
          x: selected.x + (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0),
          y: selected.y + (event.key === "ArrowDown" ? step : event.key === "ArrowUp" ? -step : 0),
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleteSelected, selected, selectedId, snap, updateSelected]);

  const pointFromEvent = (event: React.PointerEvent<SVGSVGElement | SVGGElement>) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const point = svg.createSVGPoint();
    point.x = event.clientX;
    point.y = event.clientY;
    return point.matrixTransform(svg.getScreenCTM()?.inverse());
  };

  const handleCanvasPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!isCalibrating && !isMeasuring) {
      setSelectedId(null);
      return;
    }
    const point = pointFromEvent(event);
    const normalized = {
      x: clamp(point.x / planWidth, 0, 1),
      y: clamp(point.y / planWidth, 0, PLAN_RATIO),
    };
    if (isCalibrating) setCalibrationPoints((current) => current.length >= 2 ? [normalized] : [...current, normalized]);
    if (isMeasuring) setMeasurementPoints((current) => current.length >= 2 ? [normalized] : [...current, normalized]);
  };

  const beginDrag = (event: React.PointerEvent<SVGGElement>, item: FurnitureItem) => {
    if (isCalibrating || isMeasuring) return;
    event.stopPropagation();
    const point = pointFromEvent(event);
    setSelectedId(item.instanceId);
    setDrag({ id: item.instanceId, offsetX: point.x - item.x, offsetY: point.y - item.y });
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const point = pointFromEvent(event);
    setItems((current) => current.map((item) => {
      if (item.instanceId !== drag.id) return item;
      const bounds = rotatedBounds(item);
      const halfWidth = (bounds.right - bounds.left) / 2;
      const halfHeight = (bounds.bottom - bounds.top) / 2;
      const rawX = point.x - drag.offsetX;
      const rawY = point.y - drag.offsetY;
      return {
        ...item,
        x: clamp(Math.round(rawX / snap) * snap, halfWidth, planWidth - halfWidth),
        y: clamp(Math.round(rawY / snap) * snap, halfHeight, planHeight - halfHeight),
      };
    }));
  };

  const collidingIds = useMemo(() => {
    const ids = new Set<string>();
    for (let i = 0; i < items.length; i += 1) {
      const a = rotatedBounds(items[i]);
      for (let j = i + 1; j < items.length; j += 1) {
        const b = rotatedBounds(items[j]);
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) {
          ids.add(items[i].instanceId);
          ids.add(items[j].instanceId);
        }
      }
    }
    return ids;
  }, [items]);

  const createTemplate = (event: React.FormEvent) => {
    event.preventDefault();
    const template: FurnitureTemplate = {
      id: uid(),
      label: form.label.trim() || "Untitled furniture",
      category: form.category,
      width: Math.max(50, Number(form.width)),
      depth: Math.max(50, Number(form.depth)),
      color: form.color,
    };
    setTemplates((current) => [...current, template]);
    addItem(template);
    setForm(fieldsFromTemplate());
    setIsCreating(false);
  };

  const exportPdf = async () => {
    setSaveState("Preparing PDF…");
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageWidth = 297;
    const pageHeight = 210;
    const margin = 12;
    const titleY = 13;
    const drawingY = 21;
    const availableDrawingWidth = pageWidth - margin * 2;
    const availableDrawingHeight = pageHeight - drawingY - margin;
    const scale = Math.min(availableDrawingWidth / planWidth, availableDrawingHeight / planHeight);
    const drawingWidth = planWidth * scale;
    const drawingHeight = planHeight * scale;
    const drawingX = (pageWidth - drawingWidth) / 2;

    doc.setTextColor("#292b29");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.text(projectName, margin, titleY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor("#6a6d68");
    doc.text(`Planform layout · ${new Date().toLocaleDateString()} · dimensions in millimetres`, pageWidth - margin, titleY, { align: "right" });

    try {
      const response = await fetch("/floor-plan.png");
      const blob = await response.blob();
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.readAsDataURL(blob);
      });
      doc.addImage(dataUrl, "PNG", drawingX, drawingY, drawingWidth, drawingHeight);
    } catch {
      doc.setDrawColor("#d6d4cd");
      doc.rect(drawingX, drawingY, drawingWidth, drawingHeight);
    }

    items.forEach((item) => {
      const radians = (item.rotation * Math.PI) / 180;
      const cos = Math.cos(radians);
      const sin = Math.sin(radians);
      const corners = [
        [-item.width / 2, -item.depth / 2], [item.width / 2, -item.depth / 2],
        [item.width / 2, item.depth / 2], [-item.width / 2, item.depth / 2],
      ].map(([x, y]) => ({
        x: drawingX + (item.x + x * cos - y * sin) * scale,
        y: drawingY + (item.y + x * sin + y * cos) * scale,
      }));
      doc.setFillColor(item.color);
      doc.setDrawColor("#3f423e");
      doc.setLineWidth(0.35);
      const lines = corners.slice(1).map((corner) => ({
        op: "l" as const,
        c: [corner.x, corner.y],
      }));
      doc.path([{ op: "m", c: [corners[0].x, corners[0].y] }, ...lines, { op: "h", c: [] }]).fillStroke();
      doc.setFontSize(6.5);
      doc.setTextColor("#202220");
      doc.text(item.label, drawingX + item.x * scale, drawingY + item.y * scale, { align: "center", angle: -item.rotation });
    });

    const scaleBarY = drawingY + drawingHeight - 6;
    const scaleBarMm = 2000 * scale;
    doc.setDrawColor("#252725");
    doc.setLineWidth(0.5);
    doc.line(drawingX + 4, scaleBarY, drawingX + 4 + scaleBarMm, scaleBarY);
    doc.line(drawingX + 4, scaleBarY - 1.5, drawingX + 4, scaleBarY + 1.5);
    doc.line(drawingX + 4 + scaleBarMm, scaleBarY - 1.5, drawingX + 4 + scaleBarMm, scaleBarY + 1.5);
    doc.setFontSize(6);
    doc.text("2 m", drawingX + 4 + scaleBarMm / 2, scaleBarY - 2, { align: "center" });
    doc.save(`${projectName.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-layout.pdf`);
    setSaveState("PDF downloaded");
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand" aria-label="Planform home">
          <span className="brand-mark">P</span>
          <span>Planform</span>
          <span className="brand-sub">room planner</span>
        </div>
        <label className="project-title">
          <span className="sr-only">Project name</span>
          <input value={projectName} onChange={(event) => setProjectName(event.target.value)} />
          <small><span className="status-dot" />{saveState}</small>
        </label>
        <div className="top-actions">
          <button className="button subtle" onClick={saveNow}>Save</button>
          <button className="button primary" onClick={exportPdf}><span>↓</span> Export PDF</button>
        </div>
      </header>

      <section className="workspace">
        <aside className="library panel">
          <div className="panel-heading">
            <div><span className="eyebrow">Furniture</span><h2>Your collection</h2></div>
            <button className="icon-button" aria-label="Create furniture" onClick={() => setIsCreating((value) => !value)}>+</button>
          </div>

          {isCreating && (
            <form className="creator" onSubmit={createTemplate}>
              <div className="creator-title"><strong>New furniture</strong><button type="button" onClick={() => setIsCreating(false)}>×</button></div>
              <label>Name<input value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} placeholder="e.g. Modular sofa" /></label>
              <div className="field-row">
                <label>Width (mm)<input type="number" min="50" step="10" value={form.width} onChange={(event) => setForm({ ...form, width: Number(event.target.value) })} /></label>
                <label>Depth (mm)<input type="number" min="50" step="10" value={form.depth} onChange={(event) => setForm({ ...form, depth: Number(event.target.value) })} /></label>
              </div>
              <div className="field-row">
                <label>Category<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}><option>Seating</option><option>Tables</option><option>Bedroom</option><option>Storage</option><option>Other</option></select></label>
                <label className="color-field">Colour<input type="color" value={form.color} onChange={(event) => setForm({ ...form, color: event.target.value })} /></label>
              </div>
              <button className="button primary wide" type="submit">Save & add to room</button>
            </form>
          )}

          <div className="template-list">
            {templates.map((template) => (
              <article className="template-card" key={template.id}>
                <span className="swatch" style={{ background: template.color }} />
                <div><strong>{template.label}</strong><small>{mm(template.width)} × {mm(template.depth)}</small></div>
                <button aria-label={`Add ${template.label}`} onClick={() => addItem(template)}>Add</button>
              </article>
            ))}
          </div>

          <div className="layout-manager">
            <div className="section-heading"><span className="eyebrow">Saved layouts</span><span>{layouts.length}</span></div>
            <label className="full-field">Open layout
              <select value={activeLayoutId} onChange={(event) => switchLayout(event.target.value)}>
                {layouts.map((layout) => <option key={layout.id} value={layout.id}>{layout.name}</option>)}
              </select>
            </label>
            <div className="layout-actions">
              <button type="button" onClick={createBlankLayout}>New blank</button>
              <button type="button" onClick={duplicateLayout}>Duplicate</button>
            </div>
            <div className="backup-actions">
              <button type="button" onClick={exportBackup}>Export backup</button>
              <button type="button" onClick={() => importInputRef.current?.click()}>Import backup</button>
              <input ref={importInputRef} className="sr-only" type="file" accept="application/json,.json" onChange={importBackup} />
            </div>
          </div>

          <div className="plan-settings">
            <div className="section-heading"><span className="eyebrow">Plan scale</span><span className={`scale-badge ${scaleNeedsCheck ? "warning" : "locked"}`}>{scaleNeedsCheck ? "Check scale" : "Calibrated"}</span></div>
            <div className="scale-summary"><strong>{(planWidth / 525).toFixed(1)} mm / source pixel</strong><span>{mm(planWidth)} across image</span></div>
            <label className="full-field">Plan width across image (mm)
              <div className="apply-field">
                <input type="number" step="50" min="1000" value={planWidthDraft} onChange={(event) => setPlanWidthDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") applyManualPlanWidth(); }} />
                <button type="button" onClick={applyManualPlanWidth}>Apply</button>
              </div>
            </label>
            <button type="button" className={`calibrate-button ${isCalibrating ? "active" : ""}`} onClick={isCalibrating ? cancelCalibration : startCalibration}>{isCalibrating ? "Cancel calibration" : "Calibrate from two points"}</button>
            <button type="button" className={`measure-button ${isMeasuring ? "active" : ""}`} onClick={toggleMeasurement}>{isMeasuring ? "Close measuring tool" : "Measure point to point"}</button>
            <button type="button" className="supplied-scale-button" onClick={() => rescalePlan(DEFAULT_PLAN_WIDTH)}>Use supplied plan scale · 39.3 mm/px</button>
            {isCalibrating && (
              <div className="calibration-card" role="status">
                <strong>{calibrationPoints.length < 2 ? `Click point ${calibrationPoints.length + 1} on the plan` : "Enter the real distance"}</strong>
                <p>{calibrationPoints.length < 2 ? "Choose both ends of any clearly measured wall or dimension line." : "The two markers define the reference line. Enter its printed measurement."}</p>
                {calibrationPoints.length === 2 && (
                  <>
                    <label className="full-field">Known distance (mm)<input type="number" min="50" step="10" value={calibrationDistance} onChange={(event) => setCalibrationDistance(event.target.value)} /></label>
                    <button type="button" className="button primary wide" onClick={applyCalibration}>Apply calibrated scale</button>
                  </>
                )}
              </div>
            )}
            {isMeasuring && (
              <div className="measurement-card" role="status">
                <strong>{measurementPoints.length < 2 ? `Click ${measurementPoints.length === 0 ? "the start" : "the end"} point` : mm(measurementDistance ?? 0)}</strong>
                <p>{measurementPoints.length < 2 ? "Choose any two points on the scaled plan." : "Point-to-point distance. Click elsewhere to start another measurement."}</p>
                {measurementPoints.length === 2 && <button type="button" onClick={() => setMeasurementPoints([])}>Measure another distance</button>}
              </div>
            )}
            <p>Changing the scale keeps every placed item in the same relative position. The supplied drawing starts at approximately 39.3 mm per source pixel.</p>
            <label className="toggle"><input type="checkbox" checked={showPlan} onChange={(event) => setShowPlan(event.target.checked)} /><span /> Show original plan</label>
            <label className="toggle"><input type="checkbox" checked={showGrid} onChange={(event) => setShowGrid(event.target.checked)} /><span /> Show grid</label>
          </div>
        </aside>

        <section className="drawing-area" aria-label="Furniture plan canvas">
          <div className="canvas-toolbar">
            <div className="scale-note"><span className="live-dot" /> Scaled drawing <strong>·</strong> all dimensions in mm</div>
            <div className="canvas-actions">
              <label>Snap <select value={snap} onChange={(event) => setSnap(Number(event.target.value))}><option value="10">10 mm</option><option value="50">50 mm</option><option value="100">100 mm</option></select></label>
              <button onClick={() => setZoom((value) => clamp(value - 0.1, 0.6, 1.8))} aria-label="Zoom out">−</button>
              <span>{Math.round(zoom * 100)}%</span>
              <button onClick={() => setZoom((value) => clamp(value + 0.1, 0.6, 1.8))} aria-label="Zoom in">+</button>
            </div>
          </div>
          <div className="canvas-scroll">
            <div className="drawing-sheet" style={{ width: `${zoom * 100}%` }}>
              <svg
                ref={svgRef}
                viewBox={`0 0 ${planWidth} ${planHeight}`}
                onPointerMove={moveDrag}
                onPointerUp={() => setDrag(null)}
                onPointerCancel={() => setDrag(null)}
                onPointerDown={handleCanvasPointerDown}
                role="group"
                aria-label={isCalibrating ? "Plan calibration surface. Choose two reference points." : isMeasuring ? "Plan measuring surface. Choose a start and end point." : "Scaled floor plan with movable furniture"}
                className={isCalibrating || isMeasuring ? "point-tool-active" : ""}
              >
                <defs>
                  <pattern id="minorGrid" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M 100 0 L 0 0 0 100" fill="none" stroke="#727a711a" strokeWidth="8" /></pattern>
                  <pattern id="majorGrid" width="500" height="500" patternUnits="userSpaceOnUse"><rect width="500" height="500" fill="url(#minorGrid)" /><path d="M 500 0 L 0 0 0 500" fill="none" stroke="#5c655b2a" strokeWidth="10" /></pattern>
                </defs>
                <rect width={planWidth} height={planHeight} fill="#faf9f5" />
                {showPlan && <image href="/floor-plan.png" width={planWidth} height={planHeight} opacity="0.82" />}
                {showGrid && <rect width={planWidth} height={planHeight} fill="url(#majorGrid)" />}
                {calibrationPoints.length > 0 && (
                  <g className="calibration-overlay" pointerEvents="none">
                    {calibrationPoints.length === 2 && <line x1={calibrationPoints[0].x * planWidth} y1={calibrationPoints[0].y * planWidth} x2={calibrationPoints[1].x * planWidth} y2={calibrationPoints[1].y * planWidth} />}
                    {calibrationPoints.map((point, index) => <g key={`${point.x}-${point.y}`} transform={`translate(${point.x * planWidth} ${point.y * planWidth})`}><circle r="150" /><text textAnchor="middle" dominantBaseline="middle">{index + 1}</text></g>)}
                  </g>
                )}
                {measurementPoints.length > 0 && (
                  <g className="measurement-overlay" pointerEvents="none">
                    {measurementPoints.length === 2 && (
                      <>
                        <line x1={measurementPoints[0].x * planWidth} y1={measurementPoints[0].y * planWidth} x2={measurementPoints[1].x * planWidth} y2={measurementPoints[1].y * planWidth} />
                        <g transform={`translate(${((measurementPoints[0].x + measurementPoints[1].x) / 2) * planWidth} ${((measurementPoints[0].y + measurementPoints[1].y) / 2) * planWidth})`}>
                          <rect x="-850" y="-250" width="1700" height="500" rx="180" />
                          <text textAnchor="middle" dominantBaseline="middle">{mm(measurementDistance ?? 0)}</text>
                        </g>
                      </>
                    )}
                    {measurementPoints.map((point, index) => <g key={`${point.x}-${point.y}`} transform={`translate(${point.x * planWidth} ${point.y * planWidth})`}><circle r="120" /><text textAnchor="middle" dominantBaseline="middle">{index + 1}</text></g>)}
                  </g>
                )}
                {items.map((item) => {
                  const isSelected = item.instanceId === selectedId;
                  const collides = collidingIds.has(item.instanceId);
                  return (
                    <g
                      key={item.instanceId}
                      transform={`translate(${item.x} ${item.y}) rotate(${item.rotation})`}
                      className={`furniture ${isSelected ? "selected" : ""} ${collides ? "colliding" : ""}`}
                      onPointerDown={(event) => beginDrag(event, item)}
                      pointerEvents={isCalibrating || isMeasuring ? "none" : "auto"}
                      role="button"
                      tabIndex={0}
                      aria-label={`${item.label}, ${Math.round(item.width)} by ${Math.round(item.depth)} millimetres, at ${Math.round(item.x)}, ${Math.round(item.y)}`}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelectedId(item.instanceId);
                        }
                      }}
                    >
                      <rect className="selection-ring" x={-item.width / 2 - 45} y={-item.depth / 2 - 45} width={item.width + 90} height={item.depth + 90} rx="60" />
                      <rect className="furniture-body" x={-item.width / 2} y={-item.depth / 2} width={item.width} height={item.depth} rx={Math.min(100, item.depth / 7)} fill={item.color} />
                      <path className="direction-mark" d={`M ${item.width / 2 - 160} 0 l -90 -70 v 140 z`} />
                      <text className="furniture-label" textAnchor="middle" dominantBaseline="middle">{item.label}</text>
                      <text className="furniture-size" textAnchor="middle" y={Math.min(item.depth / 2 - 70, 155)}>{Math.round(item.width)} × {Math.round(item.depth)}</text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
          <div className="canvas-footer"><span>{isMeasuring ? "Measuring: click a start point, then an end point" : "Tip: drag to move · press R to rotate · arrows nudge"}</span><span>{items.length} pieces placed</span></div>
        </section>

        <aside className="inspector panel">
          {selected ? (
            <>
              <div className="panel-heading inspector-heading">
                <div><span className="eyebrow">Selected</span><h2>{selected.label}</h2></div>
                <span className="selected-swatch" style={{ background: selected.color }} />
              </div>
              {collidingIds.has(selected.instanceId) && <div className="collision-alert"><strong>Overlap detected</strong><span>Move this item until the outline clears.</span></div>}
              <div className="inspector-form">
                <label className="full-field">Label<input value={selected.label} onChange={(event) => updateSelected({ label: event.target.value })} /></label>
                <div className="field-row">
                  <label>Width (mm)<input type="number" min="50" step="10" value={selected.width} onChange={(event) => updateSelected({ width: Number(event.target.value) })} /></label>
                  <label>Depth (mm)<input type="number" min="50" step="10" value={selected.depth} onChange={(event) => updateSelected({ depth: Number(event.target.value) })} /></label>
                </div>
                <div className="field-row">
                  <label>X position<input type="number" step={snap} value={Math.round(selected.x)} onChange={(event) => updateSelected({ x: Number(event.target.value) })} /></label>
                  <label>Y position<input type="number" step={snap} value={Math.round(selected.y)} onChange={(event) => updateSelected({ y: Number(event.target.value) })} /></label>
                </div>
                <label className="full-field">Rotation <span>{Math.round(selected.rotation)}°</span><input className="range" type="range" min="0" max="345" step="15" value={selected.rotation} onChange={(event) => updateSelected({ rotation: Number(event.target.value) })} /></label>
                <div className="rotation-buttons"><button onClick={() => updateSelected({ rotation: 0 })}>0°</button><button onClick={() => updateSelected({ rotation: 45 })}>45°</button><button onClick={() => updateSelected({ rotation: 90 })}>90°</button><button onClick={() => updateSelected({ rotation: 180 })}>180°</button></div>
                <label className="full-field color-line">Artifact colour<input type="color" value={selected.color} onChange={(event) => updateSelected({ color: event.target.value })} /></label>
              </div>
              <div className="inspector-actions"><button className="button subtle" onClick={duplicateSelected}>Duplicate</button><button className="button danger" onClick={deleteSelected}>Delete</button></div>
              <div className="shortcuts"><span className="eyebrow">Keyboard</span><p><kbd>R</kbd> rotate 15° <kbd>Del</kbd> delete</p><p><kbd>↑</kbd> nudge <kbd>Shift</kbd> + arrow 100 mm</p></div>
            </>
          ) : (
            <div className="empty-inspector">
              <span className="empty-icon">↖</span>
              <h2>Select a piece</h2>
              <p>Click furniture on the plan to edit its exact size, position, rotation, label, and colour.</p>
              <div className="empty-tip"><strong>Accurate by design</strong><span>The grid and furniture dimensions use the same millimetre scale as your source plan.</span></div>
            </div>
          )}
        </aside>
      </section>
    </main>
  );
}
