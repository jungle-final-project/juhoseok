import type { PartCategory } from '../../../quote/aiSelection';

export type SlotConfig = {
  category: PartCategory;
  label: string;
  glyph: string;
  /** 시각적 mini slot 수. 실제 메인보드 수용량이 아니라 표현용 고정값이다. */
  miniSlots?: number;
  /** mini slot 채움 기준: RAM은 quantity 합산, STORAGE는 item 개수 */
  miniFillBy?: 'quantity' | 'items';
  /** 슬롯 보드(데스크톱) 기준 % 좌표 */
  layout: { x: number; y: number; w: number; h: number };
};

export type SlotBoardPosition = {
  x: number;
  y: number;
};

export const SLOT_BOARD_BG = '/slot-board/backgrounds/topology-board-bg.svg';

/** 등각 실장 씬 배경. viewBox 1600x840 기준으로 아래 SLOT_ISO_ART 좌표가 맞춰져 있다. */
export const SLOT_BOARD_ISO_SCENE = '/slot-board/iso/scene-board.svg';

export type SlotIsoArt = {
  src: string;
  /** 씬(1600x840) 기준 아트 top-left % 좌표 */
  x: number;
  y: number;
  /** 씬 너비 대비 아트 너비 % */
  w: number;
  /** 장착 모션: 수직 드롭 / 베이 슬라이드 / 크로스페이드 */
  mount: 'drop' | 'slide' | 'fade';
  /** 쌓임 순서. 케이스가 가장 뒤, 쿨러가 가장 앞. */
  z: number;
};

// 씬의 소켓 프린트 위치(CPU 소켓, RAM 슬롯, PCIe, M.2, PSU 베이)에 맞춘 고정 좌표.
// 관리자 드래그 좌표는 콜아웃 카드에만 적용되고, 이 물리 위치는 바뀌지 않는다.
export const SLOT_ISO_ART: Record<PartCategory, SlotIsoArt> = {
  CASE: { src: '/slot-board/iso/case.svg', x: 69, y: 30, w: 20, mount: 'fade', z: 1 },
  MOTHERBOARD: { src: '/slot-board/iso/motherboard.svg', x: 15, y: 26.2, w: 57.5, mount: 'fade', z: 2 },
  CPU: { src: '/slot-board/iso/cpu.svg', x: 31.2, y: 31.7, w: 15, mount: 'drop', z: 3 },
  STORAGE: { src: '/slot-board/iso/ssd.svg', x: 49.6, y: 48.9, w: 15, mount: 'drop', z: 3 },
  RAM: { src: '/slot-board/iso/ram.svg', x: 52.9, y: 29.8, w: 13.75, mount: 'drop', z: 4 },
  PSU: { src: '/slot-board/iso/psu.svg', x: 66.6, y: 61.3, w: 20, mount: 'slide', z: 4 },
  GPU: { src: '/slot-board/iso/gpu.svg', x: 29.7, y: 48.9, w: 22.5, mount: 'drop', z: 5 },
  COOLER: { src: '/slot-board/iso/cooler.svg', x: 30.6, y: 25, w: 16.25, mount: 'drop', z: 6 }
};

// 목표 이미지처럼 메인보드의 실제 장착 위치가 먼저 읽히도록 잡은 기본 좌표(%).
// 관리자 저장 좌표가 있으면 이 좌표는 fallback으로만 사용된다.
export const SLOT_CONFIGS: SlotConfig[] = [
  { category: 'CPU', label: 'CPU', glyph: '/slot-board/parts/cpu.svg', layout: { x: 9, y: 6, w: 23, h: 18 } },
  { category: 'RAM', label: 'RAM', glyph: '/slot-board/parts/ram.svg', miniSlots: 4, miniFillBy: 'quantity', layout: { x: 43, y: 8, w: 18, h: 18 } },
  { category: 'STORAGE', label: 'SSD', glyph: '/slot-board/parts/ssd.svg', miniSlots: 2, miniFillBy: 'items', layout: { x: 74, y: 25, w: 20, h: 17 } },
  { category: 'COOLER', label: '쿨러', glyph: '/slot-board/parts/cooler.svg', layout: { x: 9, y: 30, w: 23, h: 17 } },
  { category: 'MOTHERBOARD', label: '메인보드', glyph: '/slot-board/parts/motherboard.svg', layout: { x: 31, y: 76, w: 20, h: 15 } },
  { category: 'GPU', label: 'GPU', glyph: '/slot-board/parts/gpu.svg', layout: { x: 61, y: 53, w: 34, h: 18 } },
  { category: 'PSU', label: '파워', glyph: '/slot-board/parts/psu.svg', layout: { x: 58, y: 78, w: 25, h: 16 } },
  { category: 'CASE', label: '케이스', glyph: '/slot-board/parts/case.svg', layout: { x: 8, y: 76, w: 20, h: 16 } }
];

export const SLOT_COUNT = SLOT_CONFIGS.length;

export type WizardStep = {
  category: PartCategory;
  /** 초보자용 한 줄 안내. 이 카테고리를 왜/언제 고르는지 설명한다. */
  hint: string;
};

// 사야 할 부품 목록의 추천 순서. 앞 단계 선택이 뒷 단계의 제약을 정하는 순서로 배열한다.
// (CPU가 소켓을, GPU가 전력·길이를 정하고, 케이스는 모든 크기 제약이 정해진 뒤 마지막)
export const WIZARD_STEPS: WizardStep[] = [
  { category: 'CPU', hint: '컴퓨터의 두뇌 · 먼저 고르면 나머지 기준이 정해져요' },
  { category: 'GPU', hint: '게임·그래픽 성능을 결정해요' },
  { category: 'MOTHERBOARD', hint: 'CPU 소켓에 맞는 보드를 골라요' },
  { category: 'RAM', hint: '메인보드 메모리 규격(DDR)에 맞춰요' },
  { category: 'STORAGE', hint: '윈도우와 게임을 설치할 저장 공간이에요' },
  { category: 'COOLER', hint: 'CPU 발열을 잡아줘요' },
  { category: 'PSU', hint: '전체 부품 전력에 여유를 두고 골라요' },
  { category: 'CASE', hint: '부품이 전부 들어가는 크기인지 확인해요' }
];

/** 위저드 순서 기준으로 첫 번째 빈 카테고리(다음 단계)를 찾는다. 모두 채워졌으면 null. */
export function nextWizardCategory(filledCategories: ReadonlySet<string>): PartCategory | null {
  const next = WIZARD_STEPS.find((step) => !filledCategories.has(step.category));
  return next ? next.category : null;
}

export const SLOT_BOARD_DEFAULT_POSITIONS: Record<PartCategory, SlotBoardPosition> = SLOT_CONFIGS.reduce((positions, slot) => {
  positions[slot.category] = { x: slot.layout.x, y: slot.layout.y };
  return positions;
}, {} as Record<PartCategory, SlotBoardPosition>);

export type SlotEdgeConfig = {
  from: PartCategory;
  to: PartCategory;
  /** graph API 응답이 없을 때 항상 표시하는 기본 topology 라벨 */
  label: string;
};

export const FALLBACK_EDGES: SlotEdgeConfig[] = [
  { from: 'CPU', to: 'MOTHERBOARD', label: '소켓 호환' },
  { from: 'CPU', to: 'COOLER', label: '쿨러 장착' },
  { from: 'MOTHERBOARD', to: 'RAM', label: '메모리 규격' },
  { from: 'GPU', to: 'MOTHERBOARD', label: 'PCIe x16' },
  { from: 'PSU', to: 'MOTHERBOARD', label: '24핀 전원' },
  { from: 'GPU', to: 'PSU', label: '전력 여유' },
  { from: 'GPU', to: 'CASE', label: '장착 길이' },
  { from: 'COOLER', to: 'CASE', label: '높이 여유' }
];

export function slotConfigFor(category: string): SlotConfig | undefined {
  return SLOT_CONFIGS.find((slot) => slot.category === category);
}

export function isSlotCategory(category: string | null): category is PartCategory {
  return Boolean(category && SLOT_CONFIGS.some((slot) => slot.category === category));
}

/** RAM/STORAGE처럼 여러 항목을 담을 수 있는 카테고리 */
export function isMultiItemCategory(category: string) {
  return category === 'RAM' || category === 'STORAGE';
}

export function defaultSlotBoardPositions() {
  return { ...SLOT_BOARD_DEFAULT_POSITIONS };
}

export function isSlotBoardPercentPosition(category: string, position: unknown): position is SlotBoardPosition {
  const slot = slotConfigFor(category);
  if (!slot || !position || typeof position !== 'object') {
    return false;
  }
  const candidate = position as { x?: unknown; y?: unknown };
  const x = Number(candidate.x);
  const y = Number(candidate.y);
  return Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 && x <= 100 && y <= 100;
}

export function clampSlotBoardPosition(category: PartCategory, position: SlotBoardPosition): SlotBoardPosition {
  const slot = slotConfigFor(category);
  const maxX = Math.max(0, 100 - (slot?.layout.w ?? 0));
  const maxY = Math.max(0, 100 - (slot?.layout.h ?? 0));
  return {
    x: clamp(Math.round(position.x), 0, maxX),
    y: clamp(Math.round(position.y), 0, maxY)
  };
}

export function mergeSlotBoardPositions(positions: Record<string, SlotBoardPosition> = {}) {
  const next = defaultSlotBoardPositions();
  for (const [category, position] of Object.entries(positions)) {
    if (isSlotCategory(category) && isSlotBoardPercentPosition(category, position)) {
      next[category] = clampSlotBoardPosition(category, position);
    }
  }
  return next;
}

export function slotLayoutWithPosition(slot: SlotConfig, position?: SlotBoardPosition) {
  const clamped = position ? clampSlotBoardPosition(slot.category, position) : SLOT_BOARD_DEFAULT_POSITIONS[slot.category];
  return {
    ...slot.layout,
    x: clamped.x,
    y: clamped.y
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}
