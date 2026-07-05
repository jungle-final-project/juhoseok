import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronDown, FolderPlus, ShoppingCart, X } from 'lucide-react';
import { type CSSProperties, type ReactNode, type UIEvent, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { StateMessage } from '../../../components/ui';
import { PART_CATEGORY_LABELS, type PartCategory } from '../../quote/aiSelection';
import { partImageUrl } from '../partDisplay';
import { listParts, type SlotBoardLayoutPosition } from '../partsApi';
import type { PartRow, PartSearchParams, QuoteDraft, QuoteDraftItem } from '../types';

const SLOT_CATEGORIES: PartCategory[] = ['CPU', 'MOTHERBOARD', 'RAM', 'GPU', 'STORAGE', 'PSU', 'CASE', 'COOLER'];
const SLOT_PAGE_SIZE = 20;
const REPEATABLE_CATEGORIES = new Set<PartCategory>(['RAM', 'STORAGE']);
const VISUAL_SLOT_CAPACITY: Partial<Record<PartCategory, number>> = {
  RAM: 4,
  STORAGE: 2
};

export const DEFAULT_SLOT_BOARD_LAYOUT: Record<PartCategory, SlotBoardLayoutPosition> = {
  CASE: { x: 1.5, y: 1.5, width: 97, height: 97 },
  COOLER: { x: 4, y: 4, width: 58, height: 13 },
  MOTHERBOARD: { x: 7, y: 22, width: 86, height: 58 },
  CPU: { x: 14, y: 32, width: 17, height: 17 },
  RAM: { x: 39, y: 30, width: 17, height: 29 },
  GPU: { x: 8, y: 64, width: 82, height: 13 },
  STORAGE: { x: 12, y: 52, width: 30, height: 9 },
  PSU: { x: 4, y: 86, width: 38, height: 11 }
};

type SlotBoardProps = {
  quoteDraft?: QuoteDraft;
  hasToken: boolean;
  isLoading?: boolean;
  isError?: boolean;
  activeCategory?: string;
  pendingPartActionId?: string | null;
  layoutPositions?: Partial<Record<PartCategory, SlotBoardLayoutPosition>>;
  saveStatus?: 'idle' | 'pending' | 'success' | 'error';
  onSelectCategory?: (category: PartCategory) => void;
  onAddPart: (part: PartRow) => void;
  onRemovePart: (partId: string) => void;
  onReplaceRepeatablePart: (oldPartId: string, part: PartRow) => void;
  onSaveDraft: (draft: QuoteDraft) => void;
  loginHref: string;
};

type SlotGroup = {
  category: PartCategory;
  items: QuoteDraftItem[];
  total: number;
  quantity: number;
  representative?: QuoteDraftItem;
};

export function SlotBoard({
  quoteDraft,
  hasToken,
  isLoading = false,
  isError = false,
  activeCategory,
  pendingPartActionId,
  layoutPositions,
  saveStatus = 'idle',
  onSelectCategory,
  onAddPart,
  onRemovePart,
  onReplaceRepeatablePart,
  onSaveDraft,
  loginHref
}: SlotBoardProps) {
  const normalizedActiveCategory = isPartCategory(activeCategory ?? '') ? activeCategory as PartCategory : null;
  const [selectedCategory, setSelectedCategory] = useState<PartCategory | null>(normalizedActiveCategory);
  const [autoSelectionConsumed, setAutoSelectionConsumed] = useState(Boolean(normalizedActiveCategory));
  const slotGroups = useMemo(() => buildSlotGroups(quoteDraft?.items ?? []), [quoteDraft?.items]);
  const filledCount = SLOT_CATEGORIES.filter((category) => slotGroups[category].items.length > 0).length;
  const missingCount = SLOT_CATEGORIES.length - filledCount;
  const totalPrice = quoteDraft?.totalPrice ?? 0;
  const firstMissingCategory = SLOT_CATEGORIES.find((category) => slotGroups[category].items.length === 0) ?? null;

  useEffect(() => {
    if (normalizedActiveCategory) {
      setSelectedCategory(normalizedActiveCategory);
      setAutoSelectionConsumed(false);
    }
  }, [normalizedActiveCategory]);

  useEffect(() => {
    if (normalizedActiveCategory || selectedCategory || autoSelectionConsumed || isLoading || isError) {
      return;
    }
    if (firstMissingCategory) {
      setSelectedCategory(firstMissingCategory);
      setAutoSelectionConsumed(true);
    }
  }, [autoSelectionConsumed, firstMissingCategory, isError, isLoading, normalizedActiveCategory, selectedCategory]);

  useEffect(() => {
    if (!selectedCategory) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedCategory(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedCategory]);

  const selectSlot = (category: PartCategory) => {
    if (!hasToken) {
      window.location.assign(loginHref);
      return;
    }
    setSelectedCategory(category);
    onSelectCategory?.(category);
  };

  return (
    <section data-testid="self-quote-slot-board" className="panel overflow-hidden">
      <div className="border-b border-commerce-line bg-white px-5 py-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="text-xs font-black text-brand-blue">셀프 견적 · 조립 보드</div>
            <h2 className="mt-1 text-2xl font-black tracking-tight text-commerce-ink">부품이 제 모양 그대로 자리에 꽂힙니다</h2>
            <p className="mt-1 max-w-3xl break-keep text-sm leading-6 text-slate-500">
              슬롯은 부품 고유 실루엣으로 표시하고, 오른쪽 후보 패널에서 실제 상품을 교체합니다.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs sm:flex">
            <MetricPill label="장착" value={`${filledCount}/8`} />
            <MetricPill label="총액" value={`${totalPrice.toLocaleString()}원`} />
            <MetricPill label="상태" value={missingCount > 0 ? '미완성' : '완성'} tone={missingCount > 0 ? 'warn' : 'ok'} />
          </div>
        </div>
      </div>

      <div className={selectedCategory ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_440px]' : ''}>
        <div className="bg-[#f3f6fb] p-4 sm:p-5">
          {isLoading ? (
            <div className="grid min-h-[420px] place-items-center rounded-lg border border-dashed border-blue-100 bg-white/70 text-sm font-bold text-slate-500">
              슬롯 보드를 준비하는 중입니다.
            </div>
          ) : isError ? (
            <div className="grid min-h-[420px] place-items-center rounded-lg border border-orange-200 bg-orange-50 text-sm font-bold text-orange-700">
              견적초안을 불러오지 못했습니다.
            </div>
          ) : (
            <div
              data-testid="slot-assembly-canvas"
              className="relative grid gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-inner lg:mx-auto lg:aspect-[640/690] lg:min-h-[620px] lg:max-w-[640px] lg:grid-none lg:overflow-hidden lg:bg-[#edf4ff]"
              aria-label="셀프 견적 조립 슬롯"
            >
              <div className="pointer-events-none hidden lg:block">
                <div className="absolute inset-3 rounded-xl border-2 border-slate-300/70 bg-[linear-gradient(90deg,rgba(37,99,235,0.08)_1px,transparent_1px),linear-gradient(0deg,rgba(37,99,235,0.08)_1px,transparent_1px)] bg-[size:32px_32px]" />
                <div
                  data-testid="slot-empty-legend"
                  className="absolute bottom-16 right-8 z-30 rounded-full border border-blue-200 bg-white/95 px-3 py-1 text-[11px] font-black text-slate-500 shadow-sm"
                >
                  점선 슬롯 = 선택 대기
                </div>
              </div>
              {SLOT_CATEGORIES.map((category) => (
                <PartSlot
                  key={category}
                  category={category}
                  group={slotGroups[category]}
                  selected={selectedCategory === category}
                  pendingPartActionId={pendingPartActionId}
                  onSelect={() => selectSlot(category)}
                  onRemove={onRemovePart}
                  layoutPosition={layoutPositions?.[category]}
                />
              ))}
            </div>
          )}
        </div>

        {selectedCategory ? (
          <SlotCandidatePanel
            category={selectedCategory}
            group={slotGroups[selectedCategory]}
            pendingPartActionId={pendingPartActionId}
            onClose={() => setSelectedCategory(null)}
            onAddPart={onAddPart}
            onRemovePart={onRemovePart}
            onReplaceRepeatablePart={onReplaceRepeatablePart}
          />
        ) : null}
      </div>

      <SlotStatusBar
        quoteDraft={quoteDraft}
        totalPrice={totalPrice}
        filledCount={filledCount}
        missingCount={missingCount}
        saveStatus={saveStatus}
        onSaveDraft={onSaveDraft}
      />
    </section>
  );
}

function PartSlot({
  category,
  group,
  selected,
  pendingPartActionId,
  layoutPosition,
  onSelect,
  onRemove
}: {
  category: PartCategory;
  group: SlotGroup;
  selected: boolean;
  pendingPartActionId?: string | null;
  layoutPosition?: SlotBoardLayoutPosition;
  onSelect: () => void;
  onRemove: (partId: string) => void;
}) {
  const label = slotCategoryLabel(category);
  const representative = group.representative;
  const hasItems = group.items.length > 0;
  const displayName = representative ? displaySlotName(group) : emptySlotTitle(category, label);
  const displayPrice = group.total > 0 ? `${group.total.toLocaleString()}원` : '선택 대기';
  const stateLabel = hasItems ? '장착됨' : selected ? '선택 중' : '선택 대기';
  const style = slotStyle(category, layoutPosition);

  return (
    <button
      type="button"
      data-testid={`slot-${category}`}
      onClick={onSelect}
      style={style}
      className={`group relative min-h-[96px] overflow-hidden rounded-lg border p-3 text-left shadow-sm transition focus:outline-none focus:ring-4 focus:ring-blue-100 lg:absolute lg:left-[var(--slot-left)] lg:top-[var(--slot-top)] lg:h-[var(--slot-height)] lg:min-h-0 lg:w-[var(--slot-width)] lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:ring-0 lg:focus:ring-0 ${
        selected
          ? 'border-brand-blue ring-4 ring-blue-100'
          : hasItems
            ? 'border-blue-100 hover:border-brand-blue'
            : 'border-dashed border-brand-blue/70 hover:border-brand-blue'
      } ${slotSurfaceClass(category, hasItems, selected)} ${slotLayerClass(category)}`}
      aria-label={`${label} 슬롯 ${hasItems ? `${displayName} 장착됨` : '선택 대기'}`}
    >
      <div className={`${slotContentClass(category)} lg:hidden`}>
        <PartGlyph category={category} filled={hasItems} />
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className={`text-[11px] font-black ${slotLabelClass(category, hasItems)}`}>{label}</span>
            <span className={`rounded px-2 py-1 text-[10px] font-black ${slotStateClass(hasItems, selected)}`}>{stateLabel}</span>
          </div>
          <div className={`line-clamp-2 text-sm font-black leading-5 ${hasItems ? 'text-commerce-ink' : 'text-brand-blue'}`}>
            {displayName}
          </div>
          <div className={`mt-1 text-xs font-bold ${slotHelperClass(category, hasItems)}`}>{hasItems ? displayPrice : slotHelperText(category, hasItems, selected)}</div>
          {category === 'RAM' || category === 'STORAGE' ? (
            <MiniSlots category={category} filledCount={miniSlotFillCount(category, group)} includeTestIds={false} />
          ) : null}
        </div>
      </div>
      <DesktopPartShape
        category={category}
        label={label}
        stateLabel={stateLabel}
        hasItems={hasItems}
        selected={selected}
        group={group}
      />
      {hasItems && !REPEATABLE_CATEGORIES.has(category) && representative ? (
        <span
          role="button"
          tabIndex={0}
          aria-label={`${representative.name} 슬롯에서 제거`}
          onClick={(event) => {
            event.stopPropagation();
            onRemove(representative.partId);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.stopPropagation();
              onRemove(representative.partId);
            }
          }}
          className="absolute right-3 top-3 hidden rounded-md border border-red-100 bg-white px-2 py-1 text-[11px] font-black text-red-600 shadow-sm hover:border-red-200 hover:bg-red-50 group-hover:inline-flex group-focus:inline-flex lg:-right-2 lg:-top-2 lg:z-40"
        >
          {pendingPartActionId === representative.partId ? '빼는 중' : '빼기'}
        </span>
      ) : null}
    </button>
  );
}

function DesktopPartShape({
  category,
  label,
  stateLabel,
  hasItems,
  selected,
  group
}: {
  category: PartCategory;
  label: string;
  stateLabel: string;
  hasItems: boolean;
  selected: boolean;
  group: SlotGroup;
}) {
  if (category === 'CASE') {
    return (
      <div className="hidden h-full w-full lg:block">
        <div
          data-testid="slot-frame-CASE"
          className={`absolute inset-0 rounded-xl bg-white/15 transition ${
            selected ? 'border-2 border-brand-blue ring-4 ring-blue-100' : 'border-0'
          }`}
        />
        <div
          data-testid="slot-shape-CASE"
          className="absolute inset-3 overflow-hidden rounded-lg bg-[linear-gradient(90deg,rgba(37,99,235,0.08)_1px,transparent_1px),linear-gradient(0deg,rgba(37,99,235,0.08)_1px,transparent_1px)] bg-[size:32px_32px]"
        >
          {selected ? (
            <>
              <span
                data-testid="slot-case-top-rail"
                className="absolute left-3 right-3 top-3 h-1.5 rounded-t-full border border-b-0 border-slate-300 bg-white/90 shadow-sm"
              />
              <span
                data-testid="slot-case-bottom-rail"
                className="absolute bottom-3 left-3 right-3 h-1.5 rounded-b-full border border-t-0 border-slate-300 bg-white/90 shadow-sm"
              />
              <span
                data-testid="slot-case-left-rail"
                className="absolute bottom-3 left-3 top-3 w-1.5 rounded-l-full border border-r-0 border-slate-300 bg-white/90 shadow-sm"
              />
              <span
                data-testid="slot-case-right-rail"
                className="absolute bottom-3 right-3 top-3 w-1.5 rounded-r-full border border-l-0 border-slate-300 bg-white/90 shadow-sm"
              />
            </>
          ) : null}
          <span data-testid="slot-case-corner-dot-tl" className="absolute left-0 top-0 h-2 w-2 rounded-full bg-slate-300" />
          <span data-testid="slot-case-corner-dot-tr" className="absolute right-0 top-0 h-2 w-2 rounded-full bg-slate-300" />
          <span data-testid="slot-case-corner-dot-bl" className="absolute bottom-0 left-0 h-2 w-2 rounded-full bg-slate-300" />
          <span data-testid="slot-case-corner-dot-br" className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-slate-300" />
        </div>
        <SlotShapeLabel
          category={category}
          label={label}
          stateLabel={stateLabel}
          hasItems={hasItems}
          selected={selected}
          className="absolute -top-3 left-5 max-w-[360px]"
        />
      </div>
    );
  }

  if (category === 'COOLER') {
    return (
      <div className="hidden h-full w-full lg:block">
        <div
          data-testid="slot-shape-COOLER"
          className={`flex h-full w-full items-center rounded-lg bg-slate-950 px-4 text-white shadow-sm transition ${
            selected
              ? 'ring-4 ring-blue-200'
              : hasItems
                ? 'group-hover:ring-2 group-hover:ring-blue-100'
                : 'outline outline-2 outline-offset-2 outline-dashed outline-blue-300/80 group-hover:ring-2 group-hover:ring-blue-100'
          }`}
        >
          <div className="flex h-[74%] w-[46%] items-center justify-around rounded-md bg-blue-50 px-2">
            {Array.from({ length: 3 }).map((_, index) => (
              <span key={index} className="grid h-12 w-12 place-items-center rounded-full border-[5px] border-blue-200 bg-blue-50">
                <span className="h-3 w-3 rounded-full bg-blue-300" />
              </span>
            ))}
          </div>
          <div data-testid={`slot-label-${category}`} className="ml-4 min-w-0 flex-1 text-left">
            <div className="text-[10px] font-black text-blue-200">{label}</div>
            <div className="mt-0.5 text-[10px] font-bold text-slate-300">{hasItems ? '장착 완료' : '선택 대기'}</div>
          </div>
          <span data-testid={`slot-state-${category}`} className={`ml-3 shrink-0 rounded px-1.5 py-0.5 text-[9px] font-black ${slotStateClass(hasItems, selected)}`}>
            {stateLabel}
          </span>
        </div>
      </div>
    );
  }

  if (category === 'MOTHERBOARD') {
    return (
      <div className="hidden h-full w-full lg:block">
        <div
          data-testid="slot-shape-MOTHERBOARD"
          className={`relative h-full w-full overflow-hidden rounded-xl border transition ${
            selected
              ? 'border-brand-blue ring-4 ring-blue-100'
              : hasItems
                ? 'border-slate-200 group-hover:border-blue-200'
                : 'border-dashed border-blue-300 group-hover:border-brand-blue'
          } ${selected ? 'bg-slate-100/90' : 'bg-white'}`}
        >
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(100,116,139,0.18)_1px,transparent_1px),linear-gradient(0deg,rgba(100,116,139,0.18)_1px,transparent_1px)] bg-[size:32px_32px]" />
          <div className="absolute inset-0 bg-white/20" />
          <div className="absolute left-6 top-4 h-5 w-40 rounded bg-[repeating-linear-gradient(90deg,rgba(148,163,184,0.75)_0_4px,transparent_4px_8px)]" />
          <div className="absolute bottom-[25%] left-4 right-4 h-2 rounded-full bg-brand-blue" />
          <div className="absolute bottom-[27%] right-4 text-[10px] font-black text-brand-blue">PCIe 5.0 x16</div>
          <div className="absolute right-24 top-24 grid h-16 w-16 place-items-center rounded-md bg-slate-300/80 text-[11px] font-black text-slate-600 [background-image:repeating-linear-gradient(45deg,rgba(71,85,105,0.35)_0_6px,transparent_6px_12px)]">
            X870
          </div>
        </div>
        <SlotShapeLabel
          category={category}
          label={label}
          stateLabel={stateLabel}
          hasItems={hasItems}
          selected={selected}
          className="absolute -top-3 left-5 max-w-[420px]"
        />
      </div>
    );
  }

  if (category === 'CPU') {
    return (
      <div className="hidden h-full w-full lg:flex lg:flex-col lg:items-center lg:justify-center">
        <div
          data-testid="slot-shape-CPU"
          className={`relative grid h-20 w-20 place-items-center rounded-lg bg-slate-900 text-white shadow-sm transition ${
            selected
              ? 'ring-4 ring-blue-200'
              : hasItems
                ? 'group-hover:ring-2 group-hover:ring-blue-100'
                : 'outline outline-2 outline-offset-[6px] outline-dashed outline-blue-300/80 group-hover:ring-2 group-hover:ring-blue-100'
          }`}
        >
          <div className={`absolute inset-[-6px] rounded-xl border-2 border-dotted ${selected ? 'border-slate-400/70' : hasItems ? 'border-slate-300/70' : 'border-blue-300/70'}`} />
          <div className="text-center text-[11px] font-black leading-4">
            <span className="block">{hasItems ? 'CPU' : 'CPU'}</span>
            <span className="block text-[9px] text-slate-300">AM5</span>
          </div>
          <span className="absolute -right-5 -top-5 h-12 w-12 rounded-full border-4 border-slate-700 bg-slate-950 ring-4 ring-slate-200" />
        </div>
        <SlotShapeLabel
          category={category}
          label={label}
          stateLabel={stateLabel}
          hasItems={hasItems}
          selected={selected}
          className="mt-3 w-fit"
        />
      </div>
    );
  }

  if (category === 'RAM') {
    const filledSlots = miniSlotFillCount(category, group);
    return (
      <div className="hidden h-full w-full lg:flex lg:flex-col lg:items-center lg:justify-center">
        <div
          data-testid="slot-shape-RAM"
          className={`relative flex h-[82%] w-36 justify-center gap-2 transition ${
            selected ? 'ring-4 ring-blue-100' : 'group-hover:ring-2 group-hover:ring-blue-100'
          }`}
        >
          {Array.from({ length: 4 }).map((_, index) => {
            const filled = index < filledSlots;
            return (
              <span
                key={index}
                data-testid={`slot-ram-${filled ? 'filled' : 'empty'}-stick-${index}`}
                className={`relative h-full w-7 rounded-md shadow-sm ${
                  filled
                    ? 'border border-slate-900 bg-slate-950'
                    : 'border border-dashed border-slate-300 bg-white/70'
                }`}
              >
                <span data-testid={`slot-ram-stick-${index}`} className="absolute inset-0 rounded-md" />
                {filled ? (
                  <>
                    {Array.from({ length: 5 }).map((_, moduleIndex) => (
                      <span key={moduleIndex} className="mx-auto mt-3 block h-8 w-4 rounded-sm bg-slate-700" />
                    ))}
                    <span className="absolute bottom-0 left-0 h-2 w-full rounded-b-md bg-orange-400" />
                  </>
                ) : index === filledSlots ? (
                  <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rotate-90 whitespace-nowrap text-[9px] font-black text-slate-400">DDR5 슬롯</span>
                ) : null}
              </span>
            );
          })}
        </div>
        <SlotShapeLabel
          category={category}
          label={label}
          stateLabel={stateLabel}
          hasItems={hasItems}
          selected={selected}
          className="mt-3 w-fit"
        >
          <MiniSlots category={category} filledCount={miniSlotFillCount(category, group)} />
        </SlotShapeLabel>
      </div>
    );
  }

  if (category === 'GPU') {
    return (
      <div className="hidden h-full w-full lg:flex lg:flex-col lg:justify-center">
        <div
          data-testid="slot-shape-GPU"
          className={`relative flex h-16 w-full items-center rounded-lg border-2 px-7 transition ${
            selected ? 'border-brand-blue bg-blue-50 ring-4 ring-blue-100' : hasItems ? 'border-blue-500 bg-white group-hover:border-brand-blue' : 'border-dashed border-brand-blue bg-blue-50/40 group-hover:bg-blue-50'
          }`}
        >
          <span data-testid="slot-mainboard-pcie-bar" className="absolute left-0 top-[-10px] h-2 w-full rounded-full bg-brand-blue" />
          <div className="flex items-center gap-3">
            <span className="h-11 w-11 rounded-full border-2 border-blue-300 bg-white/80" />
            <span className="h-11 w-11 rounded-full border-2 border-blue-300 bg-white/80" />
          </div>
          <div className="ml-6 text-left">
            <div className="text-xs font-black text-brand-blue">{hasItems ? 'GPU 장착 위치' : 'GPU 슬롯핏'}</div>
            <div className="mt-0.5 text-[10px] font-bold text-blue-500">선택하면 이 모양대로 꽂힙니다</div>
          </div>
        </div>
        <SlotShapeLabel
          category={category}
          label={label}
          stateLabel={stateLabel}
          hasItems={hasItems}
          selected={selected}
          className="mt-3 w-fit"
        />
      </div>
    );
  }

  if (category === 'STORAGE') {
    return (
      <div className="hidden h-full w-full lg:flex lg:flex-col lg:justify-center">
        <div
          data-testid="slot-shape-STORAGE"
          className={`relative block min-h-7 w-44 rounded-md border border-slate-700 bg-slate-800 transition ${
            selected ? 'ring-4 ring-blue-200' : 'group-hover:ring-2 group-hover:ring-blue-100'
          }`}
        >
          <span data-testid="slot-storage-m2" className="absolute inset-0 rounded-md" />
          <span className="absolute left-4 top-2 h-4 w-12 rounded bg-slate-600" />
          <span className="absolute left-20 top-2 h-4 w-10 rounded bg-slate-600" />
          <span className="absolute right-0 top-0 h-full w-4 rounded-r-md bg-orange-400" />
        </div>
        <SlotShapeLabel
          category={category}
          label={label}
          stateLabel={stateLabel}
          hasItems={hasItems}
          selected={selected}
          className="mt-3 w-fit"
        >
          <MiniSlots category={category} filledCount={miniSlotFillCount(category, group)} />
        </SlotShapeLabel>
      </div>
    );
  }

  return (
    <div className="hidden h-full w-full lg:flex lg:flex-col lg:justify-center">
      <div
        data-testid="slot-shape-PSU"
        className={`flex h-full w-full items-center rounded-lg bg-slate-950 px-5 text-white shadow-sm transition ${
          selected
            ? 'ring-4 ring-blue-200'
            : hasItems
              ? 'group-hover:ring-2 group-hover:ring-blue-100'
              : 'outline outline-2 outline-offset-2 outline-dashed outline-blue-300/80 group-hover:ring-2 group-hover:ring-blue-100'
        }`}
      >
        <span className="grid h-16 w-16 place-items-center rounded-full border-4 border-slate-600">
          <span className="h-4 w-4 rounded-full bg-slate-600" />
        </span>
        <span className="ml-8 grid w-24 grid-cols-5 gap-2">
          {Array.from({ length: 25 }).map((_, index) => <span key={index} className="h-1.5 w-1.5 rounded-full bg-slate-500" />)}
        </span>
      </div>
      <SlotShapeLabel
        category={category}
        label={label}
        stateLabel={stateLabel}
        hasItems={hasItems}
        selected={selected}
        className="mt-3 w-fit"
      />
    </div>
  );
}

function SlotShapeLabel({
  category,
  label,
  stateLabel,
  hasItems,
  selected,
  className = '',
  children
}: {
  category: PartCategory;
  label: string;
  stateLabel: string;
  hasItems: boolean;
  selected: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      data-testid={`slot-label-${category}`}
      className={`inline-flex items-center gap-2 rounded-full border bg-white/95 px-2.5 py-1 text-left shadow-sm transition ${
        selected ? 'border-brand-blue ring-2 ring-blue-100' : 'border-blue-100 group-hover:border-blue-300'
      } ${className}`}
    >
      <span className="shrink-0 text-[10px] font-black text-brand-blue">{label}</span>
      <span data-testid={`slot-state-${category}`} className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-black ${slotStateClass(hasItems, selected)}`}>
        {stateLabel}
      </span>
      {children}
    </div>
  );
}

function SlotCandidatePanel({
  category,
  group,
  pendingPartActionId,
  onClose,
  onAddPart,
  onRemovePart,
  onReplaceRepeatablePart
}: {
  category: PartCategory;
  group: SlotGroup;
  pendingPartActionId?: string | null;
  onClose: () => void;
  onAddPart: (part: PartRow) => void;
  onRemovePart: (partId: string) => void;
  onReplaceRepeatablePart: (oldPartId: string, part: PartRow) => void;
}) {
  const [sort, setSort] = useState<Exclude<PartSearchParams['sort'], 'category' | 'compatibility'>>('price_asc');
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<PartRow[]>([]);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const isRepeatable = REPEATABLE_CATEGORIES.has(category);
  const repeatableFillCount = miniSlotFillCount(category, group);
  const repeatableCapacity = VISUAL_SLOT_CAPACITY[category] ?? 0;
  const canAddRepeatableSlot = isRepeatable && repeatableCapacity > 0 && repeatableFillCount < repeatableCapacity;

  useEffect(() => {
    setPage(0);
    setItems([]);
    setReplaceTargetId(null);
  }, [category, sort]);

  useEffect(() => {
    if (canAddRepeatableSlot) {
      setReplaceTargetId(null);
      return;
    }
    if (!replaceTargetId && group.items.length > 0) {
      setReplaceTargetId(group.items[0]?.partId ?? null);
    }
  }, [canAddRepeatableSlot, group.items, replaceTargetId]);

  const { data, isFetching, isError } = useQuery({
    queryKey: ['slot-candidates', category, sort, page],
    queryFn: () => listParts({
      category,
      page,
      size: SLOT_PAGE_SIZE,
      sort,
      compatibilitySource: 'QUOTE_DRAFT_CURRENT'
    }),
    placeholderData: keepPreviousData
  });

  useEffect(() => {
    if (!data) {
      return;
    }
    setItems((current) => {
      const next = page === 0 ? data.items : [...current, ...data.items];
      const unique = new Map<string, PartRow>();
      next.forEach((item) => unique.set(item.id, item));
      return Array.from(unique.values());
    });
  }, [data, page]);

  const visibleCandidates = items.filter((item) => item.compatibility?.status !== 'FAIL' && !group.items.some((draftItem) => draftItem.partId === item.id));
  const hiddenFailExists = items.some((item) => item.compatibility?.status === 'FAIL');
  const hasMore = items.length < (data?.total ?? items.length);
  const label = slotCategoryLabel(category);

  const handleScroll = (event: UIEvent<HTMLDivElement>) => {
    const target = event.currentTarget;
    if (!hasMore || isFetching) {
      return;
    }
    if (target.scrollTop + target.clientHeight >= target.scrollHeight - 120) {
      setPage((current) => current + 1);
    }
  };

  const applyCandidate = (part: PartRow) => {
    if (isRepeatable && replaceTargetId) {
      onReplaceRepeatablePart(replaceTargetId, part);
      return;
    }
    onAddPart(part);
  };

  return (
    <aside
      data-testid="slot-candidate-panel"
      className="fixed inset-x-0 bottom-0 z-[70] max-h-[86vh] overflow-hidden rounded-t-xl border border-commerce-line bg-white shadow-2xl lg:static lg:max-h-none lg:rounded-none lg:border-y-0 lg:border-r-0 lg:shadow-none"
      aria-label={`${label} 후보 패널`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-commerce-line px-4 py-4">
        <div>
          <div className="text-xs font-black text-brand-blue">{label} 슬롯 편집</div>
          <h2 className="mt-1 text-lg font-black text-commerce-ink">{label} 후보</h2>
          <p className="mt-1 text-xs font-bold text-slate-500">호환됨과 간섭 주의 후보만 보여줍니다.</p>
        </div>
        <button
          type="button"
          aria-label="후보 패널 닫기"
          onClick={onClose}
          className="grid h-9 w-9 place-items-center rounded-md border border-commerce-line text-slate-500 hover:border-commerce-ink hover:text-commerce-ink"
        >
          <X size={17} />
        </button>
      </div>

      <div className="border-b border-commerce-line bg-slate-50 px-4 py-3">
        <label className="flex min-h-10 items-center gap-2 rounded-md border border-commerce-line bg-white px-3">
          <span className="text-xs font-black text-slate-500">정렬</span>
          <select
            aria-label="후보 정렬"
            value={sort}
            onChange={(event) => setSort(event.target.value as typeof sort)}
            className="min-w-0 flex-1 bg-transparent text-sm font-black text-commerce-ink outline-none"
          >
            <option value="price_asc">가격낮은순</option>
            <option value="price_desc">가격높은순</option>
            <option value="name">이름순</option>
          </select>
          <ChevronDown size={15} className="text-slate-400" />
        </label>
      </div>

      {!isRepeatable && group.representative ? (
        <div className="border-b border-commerce-line px-4 py-3">
          <div className="mb-2 text-xs font-black text-commerce-ink">현재 {label}</div>
          <CurrentSlotItem
            item={group.representative}
            pending={pendingPartActionId === group.representative.partId}
            onRemove={() => onRemovePart(group.representative!.partId)}
          />
        </div>
      ) : null}

      {isRepeatable && group.items.length > 0 ? (
        <div className="border-b border-commerce-line px-4 py-3">
          <div className="mb-2 text-xs font-black text-commerce-ink">현재 {label}</div>
          <div className="space-y-2">
            {canAddRepeatableSlot ? (
              <label className="flex items-start gap-2 rounded-md border border-blue-100 bg-blue-50 p-2 text-xs">
                <input
                  type="radio"
                  name={`${category}-replace-target`}
                  checked={replaceTargetId === null}
                  onChange={() => setReplaceTargetId(null)}
                  className="mt-1"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-black text-brand-blue">빈 {label} 슬롯에 추가</span>
                  <span className="mt-1 block font-bold text-slate-500">
                    {category === 'RAM' ? `DDR5 슬롯 ${repeatableFillCount}/${repeatableCapacity} 사용 중` : `슬롯 ${repeatableFillCount}/${repeatableCapacity} 사용 중`}
                  </span>
                </span>
              </label>
            ) : null}
            {group.items.map((item) => (
              <div key={item.partId} className="rounded-md border border-commerce-line bg-white p-2 text-xs">
                <label className="flex items-start gap-2">
                  <input
                    type="radio"
                    name={`${category}-replace-target`}
                    checked={replaceTargetId === item.partId}
                    onChange={() => setReplaceTargetId(item.partId)}
                    className="mt-1"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-black text-commerce-ink">{item.name}</span>
                    <span className="mt-1 block font-bold text-slate-500">{item.lineTotal.toLocaleString()}원 · 수량 {item.quantity}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`${item.name} 슬롯에서 제거`}
                    disabled={pendingPartActionId === item.partId}
                    onClick={() => onRemovePart(item.partId)}
                    className="rounded border border-red-100 px-2 py-1 font-black text-red-600 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
                  >
                    빼기
                  </button>
                </label>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div onScroll={handleScroll} className="max-h-[48vh] space-y-3 overflow-y-auto px-4 py-4 lg:max-h-[620px]">
        {hiddenFailExists ? (
          <div className="rounded-md border border-red-100 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">안 맞는 후보는 숨겼습니다.</div>
        ) : null}
        {isError ? (
          <StateMessage type="warn" title="후보를 불러오지 못했습니다." body="잠시 후 슬롯을 다시 선택해 주세요." />
        ) : null}
        {visibleCandidates.map((part) => (
          <CandidateCard
            key={part.id}
            part={part}
            pending={pendingPartActionId === part.id}
            onSelect={() => applyCandidate(part)}
          />
        ))}
        {!isFetching && visibleCandidates.length === 0 && !isError ? (
          <div className="rounded-md border border-dashed border-slate-300 p-4 text-sm font-bold text-slate-500">
            현재 조건에서 보여줄 후보가 없습니다.
          </div>
        ) : null}
        {isFetching ? <div className="py-3 text-center text-xs font-black text-brand-blue">후보를 불러오는 중입니다.</div> : null}
      </div>
    </aside>
  );
}

function CurrentSlotItem({ item, pending, onRemove }: { item: QuoteDraftItem; pending: boolean; onRemove: () => void }) {
  return (
    <div className="rounded-md border border-commerce-line bg-white p-3 text-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="line-clamp-2 font-black leading-5 text-commerce-ink">{item.name}</div>
          <div className="mt-1 font-bold text-slate-500">{item.manufacturer ?? '제조사 미상'} · 수량 {item.quantity}</div>
          <div className="mt-2 font-black text-brand-blue">{item.lineTotal.toLocaleString()}원</div>
        </div>
        <button
          type="button"
          aria-label={`${item.name} 슬롯에서 제거`}
          disabled={pending}
          onClick={onRemove}
          className="shrink-0 rounded border border-red-100 px-2 py-1 font-black text-red-600 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
        >
          {pending ? '빼는 중' : '빼기'}
        </button>
      </div>
    </div>
  );
}

function CandidateCard({ part, pending, onSelect }: { part: PartRow; pending: boolean; onSelect: () => void }) {
  const status = part.compatibility?.status ?? 'PASS';
  return (
    <article className="rounded-lg border border-commerce-line bg-white p-3 shadow-sm">
      <div className="flex gap-3">
        <img src={partImageUrl(part)} alt={`${part.name} 제품 사진`} className="h-16 w-16 shrink-0 rounded-md border border-commerce-line bg-slate-100 object-cover" />
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-start justify-between gap-2">
            <h3 className="line-clamp-2 text-sm font-black leading-5 text-commerce-ink">{part.name}</h3>
            <span className={`shrink-0 rounded px-2 py-1 text-[10px] font-black ${candidateStatusClass(status)}`}>
              {part.compatibility?.statusLabel ?? candidateStatusLabel(status)}
            </span>
          </div>
          <div className="text-xs font-bold text-slate-500">{part.manufacturer ?? '제조사 미상'}</div>
          <div className="mt-2 font-black text-brand-blue">{part.price.toLocaleString()}원</div>
        </div>
      </div>
      {part.compatibility?.summary ? <p className="mt-3 line-clamp-2 text-xs font-medium leading-5 text-slate-500">{part.compatibility.summary}</p> : null}
      <button
        type="button"
        aria-label={`${part.name} 슬롯에 장착`}
        disabled={pending}
        onClick={onSelect}
        className="mt-3 flex min-h-10 w-full items-center justify-center rounded-md bg-commerce-ink px-3 text-sm font-black text-white hover:bg-slate-700 disabled:cursor-wait disabled:bg-slate-400"
      >
        {pending ? '장착 중' : '슬롯에 장착'}
      </button>
    </article>
  );
}

function SlotStatusBar({
  quoteDraft,
  totalPrice,
  filledCount,
  missingCount,
  saveStatus,
  onSaveDraft
}: {
  quoteDraft?: QuoteDraft;
  totalPrice: number;
  filledCount: number;
  missingCount: number;
  saveStatus: 'idle' | 'pending' | 'success' | 'error';
  onSaveDraft: (draft: QuoteDraft) => void;
}) {
  return (
    <div data-testid="slot-status-bar" className="border-t border-commerce-line bg-white p-4">
      {missingCount > 0 ? (
        <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800">
          미장착 슬롯 {missingCount}개가 있습니다. 그래도 저장하거나 구매 페이지로 이동할 수 있습니다.
        </div>
      ) : null}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-slate-100 px-3 py-2 text-sm font-black text-commerce-ink">총액 {totalPrice.toLocaleString()}원</span>
          <span className="rounded-md bg-blue-50 px-3 py-2 text-sm font-black text-brand-blue">장착 {filledCount}/8</span>
        </div>
        <div className="grid gap-2 sm:flex">
          <button
            type="button"
            disabled={!quoteDraft || saveStatus === 'pending'}
            onClick={() => quoteDraft ? onSaveDraft(quoteDraft) : undefined}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-brand-blue px-4 text-sm font-black text-white hover:bg-blue-700 disabled:cursor-wait disabled:bg-slate-400"
          >
            <FolderPlus size={17} />
            {saveStatus === 'pending' ? '저장 중' : '내 견적함 저장'}
          </button>
          <Link to="/checkout" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-commerce-line bg-white px-4 text-sm font-black text-commerce-ink hover:border-commerce-ink">
            <ShoppingCart size={17} className="text-commerce-amber" />
            구매하기
          </Link>
        </div>
      </div>
      {saveStatus === 'success' ? (
        <div className="mt-3 flex flex-col gap-2 rounded-md border border-emerald-100 bg-emerald-50 px-3 py-3 text-sm font-bold text-emerald-700 sm:flex-row sm:items-center sm:justify-between">
          <span>내 견적함에 추가했습니다.</span>
          <Link to="/my/quotes" className="font-black underline">내 견적함 보기</Link>
        </div>
      ) : null}
      {saveStatus === 'error' ? (
        <div className="mt-3">
          <StateMessage type="warn" title="내 견적함 추가 실패" body="현재 견적을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요." />
        </div>
      ) : null}
    </div>
  );
}

function PartGlyph({ category, filled }: { category: PartCategory; filled: boolean }) {
  const base = filled ? 'border-brand-blue bg-blue-50 text-brand-blue' : 'border-blue-300 bg-white/70 text-blue-300';
  if (category === 'CPU') {
    return (
      <div data-testid="slot-silhouette-CPU" className={`relative grid h-16 w-16 shrink-0 place-items-center rounded-lg border-2 ${base}`}>
        <div className="absolute inset-1 rounded-md border border-current/30" />
        <div className="grid h-11 w-11 grid-cols-3 gap-1 rounded-md bg-current/10 p-2">
          {Array.from({ length: 9 }).map((_, index) => <span key={index} className="rounded-sm bg-current opacity-50" />)}
        </div>
      </div>
    );
  }
  if (category === 'RAM') {
    return (
      <div data-testid="slot-silhouette-RAM" className={`flex h-20 w-12 shrink-0 gap-1 rounded-md border-2 p-1 ${base}`}>
        {Array.from({ length: 4 }).map((_, index) => <span key={index} className="h-full flex-1 rounded-sm bg-current opacity-50" />)}
      </div>
    );
  }
  if (category === 'GPU') {
    return (
      <div data-testid="slot-silhouette-GPU" className={`flex h-12 w-24 shrink-0 items-center justify-around rounded-lg border-2 ${base}`}>
        <span className="h-7 w-7 rounded-full border-2 border-current" />
        <span className="h-7 w-7 rounded-full border-2 border-current" />
        <span className="h-8 w-2 rounded bg-current opacity-60" />
      </div>
    );
  }
  if (category === 'MOTHERBOARD') {
    return (
      <div data-testid="slot-silhouette-MOTHERBOARD" className={`relative h-16 w-16 shrink-0 rounded-lg border-2 ${base}`}>
        <span className="absolute left-2 top-2 h-5 w-5 rounded border border-current" />
        <span className="absolute bottom-2 left-2 h-2 w-10 rounded bg-current opacity-50" />
        <span className="absolute right-2 top-2 h-10 w-2 rounded bg-current opacity-40" />
      </div>
    );
  }
  if (category === 'STORAGE') {
    return (
      <div data-testid="slot-silhouette-STORAGE" className={`h-10 w-24 shrink-0 rounded-md border-2 ${base}`}>
        <div className="m-2 h-2 rounded bg-current opacity-40" />
        <div className="mx-2 h-2 w-10 rounded bg-current opacity-20" />
      </div>
    );
  }
  if (category === 'PSU') {
    return (
      <div data-testid="slot-silhouette-PSU" className={`flex h-16 w-24 shrink-0 items-center gap-3 rounded-md border-2 p-2 ${base}`}>
        <span className="h-10 w-10 rounded-full border-4 border-current opacity-60" />
        <span className="grid flex-1 grid-cols-4 gap-1">
          {Array.from({ length: 16 }).map((_, index) => <span key={index} className="h-1.5 rounded-full bg-current opacity-40" />)}
        </span>
      </div>
    );
  }
  if (category === 'CASE') {
    return (
      <div data-testid="slot-silhouette-CASE" className={`h-16 w-14 shrink-0 rounded-md border-2 ${base}`}>
        <div className="m-2 h-10 rounded border border-current opacity-60" />
      </div>
    );
  }
  return (
    <div data-testid="slot-silhouette-COOLER" className={`flex h-14 w-28 shrink-0 items-center justify-around rounded-md border-2 ${base}`}>
      {Array.from({ length: 3 }).map((_, index) => <span key={index} className="h-9 w-9 rounded-full border-4 border-current opacity-70" />)}
    </div>
  );
}

function MiniSlots({ category, filledCount, includeTestIds = true }: { category: PartCategory; filledCount: number; includeTestIds?: boolean }) {
  const total = category === 'RAM' ? 4 : 2;
  return (
    <div className="mt-2 flex gap-1">
      {Array.from({ length: total }).map((_, index) => (
        <span
          key={index}
          data-testid={includeTestIds ? `slot-mini-${category}-${index}` : undefined}
          className={`h-2 flex-1 rounded-full ${index < filledCount ? 'bg-brand-blue' : 'bg-slate-200'}`}
        />
      ))}
    </div>
  );
}

function MetricPill({ label, value, tone = 'default' }: { label: string; value: string; tone?: 'default' | 'ok' | 'warn' }) {
  const toneClass = tone === 'ok'
    ? 'border-emerald-100 bg-emerald-50 text-emerald-700'
    : tone === 'warn'
      ? 'border-amber-100 bg-amber-50 text-amber-700'
      : 'border-commerce-line bg-slate-50 text-commerce-ink';
  return (
    <div className={`rounded-md border px-3 py-2 ${toneClass}`}>
      <div className="text-[11px] font-bold text-slate-500">{label}</div>
      <div className="font-black">{value}</div>
    </div>
  );
}

function buildSlotGroups(items: QuoteDraftItem[]) {
  return SLOT_CATEGORIES.reduce((groups, category) => {
    const categoryItems = items.filter((item) => item.category === category);
    groups[category] = {
      category,
      items: categoryItems,
      total: categoryItems.reduce((sum, item) => sum + item.lineTotal, 0),
      quantity: categoryItems.reduce((sum, item) => sum + item.quantity, 0),
      representative: categoryItems[0]
    };
    return groups;
  }, {} as Record<PartCategory, SlotGroup>);
}

function displaySlotName(group: SlotGroup) {
  const representative = group.representative;
  if (!representative) {
    return '';
  }
  if (group.items.length > 1) {
    return `${representative.name} 외 ${group.items.length - 1}개`;
  }
  if (group.quantity > 1) {
    return `${representative.name} · 수량 ${group.quantity}`;
  }
  return representative.name;
}

function miniSlotFillCount(category: PartCategory, group: SlotGroup) {
  if (category === 'RAM') {
    const moduleCount = group.items.reduce((sum, item) => sum + numberAttr(item.attributes?.moduleCount, item.quantity), 0);
    return Math.min(4, Math.max(0, moduleCount));
  }
  if (category === 'STORAGE') {
    return Math.min(2, group.items.length);
  }
  return 0;
}

function numberAttr(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function slotStyle(category: PartCategory, override?: SlotBoardLayoutPosition) {
  const layout = override ?? DEFAULT_SLOT_BOARD_LAYOUT[category];
  return {
    '--slot-left': `${layout.x}%`,
    '--slot-top': `${layout.y}%`,
    '--slot-width': `${layout.width}%`,
    '--slot-height': `${layout.height}%`
  } as CSSProperties;
}

function slotLayerClass(category: PartCategory) {
  if (category === 'CASE') {
    return 'lg:z-0';
  }
  if (category === 'MOTHERBOARD') {
    return 'lg:z-10';
  }
  if (category === 'COOLER' || category === 'PSU') {
    return 'lg:z-30';
  }
  return 'lg:z-20';
}

function slotSurfaceClass(category: PartCategory, hasItems: boolean, selected: boolean) {
  if (!hasItems) {
    return selected ? 'bg-blue-50/95' : 'bg-blue-50/70';
  }
  if (category === 'COOLER' || category === 'PSU') {
    return selected ? 'bg-slate-900 text-white' : 'bg-slate-900 text-white hover:bg-slate-800';
  }
  if (category === 'MOTHERBOARD') {
    return selected ? 'bg-blue-50/95' : 'bg-blue-50/80';
  }
  return selected ? 'bg-white' : 'bg-white hover:bg-blue-50/40';
}

function slotStateClass(hasItems: boolean, selected: boolean) {
  if (hasItems) {
    return 'bg-emerald-50 text-emerald-700';
  }
  if (selected) {
    return 'bg-blue-600 text-white';
  }
  return 'bg-blue-50 text-brand-blue';
}

function slotLabelClass(category: PartCategory, hasItems: boolean) {
  if (hasItems && (category === 'COOLER' || category === 'PSU')) {
    return 'text-blue-200';
  }
  return 'text-brand-blue';
}

function slotHelperClass(category: PartCategory, hasItems: boolean) {
  if (hasItems && (category === 'COOLER' || category === 'PSU')) {
    return 'text-slate-300';
  }
  return 'text-slate-500';
}

function slotContentClass(category: PartCategory) {
  const base = 'flex h-full min-h-[72px] gap-3';
  if (category === 'CASE') {
    return `${base} items-center`;
  }
  if (category === 'MOTHERBOARD') {
    return `${base} items-start lg:p-3`;
  }
  if (category === 'GPU') {
    return `${base} items-center lg:flex-row`;
  }
  if (category === 'COOLER' || category === 'PSU') {
    return `${base} items-center`;
  }
  return `${base} items-center`;
}

function emptySlotTitle(category: PartCategory, label: string) {
  if (category === 'GPU') {
    return 'GPU 슬롯핏';
  }
  if (category === 'COOLER') {
    return '쿨러 실루엣';
  }
  if (category === 'STORAGE') {
    return 'SSD 슬롯';
  }
  return `${label} 슬롯`;
}

function slotHelperText(category: PartCategory, hasItems: boolean, selected: boolean) {
  if (selected) {
    return '오른쪽 후보 패널에서 교체';
  }
  if (hasItems) {
    return '장착 완료';
  }
  if (category === 'GPU') {
    return '후보를 선택하면 이 자리로 장착';
  }
  return '후보 선택 대기';
}

function slotCategoryLabel(category: PartCategory) {
  if (category === 'STORAGE') {
    return 'SSD';
  }
  return PART_CATEGORY_LABELS[category] ?? category;
}

function candidateStatusClass(status: 'PASS' | 'WARN' | 'FAIL') {
  if (status === 'WARN') {
    return 'bg-amber-50 text-amber-700';
  }
  if (status === 'FAIL') {
    return 'bg-red-50 text-red-700';
  }
  return 'bg-emerald-50 text-emerald-700';
}

function candidateStatusLabel(status: 'PASS' | 'WARN' | 'FAIL') {
  if (status === 'WARN') {
    return '간섭 주의';
  }
  if (status === 'FAIL') {
    return '안 맞음';
  }
  return '호환됨';
}

function isPartCategory(value: string): value is PartCategory {
  return SLOT_CATEGORIES.includes(value as PartCategory);
}
