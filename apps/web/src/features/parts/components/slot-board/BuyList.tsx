import { Check, Sparkles } from 'lucide-react';
import { openAiAssistant } from '../../../../lib/events';
import type { PartCategory } from '../../../quote/aiSelection';
import { partImageUrl, partShortSpec } from '../../partDisplay';
import type { QuoteDraftItem } from '../../types';
import { MiniSlotRow, useAttachFlash } from './SlotBoard';
import {
  WIZARD_STEPS,
  isMultiItemCategory,
  nextWizardCategory,
  slotConfigFor,
  type WizardStep
} from './slotBoardConfig';

type PartProblemStatus = 'PASS' | 'WARN' | 'FAIL';

type BuyListProps = {
  items: QuoteDraftItem[];
  selectedCategory: PartCategory | null;
  statusByCategory: Map<string, PartProblemStatus>;
  isDraftLoading: boolean;
  onSlotSelect: (category: PartCategory) => void;
  onRemoveItem: (partId: string) => void;
  isRemovePending: boolean;
};

// 사야 할 부품 목록: 셀프 견적의 주 인터페이스.
// 위저드 순서(WIZARD_STEPS)대로 8개 카테고리를 체크리스트로 보여주고,
// 첫 번째 빈 칸을 "다음 단계"로 강조한다. 어느 칸이든 순서와 무관하게 선택할 수 있다.
export function BuyList({
  items,
  selectedCategory,
  statusByCategory,
  isDraftLoading,
  onSlotSelect,
  onRemoveItem,
  isRemovePending
}: BuyListProps) {
  const filledCategories = new Set(items.map((item) => item.category));
  const nextCategory = nextWizardCategory(filledCategories);
  const filledCount = WIZARD_STEPS.filter((step) => filledCategories.has(step.category)).length;
  const emptyCount = WIZARD_STEPS.length - filledCount;

  return (
    <section data-testid="buy-list" className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-commerce-line px-4 py-3">
        <div>
          <h2 className="text-sm font-black text-commerce-ink">사야 할 부품 목록</h2>
          <p className="mt-0.5 text-[11px] font-bold text-slate-500">
            번호 순서대로 담는 걸 추천해요 · 원하는 칸부터 골라도 됩니다
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-black tabular-nums text-slate-600">
          {filledCount}/{WIZARD_STEPS.length} 담김
        </span>
      </div>

      <ol className="divide-y divide-commerce-line">
        {WIZARD_STEPS.map((step, index) => (
          <BuyRow
            key={step.category}
            step={step}
            order={index + 1}
            items={items.filter((item) => item.category === step.category)}
            problemStatus={statusByCategory.get(step.category)}
            isSelected={selectedCategory === step.category}
            isNext={nextCategory === step.category}
            isDraftLoading={isDraftLoading}
            onSelect={() => onSlotSelect(step.category)}
            onRemoveItem={onRemoveItem}
            isRemovePending={isRemovePending}
          />
        ))}
      </ol>

      {emptyCount > 0 ? (
        <div className="border-t border-commerce-line bg-slate-50/60 px-4 py-3">
          <button
            type="button"
            data-testid="buy-list-ai-fill"
            onClick={() =>
              filledCount === 0
                ? openAiAssistant()
                : openAiAssistant({ prefill: '지금 담은 부품과 어울리게 나머지 부품을 채워서 견적을 완성해줘' })
            }
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-md border border-blue-200 bg-white px-4 text-xs font-black text-brand-blue transition hover:bg-blue-50"
          >
            <Sparkles size={14} />
            {filledCount === 0
              ? '뭘 사야 할지 모르겠다면 AI에게 예산·용도 말하기'
              : `남은 부품 ${emptyCount}개 AI로 채우기`}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function BuyRow({
  step,
  order,
  items,
  problemStatus,
  isSelected,
  isNext,
  isDraftLoading,
  onSelect,
  onRemoveItem,
  isRemovePending
}: {
  step: WizardStep;
  order: number;
  items: QuoteDraftItem[];
  problemStatus?: PartProblemStatus;
  isSelected: boolean;
  isNext: boolean;
  isDraftLoading: boolean;
  onSelect: () => void;
  onRemoveItem: (partId: string) => void;
  isRemovePending: boolean;
}) {
  const slot = slotConfigFor(step.category);
  const filled = items.length > 0;
  const primaryItem = items[0];
  const lineTotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const rowStatus = filled ? problemStatus ?? 'PASS' : 'NONE';
  const isFlashing = useAttachFlash(items);
  // 채워진 칸과 다음 단계 외의 빈 칸은 톤을 낮춰 "지금 볼 곳"이 한눈에 읽히게 한다.
  const dimmed = !filled && !isNext && !isSelected;

  if (!slot) {
    return null;
  }

  const visibleName = filled
    ? items.length > 1 ? `${primaryItem.name} 외 ${items.length - 1}개` : primaryItem.name
    : '';
  const visibleSpec = filled ? partShortSpec(primaryItem) : '';

  const rowBackground = isSelected
    ? 'bg-blue-50/70'
    : rowStatus === 'FAIL'
      ? 'bg-red-50/50'
      : rowStatus === 'WARN'
        ? 'bg-amber-50/40'
        : 'bg-white';

  return (
    <li
      data-testid={`slot-${step.category}`}
      data-selected={isSelected ? 'true' : 'false'}
      data-status={rowStatus}
      data-flash={isFlashing ? 'true' : 'false'}
      className={`group relative transition ${rowBackground} ${isFlashing ? 'slot-attach-flash' : ''}`}
    >
      <button
        type="button"
        aria-label={`${slot.label} 슬롯 열기`}
        aria-pressed={isSelected}
        onClick={onSelect}
        className="absolute inset-0 z-0 h-full w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-blue"
      />
      <div className="pointer-events-none relative z-10 flex items-center gap-3 px-4 py-3">
        {/* 순서 번호: 담기면 체크로 바뀐다 */}
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${
            filled
              ? 'bg-emerald-50 text-emerald-600'
              : isNext
                ? 'bg-brand-blue text-white'
                : 'bg-slate-100 text-slate-500'
          }`}
        >
          {filled ? <Check size={13} strokeWidth={3} /> : order}
        </span>

        <img src={slot.glyph} alt="" aria-hidden="true" className={`h-5 w-5 shrink-0 ${dimmed ? 'opacity-35' : 'opacity-80'}`} />

        <div className="w-16 shrink-0 sm:w-20">
          <span className={`text-xs font-black ${dimmed ? 'text-slate-500' : 'text-commerce-ink'}`}>{slot.label}</span>
        </div>

        <div className="min-w-0 flex-1">
          {isDraftLoading ? (
            <div className="space-y-1.5">
              <div className="h-3 w-40 max-w-full animate-pulse rounded bg-slate-100" />
              <div className="h-2.5 w-24 animate-pulse rounded bg-slate-100" />
            </div>
          ) : filled ? (
            <div className="flex items-center gap-2.5">
              <img
                data-testid="slot-part-image"
                src={partImageUrl(primaryItem)}
                alt=""
                aria-hidden="true"
                className="hidden h-11 w-11 shrink-0 rounded border border-slate-200 bg-slate-50 object-contain sm:block"
              />
              <div className="min-w-0">
                <div className="line-clamp-1 text-xs font-black leading-5 text-commerce-ink">{visibleName}</div>
                {rowStatus === 'FAIL' ? (
                  <div className="text-[11px] font-black text-red-600">눌러서 교체 후보 보기</div>
                ) : visibleSpec ? (
                  <div className="line-clamp-1 text-[11px] font-bold text-slate-500">{visibleSpec}</div>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="flex min-w-0 items-center gap-2.5">
              {isNext ? (
                <>
                  <span className="slot-empty-pulse inline-flex shrink-0 items-center rounded-md border border-dashed border-brand-blue bg-blue-50/60 px-2.5 py-1.5 text-[11px] font-black text-brand-blue">
                    + 부품 선택
                  </span>
                  <span className="shrink-0 rounded bg-commerce-ink px-1.5 py-0.5 text-[10px] font-black text-white">다음 단계</span>
                </>
              ) : (
                <span className="shrink-0 text-[11px] font-black text-slate-500">+ 부품 선택</span>
              )}
              <span className={`hidden truncate text-[11px] font-bold md:block ${isNext ? 'text-slate-600' : 'text-slate-500'}`}>
                {step.hint}
              </span>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {slot.miniSlots ? <MiniSlotRow slot={slot} items={items} /> : null}
          {filled ? (
            <span className="w-24 text-right text-xs font-black tabular-nums text-commerce-ink">
              {lineTotal.toLocaleString()}원
            </span>
          ) : null}
          {rowStatus === 'FAIL' ? (
            <span className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-black text-red-700">안 맞음</span>
          ) : rowStatus === 'WARN' ? (
            <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-black text-amber-700">간섭 주의</span>
          ) : rowStatus === 'PASS' ? (
            <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-black text-emerald-700">정상</span>
          ) : null}
          {filled && !isMultiItemCategory(step.category) ? (
            <button
              type="button"
              aria-label={`${primaryItem.name} 견적에서 제거`}
              disabled={isRemovePending}
              onClick={() => onRemoveItem(primaryItem.partId)}
              className="pointer-events-auto rounded border border-commerce-line bg-white px-1.5 py-1 text-[10px] font-black text-slate-500 transition hover:border-commerce-sale hover:text-commerce-sale disabled:cursor-wait"
            >
              빼기
            </button>
          ) : null}
        </div>
      </div>
    </li>
  );
}
