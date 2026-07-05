import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCircle2, FolderPlus, PackageCheck, Search, ShoppingCart, SlidersHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { CategorySidebar, DataTable, Panel, Screen, StateMessage } from '../../../components/ui';
import { AUTH_CHANGED_EVENT, getToken } from '../../../lib/api';
import { BuildDependencyGraph } from '../../quote/components/BuildDependencyGraph';
import {
  AI_SELECTED_BUILD_CHANGED_EVENT,
  PART_CATEGORY_LABELS,
  clearSelectedAiBuild,
  readSelectedAiBuild,
  type AiBuildItem,
  type AiRecommendedBuild,
  type BuildGraphFocus,
  type PartCategory,
  type AiSelectedBuild
} from '../../quote/aiSelection';
import { resolveBuildGraph, saveBuildFromChat } from '../../quote/quoteApi';
import { partImageUrl, partShortSpec } from '../partDisplay';
import { SlotBoard } from '../components/SlotBoard';
import { deleteQuoteDraftItem, getCurrentQuoteDraft, getDefaultSlotBoardLayout, getPartPriceHistory, listParts, patchQuoteDraftItem, putQuoteDraftItem } from '../partsApi';
import type { PartRow, PartSearchParams, QuoteDraft, QuoteDraftItem } from '../types';

const selfQuoteCategories = [
  { label: '셀프 견적', value: '' },
  { label: 'CPU', value: 'CPU' },
  { label: '메인보드', value: 'MOTHERBOARD' },
  { label: 'RAM', value: 'RAM' },
  { label: 'GPU', value: 'GPU' },
  { label: 'SSD', value: 'STORAGE' },
  { label: '파워', value: 'PSU' },
  { label: '케이스', value: 'CASE' },
  { label: '쿨러', value: 'COOLER' }
];

const PAGE_SIZE = 20;

export function SelfQuotePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCategory = normalizeCategory(searchParams.get('category'));
  const initialQuery = searchParams.get('q') ?? '';
  const [category, setCategory] = useState<string>(() => initialCategory);
  const [query, setQuery] = useState(() => initialQuery);
  const [sort, setSort] = useState<PartSearchParams['sort']>(() => defaultSortForCategory(initialCategory));
  const [page, setPage] = useState(() => normalizePage(searchParams.get('page')));
  const [aiBuild, setAiBuild] = useState<AiSelectedBuild | null>(() => readSelectedAiBuild());
  const [pendingPartActionId, setPendingPartActionId] = useState<string | null>(null);
  const hasToken = Boolean(getToken());
  const { data: quoteDraft, isError: isQuoteDraftError, isLoading: isQuoteDraftLoading } = useQuery({
    queryKey: ['quote-draft', 'current'],
    queryFn: getCurrentQuoteDraft,
    enabled: hasToken
  });
  const { data: slotBoardLayout } = useQuery({
    queryKey: ['slot-board-layout', 'default'],
    queryFn: getDefaultSlotBoardLayout,
    enabled: hasToken,
    staleTime: 5 * 60 * 1000
  });
  const addMutation = useMutation({
    mutationFn: ({ partId, quantity }: { partId: string; quantity: number }) => putQuoteDraftItem(partId, quantity),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quote-draft', 'current'] })
  });
  const deleteMutation = useMutation({
    mutationFn: (partId: string) => deleteQuoteDraftItem(partId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quote-draft', 'current'] })
  });
  const replaceMutation = useMutation({
    mutationFn: async ({ oldPartId, partId }: { oldPartId: string; partId: string }) => {
      await deleteQuoteDraftItem(oldPartId);
      return putQuoteDraftItem(partId, 1);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quote-draft', 'current'] })
  });
  const quantityMutation = useMutation({
    mutationFn: ({ partId, quantity }: { partId: string; quantity: number }) => patchQuoteDraftItem(partId, quantity),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quote-draft', 'current'] })
  });
  const saveQuoteMutation = useMutation({
    mutationFn: (draft: QuoteDraft) => saveBuildFromChat({
      sourceBuildId: selfQuoteBuildId(draft),
      lastUserMessage: '셀프 견적에서 저장',
      build: quoteDraftToRecommendedBuild(draft)
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['build-history'] })
  });
  const draftItems = quoteDraft?.items ?? [];
  const selectedTotal = quoteDraft?.totalPrice ?? 0;

  useEffect(() => {
    const nextCategory = normalizeCategory(searchParams.get('category'));
    setCategory((current) => {
      if (current === nextCategory) {
        return current;
      }
      setSort(defaultSortForCategory(nextCategory));
      return nextCategory;
    });
    const nextPage = normalizePage(searchParams.get('page'));
    setPage((current) => current === nextPage ? current : nextPage);
    const nextQuery = searchParams.get('q') ?? '';
    setQuery((current) => current === nextQuery ? current : nextQuery);
  }, [searchParams]);

  const selectCategory = (nextCategory: string) => {
    const normalizedCategory = normalizeCategory(nextCategory);
    setCategory(normalizedCategory);
    setSort(defaultSortForCategory(normalizedCategory));
    setPage(0);
    setSearchParams((current) => {
      const nextParams = new URLSearchParams(current);
      if (normalizedCategory) {
        nextParams.set('category', normalizedCategory);
      } else {
        nextParams.delete('category');
      }
      nextParams.delete('page');
      return nextParams;
    });
  };

  const updateQuery = (nextQuery: string) => {
    setQuery(nextQuery);
    setPage(0);
    setSearchParams((current) => {
      const nextParams = new URLSearchParams(current);
      const trimmedQuery = nextQuery.trim();
      if (trimmedQuery) {
        nextParams.set('q', trimmedQuery);
      } else {
        nextParams.delete('q');
      }
      nextParams.delete('page');
      return nextParams;
    });
  };

  const updateSort = (nextSort: PartSearchParams['sort']) => {
    setSort(nextSort);
    setPage(0);
    setSearchParams((current) => {
      const nextParams = new URLSearchParams(current);
      nextParams.delete('page');
      return nextParams;
    });
  };

  useEffect(() => {
    const syncSelectedBuild = () => setAiBuild(readSelectedAiBuild());
    window.addEventListener(AI_SELECTED_BUILD_CHANGED_EVENT, syncSelectedBuild);
    window.addEventListener(AUTH_CHANGED_EVENT, syncSelectedBuild);
    window.addEventListener('storage', syncSelectedBuild);
    return () => {
      window.removeEventListener(AI_SELECTED_BUILD_CHANGED_EVENT, syncSelectedBuild);
      window.removeEventListener(AUTH_CHANGED_EVENT, syncSelectedBuild);
      window.removeEventListener('storage', syncSelectedBuild);
    };
  }, []);

  const addPart = (part: PartRow) => {
    if (!hasToken) {
      navigate(`/login?redirect=${encodeURIComponent(`${location.pathname}${location.search}`)}`);
      return;
    }
    setPendingPartActionId(part.id);
    addMutation.mutate(
      { partId: part.id, quantity: 1 },
      { onSettled: () => setPendingPartActionId(null) }
    );
  };

  const replaceRepeatablePart = (oldPartId: string, part: PartRow) => {
    if (!hasToken) {
      navigate(`/login?redirect=${encodeURIComponent(`${location.pathname}${location.search}`)}`);
      return;
    }
    setPendingPartActionId(part.id);
    replaceMutation.mutate(
      { oldPartId, partId: part.id },
      { onSettled: () => setPendingPartActionId(null) }
    );
  };

  const removePart = (partId: string) => {
    if (!hasToken) {
      navigate(`/login?redirect=${encodeURIComponent(`${location.pathname}${location.search}`)}`);
      return;
    }
    setPendingPartActionId(partId);
    deleteMutation.mutate(partId, {
      onSettled: () => setPendingPartActionId(null)
    });
  };

  const updateQuantity = (partId: string, quantity: number) => {
    if (!hasToken) {
      navigate(`/login?redirect=${encodeURIComponent(`${location.pathname}${location.search}`)}`);
      return;
    }
    quantityMutation.mutate({ partId, quantity });
  };

  return (
    <Screen>
      <div className="space-y-5">
        <section className="panel px-5 py-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-black text-brand-blue">
                <ShoppingCart size={15} />
                셀프 견적
              </div>
              <h1 className="mt-1 text-xl font-black tracking-tight text-commerce-ink sm:text-2xl">부품을 고르고 견적 장바구니에 담으세요</h1>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">슬롯을 눌러 호환 후보를 보고, 현재 견적을 조립 보드 위에서 바로 교체합니다.</p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <div className="rounded-md border border-commerce-line bg-slate-50 px-3 py-2">
                <span className="font-black text-commerce-ink">{draftItems.length}</span>
                <span className="ml-1 text-slate-500">선택</span>
              </div>
            </div>
          </div>
        </section>

        {aiBuild ? (
          <AiSelectedBuildPanel
            build={aiBuild}
            draftItems={draftItems}
            currentTotal={selectedTotal}
            onClear={() => {
              clearSelectedAiBuild();
              setAiBuild(null);
            }}
          />
        ) : null}

        <SlotBoard
          quoteDraft={quoteDraft}
          hasToken={hasToken}
          isLoading={hasToken && isQuoteDraftLoading}
          isError={isQuoteDraftError}
          activeCategory={category}
          pendingPartActionId={pendingPartActionId}
          layoutPositions={slotBoardLayout?.positions}
          saveStatus={saveQuoteMutation.isPending ? 'pending' : saveQuoteMutation.isSuccess ? 'success' : saveQuoteMutation.isError ? 'error' : 'idle'}
          onSelectCategory={selectCategory}
          onAddPart={addPart}
          onRemovePart={removePart}
          onReplaceRepeatablePart={replaceRepeatablePart}
          onSaveDraft={(draft) => saveQuoteMutation.mutate(draft)}
          loginHref={`/login?redirect=${encodeURIComponent(`${location.pathname}${location.search}`)}`}
        />
      </div>
    </Screen>
  );
}

function AiSelectedBuildPanel({
  build,
  draftItems,
  currentTotal,
  onClear
}: {
  build: AiSelectedBuild;
  draftItems: QuoteDraftItem[];
  currentTotal: number;
  onClear: () => void;
}) {
  const displayItems = build.items.map((item) => createAiBuildDisplayItem(item, draftItems));
  const reflectedCount = displayItems.filter((item) => item.status !== '미반영').length;
  const appliedPartCategories = build.appliedPartCategories ?? [];
  const initialTotalDiffers = build.totalPrice > 0 && currentTotal !== build.totalPrice;

  return (
    <section data-testid="ai-selected-build-panel" className="panel overflow-hidden border-blue-100 bg-blue-50/60">
      <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="rounded bg-commerce-ink px-2 py-1 text-[11px] font-black text-white">AI 선택</span>
            <span className="rounded bg-white px-2 py-1 text-[11px] font-black text-brand-blue">실제 장바구니 적용 기록</span>
            {appliedPartCategories.map((category) => (
              <span key={category} className="rounded bg-blue-50 px-2 py-1 text-[11px] font-black text-brand-blue">
                {PART_CATEGORY_LABELS[category]} 반영됨
              </span>
            ))}
            {reflectedCount > 0 ? <span className="rounded bg-emerald-50 px-2 py-1 text-[11px] font-black text-emerald-700">현재 견적 {reflectedCount}개 반영</span> : null}
          </div>
          <h2 className="text-xl font-black text-commerce-ink">AI 선택 조합</h2>
          <p className="mt-2 max-w-3xl break-keep text-sm leading-6 text-slate-600">
            {build.title} · {build.summary} AI로 시작한 조합을 현재 견적 장바구니 기준으로 보여줍니다.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-md bg-white px-4 py-3 text-right">
            <div className="text-xs font-bold text-slate-500">현재 견적 합계</div>
            <div data-testid="ai-selected-build-current-total" className="text-lg font-black text-commerce-sale">{currentTotal.toLocaleString()}원</div>
            {initialTotalDiffers ? (
              <div className="mt-1 text-[11px] font-bold text-slate-400">최초 AI 조합: {build.totalPrice.toLocaleString()}원</div>
            ) : null}
          </div>
          <button
            type="button"
            aria-label="AI 선택 조합 비우기"
            onClick={onClear}
            className="grid h-10 w-10 place-items-center rounded-md border border-commerce-line bg-white text-slate-600 hover:border-commerce-sale hover:text-commerce-sale"
          >
            <X size={17} />
          </button>
        </div>
      </div>

      <div className="grid gap-3 border-t border-blue-100 bg-white/75 p-5 md:grid-cols-2 xl:grid-cols-4">
        {displayItems.map((item) => {
          const categoryLabel = PART_CATEGORY_LABELS[item.category] ?? item.category;
          return (
            <div key={item.key} className="rounded-lg border border-commerce-line bg-white p-3 text-xs">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="rounded bg-slate-100 px-2 py-1 font-black text-slate-700">{categoryLabel}</span>
                <span className={`rounded px-2 py-1 font-black ${aiStatusClass(item.status)}`}>
                  {item.status}
                </span>
              </div>
              <div className="min-h-10 font-black leading-5 text-commerce-ink">{item.name}</div>
              <div className="mt-1 text-slate-500">{item.manufacturer} · 수량 {item.quantity}</div>
              <div className="mt-2 break-keep text-slate-500">{item.note}</div>
              <div className="mt-3 font-black text-brand-blue">{item.lineTotal.toLocaleString()}원</div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-2 border-t border-blue-100 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="break-keep text-xs font-bold leading-5 text-slate-500">
          AI 조합 이후 챗봇으로 바꾼 부품까지 현재 견적 장바구니 기준으로 표시합니다.
        </div>
        <Link to="/my/quotes" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-commerce-line bg-white px-4 text-sm font-black text-commerce-ink hover:border-commerce-ink">
          <Bell size={16} />
          목표가 알림 설정
        </Link>
      </div>
    </section>
  );
}

type AiBuildDisplayItem = {
  key: string;
  category: AiBuildItem['category'];
  name: string;
  manufacturer: string;
  quantity: number;
  lineTotal: number;
  note: string;
  status: '담김' | '교체됨' | '미반영';
};

function createAiBuildDisplayItem(item: AiBuildItem, draftItems: QuoteDraftItem[]): AiBuildDisplayItem {
  const matchingDraftItems = draftItems.filter((draftItem) => draftItem.category === item.category);
  const samePart = matchingDraftItems.find((draftItem) => draftItem.partId === item.partId);
  const currentItem = samePart ?? matchingDraftItems[0];

  if (!currentItem) {
    return {
      key: item.partId,
      category: item.category,
      name: item.name,
      manufacturer: item.manufacturer,
      quantity: item.quantity,
      lineTotal: item.price * item.quantity,
      note: item.note,
      status: '미반영'
    };
  }

  const categoryLineTotal = matchingDraftItems.reduce((sum, draftItem) => sum + draftItem.lineTotal, 0);
  const hasMultiple = matchingDraftItems.length > 1;
  const sameQuantity = currentItem.quantity === item.quantity;
  const unchanged = currentItem.partId === item.partId && sameQuantity && !hasMultiple;

  return {
    key: `${item.category}-${currentItem.partId}`,
    category: item.category,
    name: hasMultiple ? `${currentItem.name} 외 ${matchingDraftItems.length - 1}개` : currentItem.name,
    manufacturer: currentItem.manufacturer ?? item.manufacturer,
    quantity: hasMultiple ? matchingDraftItems.reduce((sum, draftItem) => sum + draftItem.quantity, 0) : currentItem.quantity,
    lineTotal: hasMultiple ? categoryLineTotal : currentItem.lineTotal,
    note: unchanged ? item.note : 'AI 이후 챗봇 변경 반영',
    status: unchanged ? '담김' : '교체됨'
  };
}

function aiStatusClass(status: AiBuildDisplayItem['status']) {
  if (status === '담김') return 'bg-emerald-50 text-emerald-700';
  if (status === '교체됨') return 'bg-amber-50 text-amber-700';
  return 'bg-slate-100 text-slate-500';
}

function QuoteTotalCard({ totalPrice }: { totalPrice: number }) {
  return (
    <div className="rounded-md border border-commerce-line bg-white p-4 shadow-sm">
      <div className="text-xs font-bold text-slate-500">견적 합계</div>
      <div className="mt-2 text-2xl font-black tracking-tight text-brand-blue">{totalPrice.toLocaleString()}원</div>
    </div>
  );
}

function compatibilityBadgeClassName(status: NonNullable<PartRow['compatibility']>['status']) {
  if (status === 'PASS') {
    return 'border-emerald-100 bg-emerald-50 text-emerald-700';
  }
  if (status === 'WARN') {
    return 'border-amber-100 bg-amber-50 text-amber-700';
  }
  return 'border-red-100 bg-red-50 text-red-700';
}

function compatibilityStatusLabel(status: NonNullable<PartRow['compatibility']>['status']) {
  if (status === 'PASS') {
    return '호환됨';
  }
  if (status === 'WARN') {
    return '간섭 주의';
  }
  return '안 맞음';
}

function PartsTableSkeleton({ showCompatibility }: { showCompatibility: boolean }) {
  const columns = partTableColumns(showCompatibility);
  return (
    <div>
      <div className="mb-3 flex flex-col gap-2 text-xs font-bold text-slate-400 sm:flex-row sm:items-center sm:justify-between">
        <span>부품 목록 준비 중</span>
        <span>페이지 계산 중</span>
      </div>
      <div className="overflow-x-auto rounded-md border border-commerce-line bg-white">
        <table className="w-full min-w-[760px] border-collapse bg-white text-left text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              {columns.map((column) => <th key={column} className="border-b border-commerce-line px-3 py-3 font-black uppercase tracking-wide">{column}</th>)}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 5 }).map((_, rowIndex) => (
              <tr key={rowIndex} className="border-b border-slate-100 last:border-0">
                {columns.map((column, columnIndex) => (
                  <td key={column} className="px-3 py-3 align-middle">
                    <div className={`h-4 rounded bg-slate-100 ${columnIndex === 0 ? 'w-48' : columnIndex === 4 ? 'w-16' : 'w-24'}`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <div className="h-9 w-14 rounded-md border border-slate-200 bg-slate-50" />
        <div className="h-9 w-14 rounded-md border border-slate-200 bg-slate-50" />
      </div>
    </div>
  );
}

function partTableColumns(showCompatibility: boolean) {
  return showCompatibility
    ? ['product', 'manufacturer', 'supplier', 'price', 'compatibility', 'action']
    : ['product', 'manufacturer', 'supplier', 'price', 'action'];
}

function partRows(
  parts: PartRow[],
  selectedPartIds: Set<string>,
  onAddPart: (part: PartRow) => void,
  onRemovePart: (partId: string) => void,
  pendingPartActionId: string | null,
  showCompatibility: boolean
) {
  return parts.map((part) => {
    const isSelected = selectedPartIds.has(part.id);
    const isPending = pendingPartActionId === part.id;
    const row = {
      product: <PartProductCell part={part} />,
      manufacturer: part.manufacturer ?? '-',
      supplier: <SupplierCell part={part} />,
      price: <span className="whitespace-nowrap text-sm font-black text-commerce-ink">{part.price.toLocaleString()}원</span>,
      action: (
        <button
          type="button"
          aria-label={isSelected ? `${part.name} 견적에서 제거` : `${part.name} 견적 담기`}
          disabled={isPending}
          onClick={() => isSelected ? onRemovePart(part.id) : onAddPart(part)}
          className={`rounded-md px-3 py-2 text-xs font-black transition focus:outline-none focus:ring-2 focus:ring-brand-blue disabled:cursor-wait disabled:opacity-60 ${
            isSelected
              ? 'border border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100'
              : 'bg-commerce-ink text-white hover:bg-slate-700'
          }`}
        >
          {isPending ? (isSelected ? '빼는 중' : '담는 중') : isSelected ? '빼기' : '담기'}
        </button>
      )
    };
    return showCompatibility
      ? {
          ...row,
          compatibility: <CompatibilityStatusCell part={part} />
        }
      : row;
  });
}

function CompatibilityStatusCell({ part }: { part: PartRow }) {
  const compatibility = part.compatibility;
  if (!compatibility) {
    return (
      <div className="min-w-[112px]">
        <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-black text-slate-500">평가 중</span>
      </div>
    );
  }
  return (
    <div className="min-w-[132px]">
      <span className={`inline-flex rounded-md border px-2 py-1 text-[11px] font-black ${compatibilityBadgeClassName(compatibility.status)}`}>
        {compatibility.statusLabel || compatibilityStatusLabel(compatibility.status)}
      </span>
      <div className="mt-1 line-clamp-2 max-w-[180px] break-keep text-[11px] leading-4 text-slate-500">{compatibility.summary}</div>
    </div>
  );
}

function PriceTrendBadge({ partId }: { partId: string }) {
  const { data } = useQuery({
    queryKey: ['parts', partId, 'price-history', 'all-sources'],
    queryFn: () => getPartPriceHistory(partId, { days: 3650, limit: 60 }),
    staleTime: 60_000
  });
  const points = [...(data?.items ?? [])]
    .filter((point) => Number.isFinite(point.price))
    .sort((first, second) => Date.parse(first.collectedAt) - Date.parse(second.collectedAt));

  if (points.length < 2) {
    return null;
  }

  const previousPrice = points[points.length - 2]?.price ?? 0;
  const latestPrice = points[points.length - 1]?.price ?? 0;
  if (previousPrice <= 0 || latestPrice <= 0) {
    return null;
  }

  const change = latestPrice - previousPrice;
  if (change === 0) {
    return null;
  }

  const changeRatePercent = (change / previousPrice) * 100;
  const tone = change > 0 ? 'text-orange-700' : 'text-emerald-700';
  const sign = change > 0 ? '+' : '';
  return (
    <div className={`mt-2 text-[11px] font-bold ${tone}`}>
      직전 기록 대비 {sign}{change.toLocaleString()}원 ({sign}{changeRatePercent.toFixed(2)}%)
    </div>
  );
}

function DraftQuantityStepper({ item, onChange, disabled }: { item: QuoteDraftItem; onChange: (partId: string, quantity: number) => void; disabled: boolean }) {
  return (
    <div className="flex h-7 overflow-hidden rounded border border-slate-300" aria-label={`${item.name} 수량 선택`}>
      <button
        type="button"
        aria-label={`${item.name} 수량 감소`}
        disabled={disabled || item.quantity <= 1}
        onClick={() => onChange(item.partId, item.quantity - 1)}
        className="w-7 bg-slate-50 text-sm font-bold text-slate-600 disabled:text-slate-300"
      >
        -
      </button>
      <div className="flex w-8 items-center justify-center border-x border-slate-300 text-[11px] font-bold text-slate-900">{item.quantity}</div>
      <button
        type="button"
        aria-label={`${item.name} 수량 증가`}
        disabled={disabled || item.quantity >= 9}
        onClick={() => onChange(item.partId, item.quantity + 1)}
        className="w-7 bg-slate-50 text-sm font-bold text-slate-600 disabled:text-slate-300"
      >
        +
      </button>
    </div>
  );
}

function allowsQuantity(category: string) {
  return category === 'RAM' || category === 'STORAGE';
}

function quoteGraphFocus(category: string): BuildGraphFocus {
  if (isPartCategory(category)) {
    return {
      mode: 'PART_IMPACT',
      category,
      tool: graphToolForCategory(category)
    };
  }
  return {
    mode: 'ISSUE_PATH'
  };
}

function quoteGraphSignature(items: QuoteDraftItem[]) {
  if (items.length === 0) {
    return 'empty';
  }
  return items
    .map((item) => `${item.partId}:${item.quantity}:${item.lineTotal}`)
    .sort()
    .join('|');
}

function selfQuoteBuildId(draft: QuoteDraft) {
  return `self-quote-${draft.id ?? 'current'}`;
}

function quoteDraftToRecommendedBuild(draft: QuoteDraft): AiRecommendedBuild {
  const items = draft.items
    .filter((item): item is QuoteDraftItem & { category: PartCategory } => isPartCategory(item.category))
    .map((item) => ({
      partId: item.partId,
      category: item.category,
      name: item.name,
      manufacturer: item.manufacturer ?? 'BuildGraph',
      quantity: item.quantity,
      price: item.currentPrice,
      note: '셀프 견적 장바구니에서 저장'
    }));
  const categories = Array.from(new Set(items.map((item) => item.category)));

  return {
    id: selfQuoteBuildId(draft),
    tier: 'balanced',
    label: '셀프',
    title: '셀프 견적 저장 조합',
    summary: '셀프 견적 페이지에서 선택한 부품을 내 견적함에 저장했습니다.',
    totalPrice: draft.totalPrice,
    badges: ['셀프 견적', `${items.length}개 부품`],
    budgetWon: draft.totalPrice,
    budgetLabel: '셀프 견적',
    tierLabel: '셀프 견적',
    appliedPartCategories: categories,
    items,
    toolResults: [],
    warnings: [],
    confidence: 'HIGH'
  };
}

function isPartCategory(category: string): category is PartCategory {
  return Object.keys(PART_CATEGORY_LABELS).includes(category);
}

function defaultSortForCategory(category: string): PartSearchParams['sort'] {
  return category ? 'compatibility' : 'category';
}

function graphToolForCategory(category: PartCategory): BuildGraphFocus['tool'] {
  if (category === 'GPU' || category === 'PSU') return 'power';
  if (category === 'CASE' || category === 'COOLER') return 'size';
  if (category === 'CPU' || category === 'MOTHERBOARD' || category === 'RAM') return 'compatibility';
  return undefined;
}

function PartProductCell({ part }: { part: PartRow }) {
  return (
    <div className="flex min-w-[260px] items-center gap-3">
      <Link to={`/parts/${part.id}`} aria-label={`${part.name} 상세 보기`}>
        <img
          src={partImageUrl(part)}
          alt={`${part.name} 제품 사진`}
          className="h-16 w-16 rounded-md border border-commerce-line bg-slate-100 object-cover hover:border-commerce-ink"
        />
      </Link>
      <div>
        <Link to={`/parts/${part.id}`} className="font-black leading-5 text-commerce-ink hover:text-brand-blue hover:underline">{part.name}</Link>
        <div className="mt-1 text-[11px] font-medium text-slate-500">{partShortSpec(part)}</div>
      </div>
    </div>
  );
}

function SupplierCell({ part }: { part: PartRow }) {
  const supplierName = part.externalOffer?.supplierName;
  const offerUrl = part.externalOffer?.offerUrl;
  if (!supplierName) {
    return '-';
  }
  if (!offerUrl) {
    return supplierName;
  }
  return (
    <a href={offerUrl} target="_blank" rel="noreferrer" className="font-black text-brand-blue hover:underline">
      {supplierName}
    </a>
  );
}

function categoryLabel(category: string) {
  if (!category) {
    return '셀프 견적 / 전체 부품 목록';
  }
  const item = selfQuoteCategories.find((entry) => entry.value === category);
  return item ? `${item.label} 부품 목록` : '셀프 견적 / 전체 부품 목록';
}

function normalizeCategory(category: string | null) {
  return selfQuoteCategories.some((entry) => entry.value === category) ? category ?? '' : '';
}

function normalizePage(page: string | null) {
  if (!page) {
    return 0;
  }
  const parsed = Number.parseInt(page, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}
