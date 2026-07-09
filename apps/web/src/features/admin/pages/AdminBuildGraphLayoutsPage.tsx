import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { LayoutGrid, Move, RotateCcw, Save } from 'lucide-react';
import { AdminShell, StateMessage } from '../../../components/ui';
import {
  RECOMMENDED_SLOT_ORDER,
  SLOT_BOARD_BG,
  SLOT_BOARD_ISO_CALLOUT_LAYOUTS,
  SLOT_BOARD_ISO_SCENE,
  SLOT_CONFIGS,
  SLOT_ISO_ART,
  clampSlotBoardMount,
  clampSlotBoardMountPart,
  clampSlotBoardMountZone,
  clampSlotBoardPosition,
  defaultSlotBoardMounts,
  defaultSlotBoardPositions,
  mergeSlotBoardMounts,
  mergeSlotBoardPositions,
  slotConfigFor,
  slotLayoutWithPosition,
  type SlotBoardMount,
  type SlotBoardMountPart,
  type SlotBoardMountPoint,
  type SlotBoardMountSlot,
  type SlotBoardMountZone,
  type SlotBoardMounts,
  type SlotBoardPosition,
  type SlotConfig
} from '../../parts/components/slot-board/slotBoardConfig';
import {
  getDefaultBuildGraphLayout,
  resetDefaultBuildGraphLayout,
  saveDefaultBuildGraphLayout,
  type BuildGraphAnchor
} from '../adminApi';
import type { PartCategory } from '../../quote/aiSelection';

type SaveState = 'idle' | 'dirty' | 'saved' | 'reset';

type DragState = {
  category: PartCategory;
  pointerOffsetX: number;
  pointerOffsetY: number;
};

type AnchorPoint = { x: number; y: number };
type AnchorPair = { card: AnchorPoint; part: AnchorPoint };
type AnchorKind = 'card' | 'part';
type MountResizeCorner = 'nw' | 'ne' | 'se' | 'sw';

const MOUNT_PART_ASPECT_RATIO = 0.45;
const MOUNT_RESIZE_CORNERS: MountResizeCorner[] = ['nw', 'ne', 'se', 'sw'];

type AnchorDragState = {
  category: PartCategory;
  kind: AnchorKind;
  pointerOffsetX: number;
  pointerOffsetY: number;
};

type MountDragState =
  | {
      kind: 'part';
      pointerOffsetX: number;
      pointerOffsetY: number;
    }
  | {
      kind: 'part-resize';
      corner: MountResizeCorner;
      pointerOffsetX: number;
      pointerOffsetY: number;
      startPart: SlotBoardMountPart;
    }
  | {
      kind: 'zone';
      pointerOffsetX: number;
      pointerOffsetY: number;
      startZone: SlotBoardMountZone;
    }
  | {
      kind: 'zone-point';
      pointIndex: number;
      pointerOffsetX: number;
      pointerOffsetY: number;
    };

function clamp01(value: number): number {
  return Math.round(Math.min(100, Math.max(0, value)));
}

// 3D 커넥터 앵커 기본값 — self-quote IsoCardConnector의 현재 자동 계산과 동일한 시드로 시작한다.
function defaultAnchors(): Record<PartCategory, AnchorPair> {
  const result = {} as Record<PartCategory, AnchorPair>;
  for (const category of RECOMMENDED_SLOT_ORDER) {
    const iso = SLOT_ISO_ART[category];
    const card = SLOT_BOARD_ISO_CALLOUT_LAYOUTS[category];
    result[category] = {
      card: { x: clamp01(card.x + card.w / 2), y: clamp01(card.y + card.h / 2) },
      part: { x: clamp01(iso.x + iso.w / 2), y: clamp01(iso.y + iso.w * 0.35) }
    };
  }
  return result;
}

function mergeAnchors(fetched: Record<string, BuildGraphAnchor> | undefined): Record<PartCategory, AnchorPair> {
  const merged = defaultAnchors();
  if (!fetched) {
    return merged;
  }
  for (const category of RECOMMENDED_SLOT_ORDER) {
    const anchor = fetched[category];
    if (!anchor) {
      continue;
    }
    if (isFiniteAnchorPoint(anchor.card) && isFiniteAnchorPoint(anchor.part)) {
      merged[category] = {
        card: { x: clamp01(anchor.card.x), y: clamp01(anchor.card.y) },
        part: { x: clamp01(anchor.part.x), y: clamp01(anchor.part.y) }
      };
    }
  }
  return merged;
}

function isFiniteAnchorPoint(point: AnchorPoint | undefined): point is AnchorPoint {
  return Boolean(point) && Number.isFinite(point?.x) && Number.isFinite(point?.y);
}

export function AdminBuildGraphLayoutsPage() {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const anchorBoardRef = useRef<HTMLDivElement | null>(null);
  const anchorDragRef = useRef<AnchorDragState | null>(null);
  const mountBoardRef = useRef<HTMLDivElement | null>(null);
  const mountDragRef = useRef<MountDragState | null>(null);
  const [positions, setPositions] = useState<Record<PartCategory, SlotBoardPosition>>(() => defaultSlotBoardPositions());
  const [anchors, setAnchors] = useState<Record<PartCategory, AnchorPair>>(() => defaultAnchors());
  const [mounts, setMounts] = useState<SlotBoardMounts>(() => defaultSlotBoardMounts());
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [draggingCategory, setDraggingCategory] = useState<PartCategory | null>(null);
  const [selectedAnchorCategory, setSelectedAnchorCategory] = useState<PartCategory>('CPU');
  const [draggingAnchor, setDraggingAnchor] = useState<{ category: PartCategory; kind: AnchorKind } | null>(null);
  const [draggingMount, setDraggingMount] = useState<MountDragState['kind'] | null>(null);

  const layoutQuery = useQuery({
    queryKey: ['admin-build-graph-layout-default'],
    queryFn: getDefaultBuildGraphLayout
  });
  const saveMutation = useMutation({
    mutationFn: () => saveDefaultBuildGraphLayout(positions, anchors, mounts as Record<string, SlotBoardMount>),
    onSuccess: (layout) => {
      setPositions(mergeSlotBoardPositions(layout.positions));
      setAnchors(mergeAnchors(layout.anchors));
      setMounts(mergeSlotBoardMounts(layout.mounts));
      setSaveState('saved');
    }
  });
  const resetMutation = useMutation({
    mutationFn: resetDefaultBuildGraphLayout,
    onSuccess: (layout) => {
      setPositions(mergeSlotBoardPositions(layout.positions));
      setAnchors(mergeAnchors(layout.anchors));
      setMounts(mergeSlotBoardMounts(layout.mounts));
      setSaveState('reset');
    }
  });

  useEffect(() => {
    if (layoutQuery.data) {
      setPositions(mergeSlotBoardPositions(layoutQuery.data.positions));
      setAnchors(mergeAnchors(layoutQuery.data.anchors));
      setMounts(mergeSlotBoardMounts(layoutQuery.data.mounts));
      setSaveState('idle');
    }
  }, [layoutQuery.data]);

  useEffect(() => {
    if (!draggingCategory) {
      return;
    }

    const previousUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const handlePointerMove = (event: PointerEvent) => {
      const board = boardRef.current;
      const drag = dragRef.current;
      if (!board || !drag) {
        return;
      }
      const rect = board.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      const nextPosition = {
        x: ((event.clientX - rect.left - drag.pointerOffsetX) / rect.width) * 100,
        y: ((event.clientY - rect.top - drag.pointerOffsetY) / rect.height) * 100
      };
      setPositions((current) => ({
        ...current,
        [drag.category]: clampSlotBoardPosition(drag.category, nextPosition)
      }));
      setSaveState('dirty');
    };

    const stopDrag = () => {
      dragRef.current = null;
      setDraggingCategory(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, [draggingCategory]);

  useEffect(() => {
    if (!draggingAnchor) {
      return;
    }

    const previousUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const handlePointerMove = (event: PointerEvent) => {
      const board = anchorBoardRef.current;
      const drag = anchorDragRef.current;
      if (!board || !drag) {
        return;
      }
      const rect = board.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      const nextPoint: AnchorPoint = {
        x: clamp01(((event.clientX - rect.left - drag.pointerOffsetX) / rect.width) * 100),
        y: clamp01(((event.clientY - rect.top - drag.pointerOffsetY) / rect.height) * 100)
      };
      setAnchors((current) => ({
        ...current,
        [drag.category]: { ...current[drag.category], [drag.kind]: nextPoint }
      }));
      setSaveState('dirty');
    };

    const stopDrag = () => {
      anchorDragRef.current = null;
      setDraggingAnchor(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, [draggingAnchor]);

  useEffect(() => {
    if (!draggingMount) {
      return;
    }

    const previousUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    const handlePointerMove = (event: PointerEvent) => {
      const board = mountBoardRef.current;
      const drag = mountDragRef.current;
      if (!board || !drag) {
        return;
      }
      const rect = board.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      if (drag.kind === 'part') {
        const nextPart: SlotBoardMountPart = {
          x: ((event.clientX - rect.left - drag.pointerOffsetX) / rect.width) * 100,
          y: ((event.clientY - rect.top - drag.pointerOffsetY) / rect.height) * 100,
          w: gpuMount.part.w
        };
        updateGpuMount({ part: clampSlotBoardMountPart(nextPart) });
        return;
      }
      if (drag.kind === 'part-resize') {
        updateGpuMount({
          part: resizeMountPartFromCorner(drag.startPart, drag.corner, {
            x: ((event.clientX - rect.left - drag.pointerOffsetX) / rect.width) * 100,
            y: ((event.clientY - rect.top - drag.pointerOffsetY) / rect.height) * 100
          })
        });
        return;
      }
      if (drag.kind === 'zone') {
        const nextX = ((event.clientX - rect.left - drag.pointerOffsetX) / rect.width) * 100;
        const nextY = ((event.clientY - rect.top - drag.pointerOffsetY) / rect.height) * 100;
        updateGpuMount({ zone: moveMountZone(drag.startZone, nextX - drag.startZone.x, nextY - drag.startZone.y) });
        return;
      }
      if (drag.kind === 'zone-point') {
        const nextPoint: SlotBoardMountPoint = {
          x: ((event.clientX - rect.left - drag.pointerOffsetX) / rect.width) * 100,
          y: ((event.clientY - rect.top - drag.pointerOffsetY) / rect.height) * 100
        };
        updateGpuMount({
          zone: updateMountZonePoint(gpuMount.zone, drag.pointIndex, nextPoint)
        });
      }
    };

    const stopDrag = () => {
      mountDragRef.current = null;
      setDraggingMount(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, [draggingMount, mounts]);

  const slotLayouts = useMemo(() => SLOT_CONFIGS.map((slot) => ({
    slot,
    layout: slotLayoutWithPosition(slot, positions[slot.category])
  })), [positions]);
  const gpuMount = clampSlotBoardMount(mounts.GPU ?? defaultSlotBoardMounts().GPU!);
  const ramMount = clampSlotBoardMount(mounts.RAM ?? defaultSlotBoardMounts().RAM!, 'RAM');

  const updateGpuMount = (patch: Partial<SlotBoardMount>) => {
    setMounts((current) => {
      const currentGpu = clampSlotBoardMount(current.GPU ?? defaultSlotBoardMounts().GPU!);
      return {
        ...current,
        GPU: clampSlotBoardMount({
          part: patch.part ?? currentGpu.part,
          zone: patch.zone ?? currentGpu.zone
        })
      };
    });
    setSaveState('dirty');
  };

  const updateRamMount = (patch: Partial<SlotBoardMount>) => {
    setMounts((current) => {
      const currentRam = clampSlotBoardMount(current.RAM ?? defaultSlotBoardMounts().RAM!, 'RAM');
      return {
        ...current,
        RAM: clampSlotBoardMount({
          part: patch.part ?? currentRam.part,
          zone: patch.zone ?? currentRam.zone
        }, 'RAM')
      };
    });
    setSaveState('dirty');
  };

  const startDrag = (event: ReactPointerEvent<HTMLButtonElement>, slot: SlotConfig) => {
    if (event.button !== 0) {
      return;
    }
    const board = boardRef.current;
    if (!board) {
      return;
    }
    const rect = board.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const position = positions[slot.category] ?? defaultSlotBoardPositions()[slot.category];
    dragRef.current = {
      category: slot.category,
      pointerOffsetX: event.clientX - rect.left - (position.x / 100) * rect.width,
      pointerOffsetY: event.clientY - rect.top - (position.y / 100) * rect.height
    };
    setDraggingCategory(slot.category);
  };

  const startAnchorDrag = (event: ReactPointerEvent<HTMLButtonElement>, category: PartCategory, kind: AnchorKind) => {
    if (event.button !== 0) {
      return;
    }
    const board = anchorBoardRef.current;
    if (!board) {
      return;
    }
    const rect = board.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const point = anchors[category]?.[kind] ?? defaultAnchors()[category][kind];
    anchorDragRef.current = {
      category,
      kind,
      pointerOffsetX: event.clientX - rect.left - (point.x / 100) * rect.width,
      pointerOffsetY: event.clientY - rect.top - (point.y / 100) * rect.height
    };
    setDraggingAnchor({ category, kind });
  };

  const startMountDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    kind: MountDragState['kind'],
    pointIndex?: number,
    corner?: MountResizeCorner
  ) => {
    if (event.button !== 0) {
      return;
    }
    const board = mountBoardRef.current;
    if (!board) {
      return;
    }
    const rect = board.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    if (kind === 'part') {
      mountDragRef.current = {
        kind,
        pointerOffsetX: event.clientX - rect.left - (gpuMount.part.x / 100) * rect.width,
        pointerOffsetY: event.clientY - rect.top - (gpuMount.part.y / 100) * rect.height
      };
    } else if (kind === 'part-resize' && corner) {
      const point = mountPartCornerPoint(gpuMount.part, corner);
      mountDragRef.current = {
        kind,
        corner,
        startPart: gpuMount.part,
        pointerOffsetX: event.clientX - rect.left - (point.x / 100) * rect.width,
        pointerOffsetY: event.clientY - rect.top - (point.y / 100) * rect.height
      };
    } else if (kind === 'zone') {
      mountDragRef.current = {
        kind,
        pointerOffsetX: event.clientX - rect.left - (gpuMount.zone.x / 100) * rect.width,
        pointerOffsetY: event.clientY - rect.top - (gpuMount.zone.y / 100) * rect.height,
        startZone: gpuMount.zone
      };
    } else if (kind === 'zone-point' && pointIndex !== undefined) {
      const point = gpuMount.zone.points?.[pointIndex];
      if (!point) {
        return;
      }
      mountDragRef.current = {
        kind,
        pointIndex,
        pointerOffsetX: event.clientX - rect.left - (point.x / 100) * rect.width,
        pointerOffsetY: event.clientY - rect.top - (point.y / 100) * rect.height
      };
    }
    setDraggingMount(kind);
  };

  const handleMountPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const board = mountBoardRef.current;
    const drag = mountDragRef.current;
    if (!drag || !board) {
      return;
    }
    const rect = board.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    if (drag.kind === 'part') {
      updateGpuMount({
        part: clampSlotBoardMountPart({
          x: ((event.clientX - rect.left - drag.pointerOffsetX) / rect.width) * 100,
          y: ((event.clientY - rect.top - drag.pointerOffsetY) / rect.height) * 100,
          w: gpuMount.part.w
        })
      });
      return;
    }
    if (drag.kind === 'part-resize') {
      updateGpuMount({
        part: resizeMountPartFromCorner(drag.startPart, drag.corner, {
          x: ((event.clientX - rect.left - drag.pointerOffsetX) / rect.width) * 100,
          y: ((event.clientY - rect.top - drag.pointerOffsetY) / rect.height) * 100
        })
      });
      return;
    }
    if (drag.kind === 'zone') {
      const nextX = ((event.clientX - rect.left - drag.pointerOffsetX) / rect.width) * 100;
      const nextY = ((event.clientY - rect.top - drag.pointerOffsetY) / rect.height) * 100;
      updateGpuMount({ zone: moveMountZone(drag.startZone, nextX - drag.startZone.x, nextY - drag.startZone.y) });
      return;
    }
    if (drag.kind === 'zone-point') {
      const nextPoint: SlotBoardMountPoint = {
        x: ((event.clientX - rect.left - drag.pointerOffsetX) / rect.width) * 100,
        y: ((event.clientY - rect.top - drag.pointerOffsetY) / rect.height) * 100
      };
      updateGpuMount({
        zone: updateMountZonePoint(gpuMount.zone, drag.pointIndex, nextPoint)
      });
    }
  };

  const stopMountDrag = () => {
    mountDragRef.current = null;
    setDraggingMount(null);
  };

  const handleMountKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, kind: MountDragState['kind'], pointIndex?: number) => {
    const step = event.shiftKey ? 5 : 1;
    const delta = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step }
    }[event.key];
    if (!delta) {
      return;
    }
    event.preventDefault();
    if (kind === 'part') {
      updateGpuMount({
        part: clampSlotBoardMountPart({
          ...gpuMount.part,
          x: gpuMount.part.x + delta.x,
          y: gpuMount.part.y + delta.y
        })
      });
    } else if (kind === 'zone') {
      updateGpuMount({
        zone: moveMountZone(gpuMount.zone, delta.x, delta.y)
      });
    } else if (kind === 'zone-point' && pointIndex !== undefined) {
      const point = gpuMount.zone.points?.[pointIndex];
      if (!point) {
        return;
      }
      updateGpuMount({
        zone: updateMountZonePoint(gpuMount.zone, pointIndex, { x: point.x + delta.x, y: point.y + delta.y })
      });
    }
  };

  const handleMountResizeKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, corner: MountResizeCorner) => {
    const step = event.shiftKey ? 5 : 1;
    const nextPart = resizeMountPartByKey(gpuMount.part, corner, event.key, step);
    if (!nextPart) {
      return;
    }
    event.preventDefault();
    updateGpuMount({ part: nextPart });
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, category: PartCategory) => {
    const step = event.shiftKey ? 5 : 1;
    const deltas: Partial<Record<string, SlotBoardPosition>> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step }
    };
    const delta = deltas[event.key];
    if (!delta) {
      return;
    }
    event.preventDefault();
    setPositions((current) => {
      const currentPosition = current[category] ?? defaultSlotBoardPositions()[category];
      return {
        ...current,
        [category]: clampSlotBoardPosition(category, {
          x: currentPosition.x + (delta.x ?? 0),
          y: currentPosition.y + (delta.y ?? 0)
        })
      };
    });
    setSaveState('dirty');
  };

  const layoutSourceLabel = layoutQuery.data?.source === 'SAVED' && saveState !== 'reset'
    ? '저장 배치 사용 중'
    : '기본 배치 사용 중';

  return (
    <AdminShell title="슬롯 보드 배치">
      <div className="space-y-5">
        <header className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold text-brand-blue">
              <LayoutGrid size={15} />
              셀프 견적 레이아웃
            </p>
            <h1 className="mt-1 text-xl font-black text-brand-navy">견적 슬롯 보드 배치</h1>
            <p className="mt-2 max-w-3xl break-keep text-sm leading-6 text-slate-600">
              운영자가 표준 슬롯 카드를 드래그해 저장하면 /self-quote 슬롯 보드에서 같은 category 기준 위치가 적용됩니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-3 py-1 text-xs font-black ${statusClass(saveState)}`}>
              {saveStateLabel(saveState)}
            </span>
            <button
              type="button"
              onClick={() => resetMutation.mutate()}
              disabled={resetMutation.isPending || saveMutation.isPending}
              className="inline-flex items-center gap-2 rounded border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-brand-navy hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
            >
              <RotateCcw size={15} />
              기본값으로 초기화
            </button>
            <button
              type="button"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending || resetMutation.isPending}
              className="inline-flex items-center gap-2 rounded bg-brand-blue px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save size={15} />
              {saveMutation.isPending ? '저장 중' : '저장하기'}
            </button>
          </div>
        </header>

        {layoutQuery.isError ? (
          <StateMessage type="warn" title="배치 조회 실패" body="저장된 슬롯 보드 배치를 불러오지 못했습니다. 기본 배치로 편집을 계속할 수 있습니다." />
        ) : null}
        {saveMutation.isError ? (
          <StateMessage type="warn" title="배치 저장 실패" body="관리자 권한 또는 좌표 저장 API 응답을 확인해야 합니다." />
        ) : null}
        {resetMutation.isError ? (
          <StateMessage type="warn" title="초기화 실패" body="기본 배치 초기화 요청이 실패했습니다." />
        ) : null}

        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
            <div>
              <h2 className="text-sm font-black text-brand-navy">슬롯 보드 미리보기</h2>
              <p className="mt-1 text-xs text-slate-500">슬롯을 끌어서 위치를 바꾼 뒤 저장하기를 누르세요. 방향키로 1칸, Shift+방향키로 5칸 이동합니다.</p>
            </div>
            <div className="text-xs font-bold text-slate-500">{layoutSourceLabel}</div>
          </div>
          <div className="bg-[linear-gradient(180deg,#f8fafc_0%,#ffffff_100%)] p-4">
            <div
              ref={boardRef}
              data-testid="admin-slot-layout-board"
              className="relative aspect-[16/10] min-h-[520px] overflow-hidden rounded-lg border border-slate-200 bg-slate-900/[0.03] bg-cover bg-center"
              style={{ backgroundImage: `url(${SLOT_BOARD_BG})` }}
            >
              {slotLayouts.map(({ slot, layout }) => (
                <SlotLayoutCard
                  key={slot.category}
                  slot={slot}
                  layout={layout}
                  isDragging={draggingCategory === slot.category}
                  onPointerDown={(event) => startDrag(event, slot)}
                  onKeyDown={(event) => handleKeyDown(event, slot.category)}
                />
              ))}
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-3">
            <h2 className="text-sm font-black text-brand-navy">3D 장착 공간 배치</h2>
            <p className="mt-1 text-xs text-slate-500">
              GPU는 단일 PCIe 영역, RAM은 DIMM 4개 슬롯 영역을 조정합니다. 파란 점선 영역은 self-quote의 장착 안내선으로 표시됩니다.
            </p>
          </div>
          <div className="grid gap-4 bg-[linear-gradient(180deg,#f8fafc_0%,#ffffff_100%)] p-4 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div
              ref={mountBoardRef}
              data-testid="admin-gpu-mount-board"
              onPointerMove={handleMountPointerMove}
              onPointerUp={stopMountDrag}
              onPointerCancel={stopMountDrag}
              className="relative aspect-[16/8.4] overflow-hidden rounded-lg border border-slate-200 bg-[#f6fbff] bg-contain bg-center bg-no-repeat"
              style={{ backgroundImage: `url(${SLOT_BOARD_ISO_SCENE})` }}
            >
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
              >
                <polygon
                  data-testid="admin-gpu-mount-zone-polygon"
                  points={mountZonePolygonPoints(gpuMount.zone)}
                  className="fill-sky-400/10 stroke-sky-400"
                  strokeWidth="0.45"
                  strokeDasharray="1.4 1.1"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
              <button
                type="button"
                data-testid="admin-gpu-mount-zone"
                aria-label="GPU 장착 공간 이동"
                title="GPU 장착 공간 이동"
                onPointerDown={(event) => startMountDrag(event, 'zone')}
                onKeyDown={(event) => handleMountKeyDown(event, 'zone')}
                style={mountZoneStyle(gpuMount.zone)}
                className={`absolute z-20 touch-none cursor-grab rounded text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${
                  draggingMount === 'zone' ? 'cursor-grabbing bg-sky-400/10 ring-4 ring-sky-100' : ''
                }`}
              >
                <span className="absolute left-2 top-1 rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-black text-sky-700 shadow-sm">GPU 장착 공간</span>
              </button>
              {gpuMount.zone.points?.map((point, index) => (
                <button
                  key={index}
                  type="button"
                  data-testid={`admin-gpu-mount-zone-point-${index}`}
                  aria-label={`GPU 장착 공간 ${index + 1}번 꼭짓점 이동`}
                  title={`GPU 장착 공간 ${index + 1}번 꼭짓점 이동`}
                  onPointerDown={(event) => startMountDrag(event, 'zone-point', index)}
                  onKeyDown={(event) => handleMountKeyDown(event, 'zone-point', index)}
                  style={mountZonePointStyle(point)}
                  className={`absolute z-40 h-4 w-4 touch-none cursor-move rounded-full border-2 border-white bg-sky-500 shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${
                    draggingMount === 'zone-point' ? 'scale-125 ring-4 ring-sky-100' : ''
                  }`}
                >
                  <span className="sr-only">{index + 1}번 꼭짓점</span>
                </button>
              ))}
              <button
                type="button"
                data-testid="admin-gpu-mount-part"
                aria-label="GPU 부품 위치 이동"
                title="GPU 부품 위치 이동"
                onPointerDown={(event) => startMountDrag(event, 'part')}
                onKeyDown={(event) => handleMountKeyDown(event, 'part')}
                style={mountPartStyle(gpuMount.part)}
                className={`absolute z-30 touch-none cursor-grab focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${
                  draggingMount === 'part' ? 'cursor-grabbing drop-shadow-lg' : ''
                }`}
              >
                <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-white px-2 py-1 text-[10px] font-black text-brand-blue shadow-sm">GPU 부품 위치</span>
                <img src={SLOT_ISO_ART.GPU.src} alt="" aria-hidden="true" className="w-full select-none" draggable={false} />
              </button>
              <MountPartResizeHandles
                categoryLabel="GPU"
                testIdPrefix="admin-gpu-mount-part"
                part={gpuMount.part}
                isDragging={draggingMount === 'part-resize'}
                onPointerDown={(event, corner) => startMountDrag(event, 'part-resize', undefined, corner)}
                onKeyDown={handleMountResizeKeyDown}
              />
            </div>
            <div className="rounded border border-slate-200 bg-white p-4">
              <h3 className="text-xs font-black text-brand-navy">GPU mount 좌표</h3>
              <div data-testid="admin-gpu-mount-readout" className="mt-3 space-y-2 text-xs">
                <div className="rounded bg-slate-50 px-3 py-2 font-mono text-slate-600">
                  부품 x {formatMountNumber(gpuMount.part.x)} · y {formatMountNumber(gpuMount.part.y)} · w {formatMountNumber(gpuMount.part.w)}
                </div>
                <div className="rounded bg-slate-50 px-3 py-2 font-mono text-slate-600">
                  공간 x {formatMountNumber(gpuMount.zone.x)} · y {formatMountNumber(gpuMount.zone.y)} · w {formatMountNumber(gpuMount.zone.w)} · h {formatMountNumber(gpuMount.zone.h)}
                </div>
                <div className="grid gap-1 rounded bg-slate-50 px-3 py-2 font-mono text-slate-600">
                  {gpuMount.zone.points?.map((point, index) => (
                    <div key={index}>
                      점 {index + 1} x {formatMountNumber(point.x)} · y {formatMountNumber(point.y)}
                    </div>
                  ))}
                </div>
              </div>
              <p className="mt-3 break-keep text-xs leading-5 text-slate-500">
                좌표는 3D scene 기준 percent입니다. 저장 후 사용자 self-quote의 GPU 이미지와 장착 안내선에 반영됩니다.
              </p>
            </div>
          </div>
          <RamMountEditorSection mount={ramMount} onChange={updateRamMount} />
        </section>

        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-5 py-3">
            <h2 className="text-sm font-black text-brand-navy">3D 커넥터 앵커 배치</h2>
            <p className="mt-1 text-xs text-slate-500">
              카드 앵커(파랑)와 부품 앵커(주황)를 끌어 self-quote 3D 관계도 연결선을 조정합니다. 카테고리를 선택한 뒤 보드 위 점을 드래그하세요.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 border-b border-slate-200 px-5 py-3">
            {RECOMMENDED_SLOT_ORDER.map((category) => {
              const slot = slotConfigFor(category);
              return (
                <button
                  key={category}
                  type="button"
                  data-testid={`admin-anchor-category-${category}`}
                  onClick={() => setSelectedAnchorCategory(category)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                    selectedAnchorCategory === category
                      ? 'border-brand-blue bg-blue-50 text-brand-blue'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-brand-blue/60'
                  }`}
                >
                  {slot?.label ?? category}
                </button>
              );
            })}
          </div>
          <div className="bg-[linear-gradient(180deg,#f8fafc_0%,#ffffff_100%)] p-4">
            <div
              ref={anchorBoardRef}
              data-testid="admin-anchor-board"
              className="relative aspect-[16/8.4] overflow-hidden rounded-lg border border-slate-200 bg-[#f6fbff] bg-contain bg-center bg-no-repeat"
              style={{ backgroundImage: `url(${SLOT_BOARD_ISO_SCENE})` }}
            >
              <AnchorHandle
                category={selectedAnchorCategory}
                kind="card"
                point={anchors[selectedAnchorCategory]?.card ?? defaultAnchors()[selectedAnchorCategory].card}
                isDragging={draggingAnchor?.category === selectedAnchorCategory && draggingAnchor?.kind === 'card'}
                onPointerDown={(event) => startAnchorDrag(event, selectedAnchorCategory, 'card')}
              />
              <AnchorHandle
                category={selectedAnchorCategory}
                kind="part"
                point={anchors[selectedAnchorCategory]?.part ?? defaultAnchors()[selectedAnchorCategory].part}
                isDragging={draggingAnchor?.category === selectedAnchorCategory && draggingAnchor?.kind === 'part'}
                onPointerDown={(event) => startAnchorDrag(event, selectedAnchorCategory, 'part')}
              />
            </div>
          </div>
          <div className="border-t border-slate-200 p-5">
            <h3 className="text-xs font-black text-brand-navy">앵커 좌표</h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {RECOMMENDED_SLOT_ORDER.map((category) => {
                const pair = anchors[category] ?? defaultAnchors()[category];
                const slot = slotConfigFor(category);
                return (
                  <div
                    key={category}
                    data-testid={`admin-anchor-readout-${category}`}
                    className="rounded border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="font-bold text-slate-700">{slot?.label ?? category}</div>
                    <div className="mt-1 font-mono text-slate-500">카드 x {pair.card.x} · y {pair.card.y}</div>
                    <div className="font-mono text-slate-500">부품 x {pair.part.x} · y {pair.part.y}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-black text-brand-navy">저장 좌표</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {SLOT_CONFIGS.map((slot) => {
              const position = positions[slot.category] ?? defaultSlotBoardPositions()[slot.category];
              return (
                <div key={slot.category} className="flex items-center justify-between rounded border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                  <span className="font-bold text-slate-700">{slot.label}</span>
                  <span className="font-mono text-slate-500">x {position.x} · y {position.y}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </AdminShell>
  );
}

type RamMountDragState =
  | {
      kind: 'part';
      pointerOffsetX: number;
      pointerOffsetY: number;
    }
  | {
      kind: 'part-resize';
      corner: MountResizeCorner;
      pointerOffsetX: number;
      pointerOffsetY: number;
      startPart: SlotBoardMountPart;
    }
  | {
      kind: 'slot';
      slotIndex: number;
      pointerOffsetX: number;
      pointerOffsetY: number;
      startSlot: SlotBoardMountSlot;
    }
  | {
      kind: 'slot-point';
      slotIndex: number;
      pointIndex: number;
      pointerOffsetX: number;
      pointerOffsetY: number;
    };

type RamMountDragSeed =
  | { kind: 'part' }
  | { kind: 'part-resize'; corner: MountResizeCorner }
  | { kind: 'slot'; slotIndex: number; startSlot: SlotBoardMountSlot }
  | { kind: 'slot-point'; slotIndex: number; pointIndex: number };

function RamMountEditorSection({
  mount,
  onChange
}: {
  mount: SlotBoardMount;
  onChange: (patch: Partial<SlotBoardMount>) => void;
}) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<RamMountDragState | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const slots = mount.zone.slots ?? [];

  const updatePart = (part: SlotBoardMountPart) => {
    onChange({ part: clampSlotBoardMountPart(part) });
  };

  const updateZone = (zone: SlotBoardMountZone) => {
    onChange({ zone: clampSlotBoardMountZone(zone, 'RAM') });
  };

  const startRamDrag = (
    event: ReactPointerEvent<HTMLButtonElement>,
    drag: RamMountDragSeed
  ) => {
    if (event.button !== 0) {
      return;
    }
    const board = boardRef.current;
    if (!board) {
      return;
    }
    const rect = board.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    if (drag.kind === 'part') {
      dragRef.current = {
        kind: 'part',
        pointerOffsetX: event.clientX - rect.left - (mount.part.x / 100) * rect.width,
        pointerOffsetY: event.clientY - rect.top - (mount.part.y / 100) * rect.height
      };
      setDragging('part');
      return;
    }
    if (drag.kind === 'part-resize') {
      const point = mountPartCornerPoint(mount.part, drag.corner);
      dragRef.current = {
        ...drag,
        startPart: mount.part,
        pointerOffsetX: event.clientX - rect.left - (point.x / 100) * rect.width,
        pointerOffsetY: event.clientY - rect.top - (point.y / 100) * rect.height
      };
      setDragging(`part-resize-${drag.corner}`);
      return;
    }
    if (drag.kind === 'slot') {
      dragRef.current = {
        ...drag,
        pointerOffsetX: event.clientX - rect.left - (drag.startSlot.x / 100) * rect.width,
        pointerOffsetY: event.clientY - rect.top - (drag.startSlot.y / 100) * rect.height
      };
      setDragging(`slot-${drag.slotIndex}`);
      return;
    }
    const slot = slots.find((entry) => entry.slotIndex === drag.slotIndex);
    const point = slot?.points[drag.pointIndex];
    if (!point) {
      return;
    }
    dragRef.current = {
      ...drag,
      pointerOffsetX: event.clientX - rect.left - (point.x / 100) * rect.width,
      pointerOffsetY: event.clientY - rect.top - (point.y / 100) * rect.height
    };
    setDragging(`slot-${drag.slotIndex}-point-${drag.pointIndex}`);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const board = boardRef.current;
    const drag = dragRef.current;
    if (!board || !drag) {
      return;
    }
    const rect = board.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const nextX = ((event.clientX - rect.left - drag.pointerOffsetX) / rect.width) * 100;
    const nextY = ((event.clientY - rect.top - drag.pointerOffsetY) / rect.height) * 100;
    if (drag.kind === 'part') {
      updatePart({ ...mount.part, x: nextX, y: nextY });
      return;
    }
    if (drag.kind === 'part-resize') {
      updatePart(resizeMountPartFromCorner(drag.startPart, drag.corner, { x: nextX, y: nextY }));
      return;
    }
    if (drag.kind === 'slot') {
      updateZone(updateMountSlot(mount.zone, moveMountSlot(drag.startSlot, nextX - drag.startSlot.x, nextY - drag.startSlot.y)));
      return;
    }
    updateZone(updateMountSlotPoint(mount.zone, drag.slotIndex, drag.pointIndex, { x: nextX, y: nextY }));
  };

  const stopRamDrag = () => {
    dragRef.current = null;
    setDragging(null);
  };

  const handleRamKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    kind: RamMountDragState['kind'],
    slotIndex?: number,
    pointIndex?: number
  ) => {
    const step = event.shiftKey ? 5 : 1;
    const delta = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step }
    }[event.key];
    if (!delta) {
      return;
    }
    event.preventDefault();
    if (kind === 'part') {
      updatePart({ ...mount.part, x: mount.part.x + delta.x, y: mount.part.y + delta.y });
      return;
    }
    const slot = slots.find((entry) => entry.slotIndex === slotIndex);
    if (!slot) {
      return;
    }
    if (kind === 'slot') {
      updateZone(updateMountSlot(mount.zone, moveMountSlot(slot, delta.x, delta.y)));
      return;
    }
    const point = slot.points[pointIndex ?? -1];
    if (!point || pointIndex === undefined) {
      return;
    }
    updateZone(updateMountSlotPoint(mount.zone, slot.slotIndex, pointIndex, { x: point.x + delta.x, y: point.y + delta.y }));
  };

  const handleRamResizeKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, corner: MountResizeCorner) => {
    const step = event.shiftKey ? 5 : 1;
    const nextPart = resizeMountPartByKey(mount.part, corner, event.key, step);
    if (!nextPart) {
      return;
    }
    event.preventDefault();
    updatePart(nextPart);
  };

  return (
    <div className="grid gap-4 border-t border-slate-200 bg-[linear-gradient(180deg,#f8fafc_0%,#ffffff_100%)] p-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div
        ref={boardRef}
        data-testid="admin-ram-mount-board"
        onPointerMove={handlePointerMove}
        onPointerUp={stopRamDrag}
        onPointerCancel={stopRamDrag}
        className="relative aspect-[16/8.4] overflow-hidden rounded-lg border border-slate-200 bg-[#f6fbff] bg-contain bg-center bg-no-repeat"
        style={{ backgroundImage: `url(${SLOT_BOARD_ISO_SCENE})` }}
      >
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          {slots.map((slot) => (
            <polygon
              key={slot.slotIndex}
              data-testid={`admin-ram-mount-slot-${slot.slotIndex}-polygon`}
              points={mountZonePolygonPoints(slot)}
              className="fill-sky-400/10 stroke-sky-400"
              strokeWidth="0.45"
              strokeDasharray="1.4 1.1"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {slots.map((slot) => (
          <button
            key={slot.slotIndex}
            type="button"
            data-testid={`admin-ram-mount-slot-${slot.slotIndex}`}
            aria-label={`RAM ${slot.slotIndex}번 장착 슬롯 이동`}
            title={`RAM ${slot.slotIndex}번 장착 슬롯 이동`}
            onPointerDown={(event) => startRamDrag(event, { kind: 'slot', slotIndex: slot.slotIndex, startSlot: slot })}
            onKeyDown={(event) => handleRamKeyDown(event, 'slot', slot.slotIndex)}
            style={mountZoneStyle(slot)}
            className={`absolute z-20 touch-none cursor-grab rounded text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${
              dragging === `slot-${slot.slotIndex}` ? 'cursor-grabbing bg-sky-400/10 ring-4 ring-sky-100' : ''
            }`}
          >
            <span className="absolute left-1 top-1 rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-black text-sky-700 shadow-sm">RAM {slot.slotIndex}</span>
          </button>
        ))}
        {slots.flatMap((slot) => slot.points.map((point, pointIndex) => (
          <button
            key={`${slot.slotIndex}-${pointIndex}`}
            type="button"
            data-testid={`admin-ram-mount-slot-${slot.slotIndex}-point-${pointIndex}`}
            aria-label={`RAM ${slot.slotIndex}번 슬롯 ${pointIndex + 1}번 꼭짓점 이동`}
            title={`RAM ${slot.slotIndex}번 슬롯 ${pointIndex + 1}번 꼭짓점 이동`}
            onPointerDown={(event) => startRamDrag(event, { kind: 'slot-point', slotIndex: slot.slotIndex, pointIndex })}
            onKeyDown={(event) => handleRamKeyDown(event, 'slot-point', slot.slotIndex, pointIndex)}
            style={mountZonePointStyle(point)}
            className={`absolute z-40 h-4 w-4 touch-none cursor-move rounded-full border-2 border-white bg-sky-500 shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${
              dragging === `slot-${slot.slotIndex}-point-${pointIndex}` ? 'scale-125 ring-4 ring-sky-100' : ''
            }`}
          >
            <span className="sr-only">RAM {slot.slotIndex}번 슬롯 {pointIndex + 1}번 꼭짓점</span>
          </button>
        )))}
        <button
          type="button"
          data-testid="admin-ram-mount-part"
          aria-label="RAM 부품 위치 이동"
          title="RAM 부품 위치 이동"
          onPointerDown={(event) => startRamDrag(event, { kind: 'part' })}
          onKeyDown={(event) => handleRamKeyDown(event, 'part')}
          style={mountPartStyle(mount.part)}
          className={`absolute z-30 touch-none cursor-grab focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${
            dragging === 'part' ? 'cursor-grabbing drop-shadow-lg' : ''
          }`}
        >
          <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-white px-2 py-1 text-[10px] font-black text-brand-blue shadow-sm">RAM 부품 위치</span>
          <img src={SLOT_ISO_ART.RAM.src} alt="" aria-hidden="true" className="w-full select-none" draggable={false} />
        </button>
        <MountPartResizeHandles
          categoryLabel="RAM"
          testIdPrefix="admin-ram-mount-part"
          part={mount.part}
          isDragging={Boolean(dragging?.startsWith('part-resize'))}
          onPointerDown={(event, corner) => startRamDrag(event, { kind: 'part-resize', corner })}
          onKeyDown={handleRamResizeKeyDown}
        />
      </div>
      <div className="rounded border border-slate-200 bg-white p-4">
        <h3 className="text-xs font-black text-brand-navy">RAM mount 좌표</h3>
        <div data-testid="admin-ram-mount-readout" className="mt-3 space-y-2 text-xs">
          <div className="rounded bg-slate-50 px-3 py-2 font-mono text-slate-600">
            부품 x {formatMountNumber(mount.part.x)} · y {formatMountNumber(mount.part.y)} · w {formatMountNumber(mount.part.w)}
          </div>
          {slots.map((slot) => (
            <div key={slot.slotIndex} className="rounded bg-slate-50 px-3 py-2 font-mono text-slate-600">
              슬롯 {slot.slotIndex} x {formatMountNumber(slot.x)} · y {formatMountNumber(slot.y)} · w {formatMountNumber(slot.w)} · h {formatMountNumber(slot.h)}
            </div>
          ))}
        </div>
        <p className="mt-3 break-keep text-xs leading-5 text-slate-500">
          RAM은 DIMM 슬롯 4개를 각각 4점 polygon으로 저장합니다. 각 슬롯은 self-quote에서 개별 장착 안내선으로 표시됩니다.
        </p>
      </div>
    </div>
  );
}

function mountPartStyle(part: SlotBoardMountPart): CSSProperties {
  return {
    left: `${part.x}%`,
    top: `${part.y}%`,
    width: `${part.w}%`,
    height: `${part.w * MOUNT_PART_ASPECT_RATIO}%`
  };
}

function MountPartResizeHandles({
  categoryLabel,
  testIdPrefix,
  part,
  isDragging,
  onPointerDown,
  onKeyDown
}: {
  categoryLabel: string;
  testIdPrefix: string;
  part: SlotBoardMountPart;
  isDragging: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>, corner: MountResizeCorner) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>, corner: MountResizeCorner) => void;
}) {
  return (
    <>
      {MOUNT_RESIZE_CORNERS.map((corner) => (
        <button
          key={corner}
          type="button"
          data-testid={`${testIdPrefix}-resize-${corner}`}
          aria-label={`${categoryLabel} 부품 크기 조절 ${resizeCornerLabel(corner)}`}
          title={`${categoryLabel} 부품 크기 조절 ${resizeCornerLabel(corner)}`}
          onPointerDown={(event) => onPointerDown(event, corner)}
          onKeyDown={(event) => onKeyDown(event, corner)}
          style={mountPartResizeHandleStyle(part, corner)}
          className={`absolute z-50 h-4 w-4 touch-none rounded-full border-2 border-white bg-brand-blue shadow-md transition hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2 ${
            isDragging ? 'scale-110 ring-4 ring-blue-100' : ''
          }`}
        >
          <span className="sr-only">{categoryLabel} 부품 {resizeCornerLabel(corner)} 크기 조절</span>
        </button>
      ))}
    </>
  );
}

function mountPartResizeHandleStyle(part: SlotBoardMountPart, corner: MountResizeCorner): CSSProperties {
  const point = mountPartCornerPoint(part, corner);
  return {
    left: `${point.x}%`,
    top: `${point.y}%`,
    transform: 'translate(-50%, -50%)',
    cursor: corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize'
  };
}

function mountPartCornerPoint(part: SlotBoardMountPart, corner: MountResizeCorner): SlotBoardMountPoint {
  const isRight = corner.includes('e');
  const isBottom = corner.includes('s');
  return {
    x: part.x + (isRight ? part.w : 0),
    y: part.y + (isBottom ? part.w * MOUNT_PART_ASPECT_RATIO : 0)
  };
}

function oppositeResizeCorner(corner: MountResizeCorner): MountResizeCorner {
  return {
    nw: 'se',
    ne: 'sw',
    se: 'nw',
    sw: 'ne'
  }[corner] as MountResizeCorner;
}

function resizeCornerSign(corner: MountResizeCorner) {
  return {
    x: corner.includes('e') ? 1 : -1,
    y: corner.includes('s') ? 1 : -1
  };
}

function resizeCornerLabel(corner: MountResizeCorner) {
  return {
    nw: '좌상단',
    ne: '우상단',
    se: '우하단',
    sw: '좌하단'
  }[corner];
}

function resizeMountPartFromCorner(
  startPart: SlotBoardMountPart,
  corner: MountResizeCorner,
  activePoint: SlotBoardMountPoint
): SlotBoardMountPart {
  const anchor = mountPartCornerPoint(startPart, oppositeResizeCorner(corner));
  const sign = resizeCornerSign(corner);
  const widthFromX = (activePoint.x - anchor.x) * sign.x;
  const widthFromY = ((activePoint.y - anchor.y) * sign.y) / MOUNT_PART_ASPECT_RATIO;
  const nextWidth = Math.abs(widthFromX - startPart.w) >= Math.abs(widthFromY - startPart.w)
    ? widthFromX
    : widthFromY;
  return resizeMountPartToWidth(startPart, corner, nextWidth);
}

function resizeMountPartByKey(
  part: SlotBoardMountPart,
  corner: MountResizeCorner,
  key: string,
  step: number
): SlotBoardMountPart | null {
  const direction = resizeWidthDirection(corner, key);
  if (direction === 0) {
    return null;
  }
  return resizeMountPartToWidth(part, corner, part.w + direction * step);
}

function resizeWidthDirection(corner: MountResizeCorner, key: string) {
  const outwardKeys: Record<MountResizeCorner, string[]> = {
    nw: ['ArrowLeft', 'ArrowUp'],
    ne: ['ArrowRight', 'ArrowUp'],
    se: ['ArrowRight', 'ArrowDown'],
    sw: ['ArrowLeft', 'ArrowDown']
  };
  const inwardKeys: Record<MountResizeCorner, string[]> = {
    nw: ['ArrowRight', 'ArrowDown'],
    ne: ['ArrowLeft', 'ArrowDown'],
    se: ['ArrowLeft', 'ArrowUp'],
    sw: ['ArrowRight', 'ArrowUp']
  };
  if (outwardKeys[corner].includes(key)) {
    return 1;
  }
  if (inwardKeys[corner].includes(key)) {
    return -1;
  }
  return 0;
}

function resizeMountPartToWidth(part: SlotBoardMountPart, corner: MountResizeCorner, nextWidth: number): SlotBoardMountPart {
  const anchor = mountPartCornerPoint(part, oppositeResizeCorner(corner));
  const sign = resizeCornerSign(corner);
  const width = Math.max(1, nextWidth);
  return clampSlotBoardMountPart({
    x: sign.x > 0 ? anchor.x : anchor.x - width,
    y: sign.y > 0 ? anchor.y : anchor.y - width * MOUNT_PART_ASPECT_RATIO,
    w: width
  });
}

function mountZoneStyle(zone: SlotBoardMountZone): CSSProperties {
  return {
    left: `${zone.x}%`,
    top: `${zone.y}%`,
    width: `${zone.w}%`,
    height: `${zone.h}%`
  };
}

function mountZonePointStyle(point: SlotBoardMountPoint): CSSProperties {
  return {
    left: `${point.x}%`,
    top: `${point.y}%`,
    transform: 'translate(-50%, -50%)'
  };
}

function mountZonePolygonPoints(zone: SlotBoardMountZone) {
  return (zone.points ?? []).map((point) => `${formatMountNumber(point.x)},${formatMountNumber(point.y)}`).join(' ');
}

function moveMountZone(zone: SlotBoardMountZone, deltaX: number, deltaY: number): SlotBoardMountZone {
  return clampSlotBoardMountZone({
    ...zone,
    points: zone.points?.map((point) => ({ x: point.x + deltaX, y: point.y + deltaY }))
  });
}

function updateMountZonePoint(zone: SlotBoardMountZone, pointIndex: number, nextPoint: SlotBoardMountPoint): SlotBoardMountZone {
  return clampSlotBoardMountZone({
    ...zone,
    points: zone.points?.map((point, index) => (index === pointIndex ? nextPoint : point))
  });
}

function moveMountSlot(slot: SlotBoardMountSlot, deltaX: number, deltaY: number): SlotBoardMountSlot {
  const moved = clampSlotBoardMountZone({
    x: slot.x + deltaX,
    y: slot.y + deltaY,
    w: slot.w,
    h: slot.h,
    points: slot.points.map((point) => ({ x: point.x + deltaX, y: point.y + deltaY }))
  });
  return {
    slotIndex: slot.slotIndex,
    x: moved.x,
    y: moved.y,
    w: moved.w,
    h: moved.h,
    points: moved.points ?? []
  };
}

function updateMountSlot(zone: SlotBoardMountZone, nextSlot: SlotBoardMountSlot): SlotBoardMountZone {
  const slots = zone.slots?.map((slot) => (slot.slotIndex === nextSlot.slotIndex ? nextSlot : slot)) ?? [nextSlot];
  return clampSlotBoardMountZone({ ...zone, slots }, 'RAM');
}

function updateMountSlotPoint(
  zone: SlotBoardMountZone,
  slotIndex: number,
  pointIndex: number,
  nextPoint: SlotBoardMountPoint
): SlotBoardMountZone {
  const slots = zone.slots?.map((slot) => {
    if (slot.slotIndex !== slotIndex) {
      return slot;
    }
    const nextSlot = {
      ...slot,
      points: slot.points.map((point, index) => (index === pointIndex ? nextPoint : point))
    };
    return moveMountSlot(nextSlot, 0, 0);
  }) ?? [];
  return clampSlotBoardMountZone({ ...zone, slots }, 'RAM');
}

function formatMountNumber(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function SlotLayoutCard({
  slot,
  layout,
  isDragging,
  onPointerDown,
  onKeyDown
}: {
  slot: SlotConfig;
  layout: SlotConfig['layout'];
  isDragging: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
}) {
  const style: CSSProperties = {
    left: `${layout.x}%`,
    top: `${layout.y}%`,
    width: `${layout.w}%`,
    height: `${layout.h}%`
  };

  return (
    <button
      type="button"
      data-testid={`admin-slot-layout-card-${slot.category}`}
      aria-label={`${slot.label} 슬롯 배치 이동`}
      title={`${slot.label} 슬롯 배치 이동`}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      style={style}
      className={`absolute flex touch-none cursor-grab flex-col justify-between rounded-lg border bg-white/95 p-3 text-left shadow-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${
        isDragging ? 'z-20 scale-[1.02] cursor-grabbing border-brand-blue ring-4 ring-blue-100' : 'z-10 border-commerce-line hover:border-brand-blue'
      }`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[11px] font-black text-slate-600">
          <img src={slot.glyph} alt="" aria-hidden="true" className="h-6 w-auto max-w-16" />
          {slot.label}
        </span>
        <Move size={14} className="text-slate-400" aria-hidden="true" />
      </span>
      <span className="text-xs font-black leading-4 text-commerce-ink">
        {slot.category === 'STORAGE' ? 'SSD / 저장장치' : `${slot.label} 슬롯`}
      </span>
    </button>
  );
}

function AnchorHandle({
  category,
  kind,
  point,
  isDragging,
  onPointerDown
}: {
  category: PartCategory;
  kind: AnchorKind;
  point: AnchorPoint;
  isDragging: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
}) {
  const style: CSSProperties = {
    left: `${point.x}%`,
    top: `${point.y}%`
  };
  const label = kind === 'card' ? '카드 앵커' : '부품 앵커';
  const colorClass = kind === 'card' ? 'border-brand-blue bg-brand-blue' : 'border-amber-500 bg-amber-500';

  return (
    <button
      type="button"
      data-testid={`admin-anchor-handle-${category}-${kind}`}
      aria-label={`${category} ${label} 이동`}
      title={`${category} ${label}`}
      onPointerDown={onPointerDown}
      style={style}
      className={`absolute z-20 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 touch-none cursor-grab items-center justify-center rounded-full border-2 text-white shadow-md transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${colorClass} ${
        isDragging ? 'scale-125 cursor-grabbing' : ''
      }`}
    >
      <span className="sr-only">{label}</span>
    </button>
  );
}

function saveStateLabel(state: SaveState) {
  if (state === 'dirty') return '저장되지 않은 변경';
  if (state === 'saved') return '저장 완료';
  if (state === 'reset') return '기본 배치로 초기화됨';
  return '변경 없음';
}

function statusClass(state: SaveState) {
  if (state === 'dirty') return 'bg-amber-50 text-amber-700';
  if (state === 'saved' || state === 'reset') return 'bg-emerald-50 text-emerald-700';
  return 'bg-slate-100 text-slate-600';
}
