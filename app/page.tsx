"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { overlaps } from "./geometry.mjs";
import FurnitureCatalogue from "./catalogue";

type FurnitureTemplate = {
  id: string;
  label: string;
  category: string;
  width: number;
  depth: number;
  color: string;
  source?: string;
  dimensionBasis?: string;
};

type FurnitureItem = FurnitureTemplate & {
  instanceId: string;
  x: number;
  y: number;
  rotation: number;
  clearance?: number;
};

type SavedLayout = {
  id: string;
  name: string;
  updatedAt: string;
  planWidth: number;
  calibrationLocked: boolean;
  items: FurnitureItem[];
  measurements?: Measurement[];
};

type NormalizedPoint = { x: number; y: number };
type Measurement = { id: string; label: string; points: [NormalizedPoint, NormalizedPoint]; inPdf: boolean };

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
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [measurementLabel, setMeasurementLabel] = useState("");
  const [endpointEdit, setEndpointEdit] = useState<{id:string; index:0|1} | null>(null);
  const [showClearances, setShowClearances] = useState(true);
  const [historyAvailability, setHistoryAvailability] = useState({undo:false,redo:false});
  const history = useRef<{past:string[]; future:string[]; current:string; scope:string}>({past:[],future:[],current:"",scope:""});
  const restoringHistory = useRef(false);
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

  const historySnapshot = JSON.stringify({items, measurements, planWidth, calibrationLocked, projectName, templates});
  useEffect(() => {
    if (!hydrated || drag) return;
    const h = history.current;
    if (h.scope !== activeLayoutId || !h.current) {
      h.past = []; h.future = []; h.scope = activeLayoutId; h.current = historySnapshot;
    } else if (restoringHistory.current) {
      restoringHistory.current = false; h.current = historySnapshot;
    } else if (h.current !== historySnapshot) {
      h.past = [...h.past.slice(-99), h.current]; h.future = []; h.current = historySnapshot;
    } else return;
    setHistoryAvailability({undo:h.past.length > 0, redo:h.future.length > 0});
  }, [historySnapshot, activeLayoutId, hydrated, drag]);

  const travelHistory = useCallback((redo = false) => {
    const h = history.current;
    const source = redo ? h.future : h.past;
    const snapshot = source.pop();
    if (!snapshot) return;
    (redo ? h.past : h.future).push(h.current);
    h.current = snapshot;
    restoringHistory.current = true;
    const state = JSON.parse(snapshot);
    setItems(state.items); setMeasurements(state.measurements);
    setTemplates(state.templates); setPlanWidth(state.planWidth);
    setPlanWidthDraft(String(state.planWidth)); setCalibrationLocked(state.calibrationLocked);
    setProjectName(state.projectName); setSelectedId(null); setEndpointEdit(null);
    setMeasurementPoints([]); setHistoryAvailability({undo:h.past.length > 0, redo:h.future.length > 0});
  }, []);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).matches("input, textarea, select, [contenteditable=true]")) return;
      if ((event.ctrlKey || event.metaKey) && ["z", "y"].includes(event.key.toLowerCase())) {
        event.preventDefault(); if (!drag) travelHistory(event.shiftKey || event.key.toLowerCase() === "y");
      }
      if (event.key === "Escape") { setEndpointEdit(null); setIsMeasuring(false); setMeasurementPoints([]); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [travelHistory, drag]);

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
          setMeasurements(active.measurements ?? []);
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
        const snapshot: SavedLayout = { id: activeLayoutId, name: projectName, updatedAt: now(), planWidth, calibrationLocked, items, measurements };
        const next = current.some((layout) => layout.id === activeLayoutId)
          ? current.map((layout) => layout.id === activeLayoutId ? snapshot : layout)
          : [...current, snapshot];
        localStorage.setItem("planform-library-v1", JSON.stringify({ version: 1, templates, layouts: next, activeLayoutId }));
        setSaveState("Saved locally");
        return next;
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [templates, items, measurements, projectName, planWidth, calibrationLocked, activeLayoutId, hydrated]);

  const saveNow = () => {
    setLayouts((current) => {
      const snapshot: SavedLayout = { id: activeLayoutId, name: projectName, updatedAt: now(), planWidth, calibrationLocked, items, measurements };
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
    setEndpointEdit(null);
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
    setEndpointEdit(null);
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
    measurements,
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
    setMeasurements(layout.measurements ?? []);
    setEndpointEdit(null);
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
    if (!isCalibrating && !isMeasuring && !endpointEdit) {
      setSelectedId(null);
      return;
    }
    const point = pointFromEvent(event);
    const normalized = {
      x: clamp(point.x / planWidth, 0, 1),
      y: clamp(point.y / planWidth, 0, PLAN_RATIO),
    };
    if (endpointEdit) {
      setMeasurements(current => current.map(m => m.id === endpointEdit.id ? {...m, points: m.points.map((p,i) => i === endpointEdit.index ? normalized : p) as Measurement["points"]} : m));
      setEndpointEdit(null);
      return;
    }
    if (isCalibrating) setCalibrationPoints((current) => current.length >= 2 ? [normalized] : [...current, normalized]);
    if (isMeasuring) setMeasurementPoints((current) => current.length >= 2 ? [normalized] : [...current, normalized]);
  };

  const beginDrag = (event: React.PointerEvent<SVGGElement>, item: FurnitureItem) => {
    if (isCalibrating || isMeasuring || endpointEdit) return;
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
      for (let j = i + 1; j < items.length; j += 1) {
        if (overlaps(items[i], items[j])) {
          ids.add(items[i].instanceId);
          ids.add(items[j].instanceId);
        }
      }
    }
    return ids;
  }, [items]);

  const clearanceIds = useMemo(() => {
    const ids = new Set<string>();
    for (const a of items) for (const b of items) {
      if (a.instanceId !== b.instanceId && (a.clearance ?? 0) > 0 && !overlaps(a,b) && overlaps(a,b,a.clearance ?? 0)) {
        ids.add(a.instanceId); ids.add(b.instanceId);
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
    measurements.filter(m => m.inPdf).forEach(m => {
      const [a,b] = m.points;
      const ax = drawingX + a.x * planWidth * scale, ay = drawingY + a.y * planWidth * scale;
      const bx = drawingX + b.x * planWidth * scale, by = drawingY + b.y * planWidth * scale;
      doc.setDrawColor("#31566f"); doc.setTextColor("#31566f"); doc.setLineWidth(0.4);
      doc.line(ax,ay,bx,by); doc.circle(ax,ay,0.8); doc.circle(bx,by,0.8);
      doc.setFontSize(7);
      const label = m.label + ": " + mm(Math.hypot(b.x-a.x,b.y-a.y)*planWidth);
      doc.text(doc.splitTextToSize(label, 65), (ax+bx)/2, (ay+by)/2-2, {align:"center"});
    });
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
          <button className="button subtle" disabled={drag !== null || !historyAvailability.undo} onClick={() => travelHistory()} title="Undo (Ctrl/Cmd Z)">Undo</button>
          <button className="button subtle" disabled={drag !== null || !historyAvailability.redo} onClick={() => travelHistory(true)} title="Redo (Ctrl/Cmd Shift Z)">Redo</button>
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

          <FurnitureCatalogue collection={templates} onAdd={piece => setTemplates(current => current.some(t => t.id === piece.id) ? current : [...current, piece])} />
          <div className="template-list">
            {templates.map((template) => (
              <article className="template-card" key={template.id}>
                <span className="swatch" style={{ background: template.color }} />
                <div><strong>{template.label}</strong><small>{mm(template.width)} × {mm(template.depth)}</small>{template.dimensionBasis && <small>{template.dimensionBasis}</small>}{template.source && <a className="template-source" href={template.source} target="_blank" rel="noreferrer">Original specification ↗</a>}</div>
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
                {measurementPoints.length === 2 && <>
                  <label className="full-field">Measurement label<input maxLength={60} value={measurementLabel} onChange={e => setMeasurementLabel(e.target.value)} placeholder="e.g. Walkway" /></label>
                  <button type="button" onClick={() => {
                    setMeasurements(current => [...current, {id:uid(), label:measurementLabel.trim() || "Distance", points:[measurementPoints[0],measurementPoints[1]], inPdf:true}]);
                    setMeasurementPoints([]); setMeasurementLabel("");
                  }}>Save measurement</button>
                  <button type="button" onClick={() => setMeasurementPoints([])}>Measure another distance</button>
                </>}
              </div>
            )}
            <div className="saved-measurements">
              <h3>Saved measurements</h3>
              {!measurements.length && <p>Save a distance to label it and include it in your PDF.</p>}
              {endpointEdit && <p role="status">Click the new endpoint on the plan. Escape cancels.</p>}
              {measurements.map(m => <div className="measurement-card" key={m.id}>
                <label className="full-field">Label<input maxLength={60} value={m.label} onChange={e => setMeasurements(current => current.map(v => v.id === m.id ? {...v,label:e.target.value} : v))} /></label>
                <strong>{mm(Math.hypot(m.points[1].x-m.points[0].x,m.points[1].y-m.points[0].y)*planWidth)}</strong>
                <label className="toggle"><input type="checkbox" checked={m.inPdf} onChange={e => setMeasurements(current => current.map(v => v.id === m.id ? {...v,inPdf:e.target.checked} : v))} /><span />Include in PDF</label>
                <div className="layout-actions">{([0,1] as const).map(index => <button key={index} onClick={() => {cancelCalibration(); setIsMeasuring(false); setMeasurementPoints([]); setEndpointEdit({id:m.id,index});}}>Move {index === 0 ? "start" : "end"}</button>)}</div>
                <button onClick={() => {setMeasurements(current => current.filter(v => v.id !== m.id)); setEndpointEdit(null);}}>Delete measurement</button>
              </div>)}
            </div>
            <label className="toggle"><input type="checkbox" checked={showClearances} onChange={e => setShowClearances(e.target.checked)} /><span />Show clearance zones</label>
            <p>Clearances check other furniture. Walls and doors in the source image are not detected.</p>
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
                className={isCalibrating || isMeasuring || endpointEdit ? "point-tool-active" : ""}
              >
                <defs>
                  <pattern id="minorGrid" width="100" height="100" patternUnits="userSpaceOnUse"><path d="M 100 0 L 0 0 0 100" fill="none" stroke="#727a711a" strokeWidth="8" /></pattern>
                  <pattern id="majorGrid" width="500" height="500" patternUnits="userSpaceOnUse"><rect width="500" height="500" fill="url(#minorGrid)" /><path d="M 500 0 L 0 0 0 500" fill="none" stroke="#5c655b2a" strokeWidth="10" /></pattern>
                </defs>
                <rect width={planWidth} height={planHeight} fill="#faf9f5" />
                {showPlan && <image href="/floor-plan.png" width={planWidth} height={planHeight} opacity="0.82" />}
                {showGrid && <rect width={planWidth} height={planHeight} fill="url(#majorGrid)" />}
                {showClearances && items.filter(item => (item.clearance ?? 0) > 0).map(item => <rect key={item.instanceId} className={clearanceIds.has(item.instanceId) ? "clearance-zone warning" : "clearance-zone"} pointerEvents="none"
                  transform={`translate(${item.x} ${item.y}) rotate(${item.rotation})`}
                  x={-item.width/2-(item.clearance ?? 0)} y={-item.depth/2-(item.clearance ?? 0)}
                  width={item.width+2*(item.clearance ?? 0)} height={item.depth+2*(item.clearance ?? 0)} />)}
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
                      pointerEvents={isCalibrating || isMeasuring || endpointEdit ? "none" : "auto"}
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
                {measurements.map(m => <g key={m.id} className="saved-measurement" pointerEvents="none">
                  <line x1={m.points[0].x*planWidth} y1={m.points[0].y*planWidth} x2={m.points[1].x*planWidth} y2={m.points[1].y*planWidth} />
                  {m.points.map((p,i) => <circle key={i} cx={p.x*planWidth} cy={p.y*planWidth} r={planWidth*0.004} />)}
                  <text x={(m.points[0].x+m.points[1].x)*planWidth/2} y={(m.points[0].y+m.points[1].y)*planWidth/2-160} textAnchor="middle">{m.label}: {mm(Math.hypot(m.points[1].x-m.points[0].x,m.points[1].y-m.points[0].y)*planWidth)}</text>
                </g>)}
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
              {!collidingIds.has(selected.instanceId) && clearanceIds.has(selected.instanceId) && <div className="clearance-alert" role="status"><strong>Clearance obstructed</strong><p>Furniture enters a reserved clearance zone. Increase the gap or adjust the clearance.</p></div>}
              <div className="inspector-form">
                <label className="full-field">Clearance around this piece (mm)<input type="number" min="0" max="3000" step="50" value={selected.clearance ?? 0} onChange={e => updateSelected({clearance:clamp(Number(e.target.value)||0,0,3000)})} /></label>
                <div className="layout-actions"><button onClick={() => updateSelected({clearance:0})}>Off</button><button onClick={() => updateSelected({clearance:600})}>600 mm</button><button onClick={() => updateSelected({clearance:900})}>900 mm</button><button onClick={() => updateSelected({clearance:1200})}>1,200 mm</button></div>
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
