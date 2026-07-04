import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronDown, FolderPlus, ShoppingCart, X } from 'lucide-react';
import { type CSSProperties, type UIEvent, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { StateMessage } from '../../../components/ui';
import { PART_CATEGORY_LABELS, type PartCategory } from '../../quote/aiSelection';
import { partImageUrl } from '../partDisplay';
import { listParts } from '../partsApi';
import type { PartRow, PartSearchParams, QuoteDraft, QuoteDraftItem } from '../types';

const SLOT_CATEGORIES: PartCategory[] = ['CPU', 'MOTHERBOARD', 'RAM', 'GPU', 'STORAGE', 'PSU', 'CASE', 'COOLER'];
const SLOT_PAGE_SIZE = 20;
const REPEATABLE_CATEGORIES = new Set<PartCategory>(['RAM', 'STORAGE']);

const slotLayout: Record<PartCategory, { left: string; top: string; width: string; height: string }> = {
  CASE: { left: '68%', top: '5%', width: '28%', height: '14%' },
  COOLER: { left: '6%', top: '5%', width: '58%', height: '11%' },
  MOTHERBOARD: { left: '6%', top: '21%', width: '64%', height: '50%' },
  CPU: { left: '13%', top: '34%', width: '25%', height: '19%' },
  RAM: { left: '43%', top: '30%', width: '21%', height: '29%' },
  GPU: { left: '11%', top: '58%', width: '55%', height: '13%' },
  STORAGE: { left: '10%', top: '74%', width: '32%', height: '10%' },
  PSU: { left: '6%', top: '85%', width: '38%', height: '12%' }
};

type SlotBoardProps = {
  quoteDraft?: QuoteDraft;
  hasToken: boolean;
  isLoading?: boolean;
  isError?: boolean;
  activeCategory?: string;
  pendingPartActionId?: string | null;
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

  useEffect(() => {
    setSelectedCategory(normalizedActiveCategory);
  }, [normalizedActiveCategory]);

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

  const slotGroups = useMemo(() => buildSlotGroups(quoteDraft?.items ?? []), [quoteDraft?.items]);
  const filledCount = SLOT_CATEGORIES.filter((category) => slotGroups[category].items.length > 0).length;
  const missingCount = SLOT_CATEGORIES.length - filledCount;
  const totalPrice = quoteDraft?.totalPrice ?? 0;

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
            <div className="text-xs font-black text-brand-blue">Self quote assembly board</div>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-commerce-ink">셀프 견적 슬롯 보드</h1>
            <p className="mt-1 max-w-3xl break-keep text-sm leading-6 text-slate-500">
              부품을 실제 조립 위치에 꽂아 보면서 호환 후보를 바로 교체합니다.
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
        <div className="bg-[#f6f7f9] p-4 sm:p-5">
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
              className="grid gap-3 lg:relative lg:mx-auto lg:aspect-[660/646] lg:max-w-[860px] lg:grid-none"
              aria-label="셀프 견적 조립 슬롯"
            >
              {SLOT_CATEGORIES.map((category) => (
                <PartSlot
                  key={category}
                  category={category}
                  group={slotGroups[category]}
                  selected={selectedCategory === category}
                  pendingPartActionId={pendingPartActionId}
                  onSelect={() => selectSlot(category)}
                  onRemove={onRemovePart}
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
  onSelect,
  onRemove
}: {
  category: PartCategory;
  group: SlotGroup;
  selected: boolean;
  pendingPartActionId?: string | null;
  onSelect: () => void;
  onRemove: (partId: string) => void;
}) {
  const label = slotCategoryLabel(category);
  const representative = group.representative;
  const hasItems = group.items.length > 0;
  const displayName = representative ? displaySlotName(group) : `+ ${label} 선택`;
  const displayPrice = group.total > 0 ? `${group.total.toLocaleString()}원` : '대기 중';
  const style = slotStyle(category);

  return (
    <button
      type="button"
      data-testid={`slot-${category}`}
      onClick={onSelect}
      style={style}
      className={`group relative min-h-[108px] overflow-hidden rounded-lg border bg-white p-3 text-left shadow-sm transition focus:outline-none focus:ring-4 focus:ring-blue-100 lg:absolute lg:left-[var(--slot-left)] lg:top-[var(--slot-top)] lg:h-[var(--slot-height)] lg:w-[var(--slot-width)] ${
        selected
          ? 'border-brand-blue ring-4 ring-blue-100'
          : hasItems
            ? 'border-blue-100 hover:border-brand-blue'
            : 'border-dashed border-brand-blue/70 bg-blue-50/70 hover:bg-blue-50'
      } ${slotLayerClass(category)}`}
      aria-label={`${label} 슬롯 ${hasItems ? displayName : '부품 선택'}`}
    >
      <div className={slotContentClass(category)}>
        <PartGlyph category={category} filled={hasItems} />
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[11px] font-black text-brand-blue">{label}</span>
            {hasItems ? <span className="rounded bg-emerald-50 px-2 py-1 text-[10px] font-black text-emerald-700">장착됨</span> : null}
          </div>
          <div className={`line-clamp-2 text-sm font-black leading-5 ${hasItems ? 'text-commerce-ink' : 'text-brand-blue'}`}>
            {displayName}
          </div>
          <div className="mt-1 text-xs font-black text-slate-500">{displayPrice}</div>
          {category === 'RAM' || category === 'STORAGE' ? (
            <MiniSlots category={category} filledCount={miniSlotFillCount(category, group)} />
          ) : null}
        </div>
      </div>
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
          className="absolute right-3 top-3 hidden rounded-md border border-red-100 bg-white px-2 py-1 text-[11px] font-black text-red-600 shadow-sm hover:border-red-200 hover:bg-red-50 group-hover:inline-flex group-focus:inline-flex"
        >
          {pendingPartActionId === representative.partId ? '빼는 중' : '빼기'}
        </span>
      ) : null}
    </button>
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

  useEffect(() => {
    setPage(0);
    setItems([]);
    setReplaceTargetId(null);
  }, [category, sort]);

  useEffect(() => {
    if (!replaceTargetId && group.items.length > 0) {
      setReplaceTargetId(group.items[0]?.partId ?? null);
    }
  }, [group.items, replaceTargetId]);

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

      {isRepeatable && group.items.length > 0 ? (
        <div className="border-b border-commerce-line px-4 py-3">
          <div className="mb-2 text-xs font-black text-commerce-ink">현재 {label}</div>
          <div className="space-y-2">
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
    return <div className={`grid h-14 w-14 shrink-0 grid-cols-3 gap-1 rounded-lg border-2 p-2 ${base}`}>{Array.from({ length: 9 }).map((_, index) => <span key={index} className="rounded-sm bg-current opacity-50" />)}</div>;
  }
  if (category === 'RAM') {
    return <div className={`flex h-16 w-12 shrink-0 gap-1 rounded-md border-2 p-1 ${base}`}>{Array.from({ length: 4 }).map((_, index) => <span key={index} className="h-full flex-1 rounded-sm bg-current opacity-50" />)}</div>;
  }
  if (category === 'GPU') {
    return <div className={`flex h-12 w-20 shrink-0 items-center justify-around rounded-lg border-2 ${base}`}><span className="h-6 w-6 rounded-full border-2 border-current" /><span className="h-6 w-6 rounded-full border-2 border-current" /></div>;
  }
  if (category === 'MOTHERBOARD') {
    return <div className={`relative h-16 w-16 shrink-0 rounded-lg border-2 ${base}`}><span className="absolute left-2 top-2 h-5 w-5 rounded border border-current" /><span className="absolute bottom-2 left-2 h-2 w-10 rounded bg-current opacity-50" /><span className="absolute right-2 top-2 h-10 w-2 rounded bg-current opacity-40" /></div>;
  }
  if (category === 'STORAGE') {
    return <div className={`h-10 w-20 shrink-0 rounded-md border-2 ${base}`}><div className="m-2 h-2 rounded bg-current opacity-40" /></div>;
  }
  if (category === 'PSU') {
    return <div className={`grid h-14 w-16 shrink-0 grid-cols-3 gap-1 rounded-md border-2 p-2 ${base}`}>{Array.from({ length: 9 }).map((_, index) => <span key={index} className="rounded-full bg-current opacity-45" />)}</div>;
  }
  if (category === 'CASE') {
    return <div className={`h-16 w-12 shrink-0 rounded-md border-2 ${base}`}><div className="m-2 h-10 rounded border border-current opacity-60" /></div>;
  }
  return <div className={`h-14 w-14 shrink-0 rounded-full border-2 ${base}`}><div className="m-3 h-7 w-7 rounded-full border-2 border-current" /></div>;
}

function MiniSlots({ category, filledCount }: { category: PartCategory; filledCount: number }) {
  const total = category === 'RAM' ? 4 : 2;
  return (
    <div className="mt-2 flex gap-1">
      {Array.from({ length: total }).map((_, index) => (
        <span
          key={index}
          data-testid={`slot-mini-${category}-${index}`}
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

function slotStyle(category: PartCategory) {
  const layout = slotLayout[category];
  return {
    '--slot-left': layout.left,
    '--slot-top': layout.top,
    '--slot-width': layout.width,
    '--slot-height': layout.height
  } as CSSProperties;
}

function slotLayerClass(category: PartCategory) {
  if (category === 'CASE') {
    return 'lg:z-10';
  }
  if (category === 'MOTHERBOARD') {
    return 'lg:z-5';
  }
  return 'lg:z-10';
}

function slotContentClass(category: PartCategory) {
  const base = 'flex h-full min-h-[84px] gap-3';
  if (category === 'CASE') {
    return `${base} items-center`;
  }
  if (category === 'MOTHERBOARD') {
    return `${base} items-center lg:absolute lg:left-4 lg:top-4 lg:h-auto lg:min-h-0 lg:w-[54%]`;
  }
  return `${base} items-center`;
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
