import { useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Move, RotateCcw, RotateCw } from 'lucide-react';
import {
  RECOMMENDED_SLOT_ORDER,
  SLOT_BOARD_ISO_SCENE,
  SLOT_ISO_ART,
  clampSlotBoardMount,
  clampSlotBoardMountPart,
  clampSlotBoardMountZone,
  defaultSlotBoardMounts,
  slotConfigFor,
  type SlotBoardMount,
  type SlotBoardMountPart,
  type SlotBoardMountPoint,
  type SlotBoardMountSlot,
  type SlotBoardMountZone,
  type SlotBoardMounts
} from '../../parts/components/slot-board/slotBoardConfig';
import type { PartCategory } from '../../quote/aiSelection';

type EditMode = 'part' | 'zone';
type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
type AnchorPoint = { x: number; y: number };

type DragOperation =
  | { kind: 'part'; category: PartCategory; offsetX: number; offsetY: number }
  | { kind: 'resize'; category: PartCategory; handle: ResizeHandle; startPart: SlotBoardMountPart }
  | { kind: 'rotate'; category: PartCategory; startPointerAngle: number; startRotation: number }
  | { kind: 'zone'; category: PartCategory; startZone: SlotBoardMountZone; startX: number; startY: number }
  | { kind: 'zone-point'; category: PartCategory; pointIndex: number }
  | { kind: 'ram-slot'; category: 'RAM'; slotIndex: number; startSlot: SlotBoardMountSlot; startX: number; startY: number }
  | { kind: 'ram-slot-point'; category: 'RAM'; slotIndex: number; pointIndex: number };

type DragState = DragOperation & { pointerId: number };

const RESIZE_HANDLES: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

type AllPartsMountEditorProps = {
  mounts: SlotBoardMounts;
  anchors: Partial<Record<PartCategory, { part: AnchorPoint }>>;
  onMountChange: (category: PartCategory, mount: SlotBoardMount) => void;
  onPartAnchorChange: (category: PartCategory, point: AnchorPoint) => void;
};

export function AllPartsMountEditor({ mounts, anchors, onMountChange, onPartAnchorChange }: AllPartsMountEditorProps) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<PartCategory>('CPU');
  const [mode, setMode] = useState<EditMode>('part');
  const [dragging, setDragging] = useState<string | null>(null);

  const defaults = defaultSlotBoardMounts();
  const selectedMount = clampSlotBoardMount(mounts[selectedCategory] ?? defaults[selectedCategory]!, selectedCategory);
  const selectedPart = selectedMount.part;

  const setMount = (category: PartCategory, mount: SlotBoardMount) => {
    onMountChange(category, clampSlotBoardMount(mount, category));
  };

  const setPart = (category: PartCategory, nextPart: SlotBoardMountPart) => {
    const currentMount = clampSlotBoardMount(mounts[category] ?? defaults[category]!, category);
    const previous = currentMount.part;
    const next = clampSlotBoardMountPart(nextPart, category);
    const previousHeight = previous.h ?? SLOT_ISO_ART[category].h;
    const nextHeight = next.h ?? SLOT_ISO_ART[category].h;
    const currentAnchor = anchors[category]?.part ?? {
      x: previous.x + previous.w / 2,
      y: previous.y + previousHeight / 2
    };
    const relativeX = previous.w > 0 ? (currentAnchor.x - previous.x) / previous.w : 0.5;
    const relativeY = previousHeight > 0 ? (currentAnchor.y - previous.y) / previousHeight : 0.5;
    onPartAnchorChange(category, {
      x: clampPercent(next.x + relativeX * next.w),
      y: clampPercent(next.y + relativeY * nextHeight)
    });
    setMount(category, { ...currentMount, part: next });
  };

  const setZone = (category: PartCategory, zone: SlotBoardMountZone) => {
    const currentMount = clampSlotBoardMount(mounts[category] ?? defaults[category]!, category);
    setMount(category, { ...currentMount, zone: clampSlotBoardMountZone(zone, category) });
  };

  const boardPoint = (event: { clientX: number; clientY: number }) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    return {
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
      rect
    };
  };

  const capturePointer = (event: ReactPointerEvent) => {
    const board = boardRef.current;
    if (!board) return false;
    try {
      board.setPointerCapture(event.pointerId);
      return true;
    } catch {
      return false;
    }
  };

  const startPartDrag = (event: ReactPointerEvent<HTMLButtonElement>, category: PartCategory) => {
    if (event.button !== 0 || mode !== 'part') return;
    event.stopPropagation();
    setSelectedCategory(category);
    const point = boardPoint(event);
    if (!point || !capturePointer(event)) return;
    const part = clampSlotBoardMount(mounts[category] ?? defaults[category]!, category).part;
    dragRef.current = { kind: 'part', category, offsetX: point.x - part.x, offsetY: point.y - part.y, pointerId: event.pointerId };
    setDragging(`part-${category}`);
  };

  const startResize = (event: ReactPointerEvent<HTMLButtonElement>, handle: ResizeHandle) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    if (!capturePointer(event)) return;
    dragRef.current = { kind: 'resize', category: selectedCategory, handle, startPart: selectedPart, pointerId: event.pointerId };
    setDragging(`resize-${handle}`);
  };

  const startRotate = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const point = boardPoint(event);
    if (!point || !capturePointer(event)) return;
    dragRef.current = {
      kind: 'rotate',
      category: selectedCategory,
      startPointerAngle: pointerAngle(point, selectedPart),
      startRotation: selectedPart.rotationZ ?? 0,
      pointerId: event.pointerId
    };
    setDragging('rotate');
  };

  const startZoneDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const point = boardPoint(event);
    if (!point || !capturePointer(event)) return;
    dragRef.current = {
      kind: 'zone',
      category: selectedCategory,
      startZone: selectedMount.zone,
      startX: point.x,
      startY: point.y,
      pointerId: event.pointerId
    };
    setDragging('zone');
  };

  const startZonePointDrag = (event: ReactPointerEvent<HTMLButtonElement>, pointIndex: number) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    if (!capturePointer(event)) return;
    dragRef.current = { kind: 'zone-point', category: selectedCategory, pointIndex, pointerId: event.pointerId };
    setDragging(`zone-point-${pointIndex}`);
  };

  const startRamSlotDrag = (event: ReactPointerEvent<HTMLButtonElement>, slot: SlotBoardMountSlot) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const point = boardPoint(event);
    if (!point || !capturePointer(event)) return;
    dragRef.current = { kind: 'ram-slot', category: 'RAM', slotIndex: slot.slotIndex, startSlot: slot, startX: point.x, startY: point.y, pointerId: event.pointerId };
    setDragging(`ram-slot-${slot.slotIndex}`);
  };

  const startRamSlotPointDrag = (event: ReactPointerEvent<HTMLButtonElement>, slotIndex: number, pointIndex: number) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    if (!capturePointer(event)) return;
    dragRef.current = { kind: 'ram-slot-point', category: 'RAM', slotIndex, pointIndex, pointerId: event.pointerId };
    setDragging(`ram-slot-${slotIndex}-point-${pointIndex}`);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const point = boardPoint(event);
    if (!drag || drag.pointerId !== event.pointerId || !point) return;
    const mount = clampSlotBoardMount(mounts[drag.category] ?? defaults[drag.category]!, drag.category);
    if (drag.kind === 'part') {
      setPart(drag.category, { ...mount.part, x: point.x - drag.offsetX, y: point.y - drag.offsetY });
      return;
    }
    if (drag.kind === 'resize') {
      setPart(drag.category, resizePart(drag.startPart, drag.handle, point, drag.category));
      return;
    }
    if (drag.kind === 'rotate') {
      const nextRotation = drag.startRotation + pointerAngle(point, mount.part) - drag.startPointerAngle;
      setPart(drag.category, { ...mount.part, rotationZ: nextRotation });
      return;
    }
    if (drag.kind === 'zone') {
      setZone(drag.category, moveZone(drag.startZone, point.x - drag.startX, point.y - drag.startY, drag.category));
      return;
    }
    if (drag.kind === 'zone-point') {
      setZone(drag.category, updateZonePoint(mount.zone, drag.pointIndex, point, drag.category));
      return;
    }
    if (drag.kind === 'ram-slot') {
      const moved = moveSlot(drag.startSlot, point.x - drag.startX, point.y - drag.startY);
      setZone('RAM', replaceRamSlot(mount.zone, moved));
      return;
    }
    setZone('RAM', updateRamSlotPoint(mount.zone, drag.slotIndex, drag.pointIndex, point));
  };

  const stopDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag && drag.pointerId !== event.pointerId) return;
    const board = boardRef.current;
    if (board?.hasPointerCapture(event.pointerId)) {
      board.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
    setDragging(null);
  };

  const handlePartKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, category: PartCategory) => {
    const delta = arrowDelta(event);
    if (!delta) return;
    event.preventDefault();
    const mount = clampSlotBoardMount(mounts[category] ?? defaults[category]!, category);
    setPart(category, { ...mount.part, x: mount.part.x + delta.x, y: mount.part.y + delta.y });
  };

  const handleResizeKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, handle: ResizeHandle) => {
    const delta = arrowDelta(event);
    if (!delta) return;
    event.preventDefault();
    setPart(selectedCategory, resizePartByDelta(selectedPart, handle, delta, selectedCategory));
  };

  const handleRotateKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : 0;
    if (!direction) return;
    event.preventDefault();
    const step = event.shiftKey ? 5 : 1;
    setPart(selectedCategory, { ...selectedPart, rotationZ: (selectedPart.rotationZ ?? 0) + direction * step });
  };

  const handleZonePointKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, pointIndex: number) => {
    const delta = arrowDelta(event);
    if (!delta) return;
    event.preventDefault();
    const point = selectedMount.zone.points?.[pointIndex];
    if (!point) return;
    setZone(selectedCategory, updateZonePoint(selectedMount.zone, pointIndex, { x: point.x + delta.x, y: point.y + delta.y }, selectedCategory));
  };

  const handleZoneKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const delta = arrowDelta(event);
    if (!delta) return;
    event.preventDefault();
    setZone(selectedCategory, moveZone(selectedMount.zone, delta.x, delta.y, selectedCategory));
  };

  const handleRamSlotKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, slot: SlotBoardMountSlot) => {
    const delta = arrowDelta(event);
    if (!delta) return;
    event.preventDefault();
    setZone('RAM', replaceRamSlot(selectedMount.zone, moveSlot(slot, delta.x, delta.y)));
  };

  const handleRamSlotPointKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, slotIndex: number, pointIndex: number) => {
    const delta = arrowDelta(event);
    if (!delta) return;
    event.preventDefault();
    const slot = selectedMount.zone.slots?.find((entry) => entry.slotIndex === slotIndex);
    const point = slot?.points[pointIndex];
    if (!point) return;
    setZone('RAM', updateRamSlotPoint(selectedMount.zone, slotIndex, pointIndex, { x: point.x + delta.x, y: point.y + delta.y }));
  };

  const updatePartField = (field: keyof SlotBoardMountPart, value: number) => {
    setPart(selectedCategory, { ...selectedPart, [field]: value });
  };

  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-5 py-3">
        <h2 className="text-sm font-black text-brand-navy">3D 부품·장착 공간 편집</h2>
        <p className="mt-1 text-xs text-slate-600">8개 부품을 한 scene에서 선택해 위치, 크기, 방향과 장착 공간을 조정합니다.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-3">
        {RECOMMENDED_SLOT_ORDER.map((category) => {
          const label = slotConfigFor(category)?.label ?? category;
          const selected = selectedCategory === category;
          return (
            <button
              key={category}
              type="button"
              data-testid={`admin-mount-category-${category}`}
              aria-pressed={selected}
              onClick={() => setSelectedCategory(category)}
              className={`rounded-md px-3 py-2 text-xs font-black transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${selected ? 'bg-brand-navy text-white' : 'border border-slate-200 bg-white text-slate-700 hover:border-brand-blue'}`}
            >
              {label}
            </button>
          );
        })}
        <div className="ml-auto inline-flex rounded-md border border-slate-200 bg-slate-50 p-1" aria-label="3D 편집 모드">
          <ModeButton active={mode === 'part'} onClick={() => setMode('part')}>부품 이미지</ModeButton>
          <ModeButton active={mode === 'zone'} onClick={() => setMode('zone')}>장착 공간</ModeButton>
        </div>
      </div>
      <div className="grid min-w-0 gap-4 bg-slate-50 p-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div
          ref={boardRef}
          data-testid="admin-mount-editor-board"
          onPointerMove={handlePointerMove}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
          onLostPointerCapture={stopDrag}
          className="relative aspect-[40/21] w-full min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-[#f6fbff] bg-center bg-no-repeat"
          style={{ backgroundImage: `url(${SLOT_BOARD_ISO_SCENE})`, backgroundSize: '100% 100%' }}
        >
          {mode === 'zone' ? <ZoneLayer category={selectedCategory} mount={selectedMount} onZonePointerDown={startZoneDrag} onZoneKeyDown={handleZoneKeyDown} onPointPointerDown={startZonePointDrag} onPointKeyDown={handleZonePointKeyDown} onRamSlotPointerDown={startRamSlotDrag} onRamSlotKeyDown={handleRamSlotKeyDown} onRamSlotPointPointerDown={startRamSlotPointDrag} onRamSlotPointKeyDown={handleRamSlotPointKeyDown} dragging={dragging} /> : null}
          {RECOMMENDED_SLOT_ORDER.map((category) => {
            const mount = clampSlotBoardMount(mounts[category] ?? defaults[category]!, category);
            const part = mount.part;
            const selected = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                data-testid={`admin-mount-part-${category}`}
                data-selected={selected ? 'true' : 'false'}
                aria-label={`${slotConfigFor(category)?.label ?? category} 부품 위치 이동`}
                disabled={mode !== 'part'}
                tabIndex={mode === 'part' ? 0 : -1}
                onPointerDown={(event) => startPartDrag(event, category)}
                onKeyDown={(event) => handlePartKeyDown(event, category)}
                onClick={() => setSelectedCategory(category)}
                style={partBoxStyle(part, selected ? 60 : SLOT_ISO_ART[category].z + 10)}
                className={`absolute touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${mode === 'part' ? 'cursor-grab' : 'pointer-events-none'} ${selected ? 'ring-2 ring-brand-blue ring-offset-2' : 'opacity-60'} ${dragging === `part-${category}` ? 'cursor-grabbing' : ''}`}
              >
                <span className="admin-mount-part-transform block h-full w-full" style={partTransformStyle(part)}>
                  <img src={SLOT_ISO_ART[category].src} alt="" aria-hidden="true" draggable={false} className="h-full w-full select-none object-fill" />
                </span>
              </button>
            );
          })}
          {mode === 'part' ? (
            <>
              {RESIZE_HANDLES.map((handle) => (
                <button
                  key={handle}
                  type="button"
                  data-testid={`admin-mount-resize-${handle}`}
                  aria-label={`${selectedCategory} 부품 ${resizeHandleLabel(handle)} 크기 조절`}
                  onPointerDown={(event) => startResize(event, handle)}
                  onKeyDown={(event) => handleResizeKeyDown(event, handle)}
                  style={resizeHandleStyle(selectedPart, handle)}
                  className="absolute z-[70] grid h-6 w-6 touch-none place-items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2"
                >
                  <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full border-2 border-white bg-brand-blue shadow-md" />
                </button>
              ))}
              <button
                type="button"
                data-testid="admin-mount-rotate"
                aria-label={`${selectedCategory} 부품 회전`}
                onPointerDown={startRotate}
                onKeyDown={handleRotateKeyDown}
                style={rotationHandleStyle(selectedPart)}
                className="absolute z-[70] flex h-7 w-7 touch-none items-center justify-center rounded-full bg-brand-navy text-white shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2"
              >
                <RotateCw size={14} />
              </button>
            </>
          ) : null}
        </div>
        <aside className="min-w-0 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-black text-brand-navy">{slotConfigFor(selectedCategory)?.label ?? selectedCategory}</p>
              <p className="mt-1 text-xs text-slate-600">{mode === 'part' ? '위치·크기·2.5D 방향' : '4점 장착 공간'}</p>
            </div>
            {mode === 'part' ? <Move size={17} className="text-slate-400" /> : null}
          </div>
          {mode === 'part' ? (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <NumberField testId="admin-mount-input-x" label="X" value={selectedPart.x} min={0} max={100} onChange={(value) => updatePartField('x', value)} />
                <NumberField testId="admin-mount-input-y" label="Y" value={selectedPart.y} min={0} max={100} onChange={(value) => updatePartField('y', value)} />
                <NumberField testId="admin-mount-input-w" label="너비" value={selectedPart.w} min={1} max={100} onChange={(value) => updatePartField('w', value)} />
                <NumberField testId="admin-mount-input-h" label="높이" value={selectedPart.h ?? SLOT_ISO_ART[selectedCategory].h} min={1} max={100} onChange={(value) => updatePartField('h', value)} />
              </div>
              <div className="border-t border-slate-200 pt-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-xs font-black text-slate-700">2.5D 방향</p>
                  <button type="button" onClick={() => setPart(selectedCategory, { ...selectedPart, rotationZ: 0, tiltX: 0, tiltY: 0 })} className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100">
                    <RotateCcw size={13} /> 각도 초기화
                  </button>
                </div>
                <AngleField testId="admin-mount-input-rotationZ" label="평면 회전" value={selectedPart.rotationZ ?? 0} min={-180} max={180} onChange={(value) => updatePartField('rotationZ', value)} />
                <AngleField testId="admin-mount-input-tiltX" label="앞뒤 기울기" value={selectedPart.tiltX ?? 0} min={-30} max={30} onChange={(value) => updatePartField('tiltX', value)} />
                <AngleField testId="admin-mount-input-tiltY" label="좌우 기울기" value={selectedPart.tiltY ?? 0} min={-30} max={30} onChange={(value) => updatePartField('tiltY', value)} />
              </div>
            </div>
          ) : (
            <ZoneReadout category={selectedCategory} zone={selectedMount.zone} />
          )}
        </aside>
      </div>
    </section>
  );
}

function ModeButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={`rounded px-3 py-1.5 text-xs font-black ${active ? 'bg-white text-brand-navy shadow-sm' : 'text-slate-500'}`}>{children}</button>;
}

function NumberField({ testId, label, value, min, max, onChange }: { testId: string; label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return (
    <label className="text-xs font-bold text-slate-600">
      <span className="mb-1 block">{label}</span>
      <input data-testid={testId} type="number" min={min} max={max} step="0.1" value={formatNumber(value)} onChange={(event) => onChange(Number(event.target.value))} className="h-10 w-full rounded-md border border-slate-200 px-3 font-mono text-sm text-brand-navy focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-blue-100" />
    </label>
  );
}

function AngleField({ testId, label, value, min, max, onChange }: { testId: string; label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return (
    <label className="mb-3 block text-xs font-bold text-slate-600">
      <span className="mb-1 flex items-center justify-between"><span>{label}</span><span className="font-mono text-brand-navy">{formatNumber(value)}°</span></span>
      <div className="grid grid-cols-[minmax(0,1fr)_72px] gap-2">
        <input aria-label={`${label} 슬라이더`} type="range" min={min} max={max} step="1" value={value} onChange={(event) => onChange(Number(event.target.value))} className="accent-brand-blue" />
        <input aria-label={`${label} 숫자 입력`} data-testid={testId} type="number" min={min} max={max} step="1" value={formatNumber(value)} onChange={(event) => onChange(Number(event.target.value))} className="h-9 rounded-md border border-slate-200 px-2 font-mono text-xs text-brand-navy focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-blue-100" />
      </div>
    </label>
  );
}

function ZoneLayer({ category, mount, onZonePointerDown, onZoneKeyDown, onPointPointerDown, onPointKeyDown, onRamSlotPointerDown, onRamSlotKeyDown, onRamSlotPointPointerDown, onRamSlotPointKeyDown, dragging }: {
  category: PartCategory;
  mount: SlotBoardMount;
  onZonePointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onZoneKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>) => void;
  onPointPointerDown: (event: ReactPointerEvent<HTMLButtonElement>, pointIndex: number) => void;
  onPointKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>, pointIndex: number) => void;
  onRamSlotPointerDown: (event: ReactPointerEvent<HTMLButtonElement>, slot: SlotBoardMountSlot) => void;
  onRamSlotKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>, slot: SlotBoardMountSlot) => void;
  onRamSlotPointPointerDown: (event: ReactPointerEvent<HTMLButtonElement>, slotIndex: number, pointIndex: number) => void;
  onRamSlotPointKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>, slotIndex: number, pointIndex: number) => void;
  dragging: string | null;
}) {
  const slots = category === 'RAM' ? mount.zone.slots ?? [] : [];
  return (
    <>
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 z-40 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
        {slots.length ? slots.map((slot) => <polygon key={slot.slotIndex} data-testid={`admin-mount-zone-RAM-slot-${slot.slotIndex}-polygon`} points={polygonPoints(slot.points)} className="fill-sky-400/10 stroke-sky-500" strokeWidth="0.45" strokeDasharray="1.4 1.1" vectorEffect="non-scaling-stroke" />) : <polygon data-testid={`admin-mount-zone-${category}-polygon`} points={polygonPoints(mount.zone.points ?? [])} className="fill-sky-400/10 stroke-sky-500" strokeWidth="0.45" strokeDasharray="1.4 1.1" vectorEffect="non-scaling-stroke" />}
      </svg>
      {slots.length ? slots.map((slot) => (
        <button key={slot.slotIndex} type="button" aria-label={`RAM ${slot.slotIndex}번 장착 슬롯 이동`} onPointerDown={(event) => onRamSlotPointerDown(event, slot)} onKeyDown={(event) => onRamSlotKeyDown(event, slot)} style={zoneBoxStyle(slot)} className="absolute z-40 touch-none cursor-grab rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue" />
      )) : (
        <button type="button" data-testid={`admin-mount-zone-${category}`} aria-label={`${category} 장착 공간 이동`} onPointerDown={onZonePointerDown} onKeyDown={onZoneKeyDown} style={zoneBoxStyle(mount.zone)} className="absolute z-40 touch-none cursor-grab rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue" />
      )}
      {slots.length ? slots.flatMap((slot) => slot.points.map((point, pointIndex) => (
        <button
          key={`${slot.slotIndex}-${pointIndex}`}
          type="button"
          aria-label={`RAM ${slot.slotIndex}번 슬롯 ${pointIndex + 1}번 꼭짓점 이동`}
          onPointerDown={(event) => onRamSlotPointPointerDown(event, slot.slotIndex, pointIndex)}
          onKeyDown={(event) => onRamSlotPointKeyDown(event, slot.slotIndex, pointIndex)}
          style={pointHandleStyle(point)}
          className="absolute z-[70] grid h-6 w-6 touch-none place-items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
        >
          <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full border-2 border-white bg-sky-500 shadow-sm" />
        </button>
      ))) : (mount.zone.points ?? []).map((point, pointIndex) => (
        <button
          key={pointIndex}
          type="button"
          data-testid={`admin-mount-zone-${category}-point-${pointIndex}`}
          aria-label={`${category} 장착 공간 ${pointIndex + 1}번 꼭짓점 이동`}
          onPointerDown={(event) => onPointPointerDown(event, pointIndex)}
          onKeyDown={(event) => onPointKeyDown(event, pointIndex)}
          style={pointHandleStyle(point)}
          className={`absolute z-[70] grid h-6 w-6 touch-none place-items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue ${dragging === `zone-point-${pointIndex}` ? 'ring-4 ring-sky-100' : ''}`}
        >
          <span aria-hidden="true" className="h-3.5 w-3.5 rounded-full border-2 border-white bg-sky-500 shadow-sm" />
        </button>
      ))}
    </>
  );
}

function ZoneReadout({ category, zone }: { category: PartCategory; zone: SlotBoardMountZone }) {
  return (
    <div className="mt-4 space-y-2 text-xs text-slate-600">
      <div className="rounded bg-slate-50 px-3 py-2 font-mono">x {formatNumber(zone.x)} · y {formatNumber(zone.y)} · w {formatNumber(zone.w)} · h {formatNumber(zone.h)}</div>
      {category === 'RAM' ? zone.slots?.map((slot) => <div key={slot.slotIndex} className="rounded bg-slate-50 px-3 py-2 font-mono">슬롯 {slot.slotIndex} · {polygonPoints(slot.points)}</div>) : zone.points?.map((point, index) => <div key={index} className="rounded bg-slate-50 px-3 py-2 font-mono">점 {index + 1} · x {formatNumber(point.x)} · y {formatNumber(point.y)}</div>)}
    </div>
  );
}

function partBoxStyle(part: SlotBoardMountPart, zIndex: number): CSSProperties {
  return { left: `${part.x}%`, top: `${part.y}%`, width: `${part.w}%`, height: `${part.h ?? 1}%`, zIndex };
}

function partTransformStyle(part: SlotBoardMountPart): CSSProperties {
  return {
    ['--rotation-z' as string]: `${part.rotationZ ?? 0}deg`,
    ['--tilt-x' as string]: `${part.tiltX ?? 0}deg`,
    ['--tilt-y' as string]: `${part.tiltY ?? 0}deg`,
    transform: 'rotateZ(var(--rotation-z)) rotateX(var(--tilt-x)) rotateY(var(--tilt-y))',
    transformOrigin: 'center'
  };
}

function resizeHandleStyle(part: SlotBoardMountPart, handle: ResizeHandle): CSSProperties {
  const h = part.h ?? 1;
  const horizontal = handle.includes('w') ? part.x : handle.includes('e') ? part.x + part.w : part.x + part.w / 2;
  const vertical = handle.includes('n') ? part.y : handle.includes('s') ? part.y + h : part.y + h / 2;
  return { left: `${horizontal}%`, top: `${vertical}%`, transform: 'translate(-50%, -50%)', cursor: resizeCursor(handle) };
}

function rotationHandleStyle(part: SlotBoardMountPart): CSSProperties {
  return { left: `${part.x + part.w / 2}%`, top: `${Math.max(2, part.y - 4)}%`, transform: 'translate(-50%, -50%)' };
}

function pointHandleStyle(point: SlotBoardMountPoint): CSSProperties {
  return { left: `${point.x}%`, top: `${point.y}%`, transform: 'translate(-50%, -50%)' };
}

function zoneBoxStyle(zone: Pick<SlotBoardMountZone, 'x' | 'y' | 'w' | 'h'>): CSSProperties {
  return { left: `${zone.x}%`, top: `${zone.y}%`, width: `${zone.w}%`, height: `${zone.h}%` };
}

function resizePart(start: SlotBoardMountPart, handle: ResizeHandle, point: SlotBoardMountPoint, category: PartCategory) {
  const h = start.h ?? SLOT_ISO_ART[category].h;
  const right = start.x + start.w;
  const bottom = start.y + h;
  let x = start.x;
  let y = start.y;
  let w = start.w;
  let nextH = h;
  if (handle.includes('w')) { x = Math.min(point.x, right - 1); w = right - x; }
  if (handle.includes('e')) { w = Math.max(1, point.x - start.x); }
  if (handle.includes('n')) { y = Math.min(point.y, bottom - 1); nextH = bottom - y; }
  if (handle.includes('s')) { nextH = Math.max(1, point.y - start.y); }
  return clampSlotBoardMountPart({ ...start, x, y, w, h: nextH }, category);
}

function resizePartByDelta(part: SlotBoardMountPart, handle: ResizeHandle, delta: SlotBoardMountPoint, category: PartCategory) {
  const h = part.h ?? SLOT_ISO_ART[category].h;
  const point = {
    x: handle.includes('w') ? part.x + delta.x : handle.includes('e') ? part.x + part.w + delta.x : part.x + part.w / 2,
    y: handle.includes('n') ? part.y + delta.y : handle.includes('s') ? part.y + h + delta.y : part.y + h / 2
  };
  return resizePart(part, handle, point, category);
}

function moveZone(zone: SlotBoardMountZone, deltaX: number, deltaY: number, category: PartCategory) {
  const minX = Math.min(...(zone.points ?? []).map((point) => point.x), zone.x);
  const maxX = Math.max(...(zone.points ?? []).map((point) => point.x), zone.x + zone.w);
  const minY = Math.min(...(zone.points ?? []).map((point) => point.y), zone.y);
  const maxY = Math.max(...(zone.points ?? []).map((point) => point.y), zone.y + zone.h);
  const safeX = clamp(deltaX, -minX, 100 - maxX);
  const safeY = clamp(deltaY, -minY, 100 - maxY);
  return clampSlotBoardMountZone({ ...zone, points: zone.points?.map((point) => ({ x: point.x + safeX, y: point.y + safeY })) }, category);
}

function updateZonePoint(zone: SlotBoardMountZone, pointIndex: number, point: SlotBoardMountPoint, category: PartCategory) {
  return clampSlotBoardMountZone({ ...zone, points: zone.points?.map((entry, index) => index === pointIndex ? point : entry) }, category);
}

function moveSlot(slot: SlotBoardMountSlot, deltaX: number, deltaY: number): SlotBoardMountSlot {
  const minX = Math.min(...slot.points.map((point) => point.x));
  const maxX = Math.max(...slot.points.map((point) => point.x));
  const minY = Math.min(...slot.points.map((point) => point.y));
  const maxY = Math.max(...slot.points.map((point) => point.y));
  const safeX = clamp(deltaX, -minX, 100 - maxX);
  const safeY = clamp(deltaY, -minY, 100 - maxY);
  const points = slot.points.map((point) => ({
    x: formatNumber(point.x + safeX),
    y: formatNumber(point.y + safeY)
  }));
  return slotFromPoints(slot.slotIndex, points);
}

function replaceRamSlot(zone: SlotBoardMountZone, nextSlot: SlotBoardMountSlot) {
  return clampSlotBoardMountZone({ ...zone, slots: zone.slots?.map((slot) => slot.slotIndex === nextSlot.slotIndex ? nextSlot : slot) }, 'RAM');
}

function updateRamSlotPoint(zone: SlotBoardMountZone, slotIndex: number, pointIndex: number, point: SlotBoardMountPoint) {
  const slots = zone.slots?.map((slot) => slot.slotIndex === slotIndex ? slotFromPoints(slotIndex, slot.points.map((entry, index) => index === pointIndex ? point : entry)) : slot) ?? [];
  return clampSlotBoardMountZone({ ...zone, slots }, 'RAM');
}

function slotFromPoints(slotIndex: number, points: SlotBoardMountPoint[]): SlotBoardMountSlot {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { slotIndex, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, points };
}

function pointerAngle(point: SlotBoardMountPoint & { rect: { width: number; height: number } }, part: SlotBoardMountPart) {
  const centerX = part.x + part.w / 2;
  const centerY = part.y + (part.h ?? 1) / 2;
  const dxPixels = ((point.x - centerX) / 100) * point.rect.width;
  const dyPixels = ((point.y - centerY) / 100) * point.rect.height;
  return Math.atan2(dyPixels, dxPixels) * 180 / Math.PI + 90;
}

function arrowDelta(event: ReactKeyboardEvent) {
  const step = event.shiftKey ? 5 : 1;
  return ({ ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step } } as Record<string, SlotBoardMountPoint>)[event.key];
}

function resizeHandleLabel(handle: ResizeHandle) {
  return ({ nw: '좌상단', n: '상단', ne: '우상단', e: '오른쪽', se: '우하단', s: '하단', sw: '좌하단', w: '왼쪽' } as Record<ResizeHandle, string>)[handle];
}

function resizeCursor(handle: ResizeHandle) {
  if (handle === 'n' || handle === 's') return 'ns-resize';
  if (handle === 'e' || handle === 'w') return 'ew-resize';
  return handle === 'nw' || handle === 'se' ? 'nwse-resize' : 'nesw-resize';
}

function polygonPoints(points: SlotBoardMountPoint[]) {
  return points.map((point) => `${formatNumber(point.x)},${formatNumber(point.y)}`).join(' ');
}

function formatNumber(value: number) {
  return Number(value.toFixed(2));
}

function clampPercent(value: number) {
  return formatNumber(clamp(value, 0, 100));
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}
