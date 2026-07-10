import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactPortal } from 'react';
import { createPortal } from 'react-dom';
import type { PartCategory } from '../../../quote/aiSelection';
import type { BuildGraphMount } from '../../partsApi';
import type { QuoteDraftItem } from '../../types';
import {
  SLOT_MOUNT_TIMINGS,
  isSlotCategory,
  mergeSlotBoardMounts,
  slotIsoArtFor
} from './slotBoardConfig';

type ViewportRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type MountFlightOrigin = {
  rect: ViewportRect;
};

export type MountEffectPhase = 'flying' | 'holding' | 'landing' | 'settling';

export type MountEffect = {
  id: number;
  category: PartCategory;
  phase: MountEffectPhase;
  hadItems: boolean;
};

export type MountFlightGhost = {
  id: number;
  src: string;
  source: ViewportRect;
  target: ViewportRect;
  phase: 'flying' | 'holding' | 'exiting';
};

export type MountFlightLayerProps = {
  ghost: MountFlightGhost | null;
  onFlightFinished: (id: number) => void;
  onGhostExitFinished: (id: number) => void;
};

type ActiveMountFlight = MountEffect & {
  baselineSignature: string;
  expectedPartId?: string;
  expectedBaselineQuantity: number;
  dataArrived: boolean;
};

type TimerHandle = ReturnType<typeof setTimeout>;

export function useMountFlight({
  items,
  enabled,
  mounts
}: {
  items: QuoteDraftItem[];
  enabled: boolean;
  mounts?: Record<string, BuildGraphMount>;
}): {
  effect: MountEffect | null;
  begin: (category: string, origin?: MountFlightOrigin, expectedPartId?: string) => number | null;
  abort: (id?: number | null) => void;
  layerProps: MountFlightLayerProps;
} {
  const [effect, setEffect] = useState<MountEffect | null>(null);
  const [ghost, setGhost] = useState<MountFlightGhost | null>(null);
  const activeRef = useRef<ActiveMountFlight | null>(null);
  const ghostRef = useRef<MountFlightGhost | null>(null);
  const itemsRef = useRef(items);
  const enabledRef = useRef(enabled);
  const mountsRef = useRef(mounts);
  const nextIdRef = useRef(0);
  const holdTimerRef = useRef<TimerHandle | null>(null);
  const landingTimerRef = useRef<TimerHandle | null>(null);
  const settlingTimerRef = useRef<TimerHandle | null>(null);
  const ghostExitTimerRef = useRef<TimerHandle | null>(null);

  itemsRef.current = items;
  enabledRef.current = enabled;
  mountsRef.current = mounts;
  ghostRef.current = ghost;

  const clearTimer = useCallback((timerRef: { current: TimerHandle | null }) => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearLifecycleTimers = useCallback(() => {
    clearTimer(holdTimerRef);
    clearTimer(landingTimerRef);
    clearTimer(settlingTimerRef);
  }, [clearTimer]);

  const finishEffect = useCallback((id: number) => {
    const active = activeRef.current;
    if (!active || active.id !== id) {
      return;
    }
    clearLifecycleTimers();
    activeRef.current = null;
    setEffect((current) => current?.id === id ? null : current);
  }, [clearLifecycleTimers]);

  const startGhostExit = useCallback((id: number) => {
    clearTimer(ghostExitTimerRef);
    if (prefersReducedMotion()) {
      setGhost((current) => current?.id === id ? null : current);
      return;
    }
    setGhost((current) => current?.id === id ? { ...current, phase: 'exiting' } : current);
    ghostExitTimerRef.current = setTimeout(() => {
      setGhost((current) => current?.id === id ? null : current);
      ghostExitTimerRef.current = null;
    }, SLOT_MOUNT_TIMINGS.ghostFadeMs + 50);
  }, [clearTimer]);

  const abortById = useCallback((id: number) => {
    const active = activeRef.current;
    const hasActiveFlight = active?.id === id;
    if (hasActiveFlight) {
      clearLifecycleTimers();
      activeRef.current = null;
      setEffect((current) => current?.id === id ? null : current);
    }
    if (hasActiveFlight || ghostRef.current?.id === id) {
      startGhostExit(id);
    }
  }, [clearLifecycleTimers, startGhostExit]);

  const land = useCallback((id: number) => {
    const active = activeRef.current;
    if (!active || active.id !== id || active.phase === 'landing' || active.phase === 'settling') {
      return;
    }
    if (!hasRequestedArrival(active, itemsRef.current)) {
      abortById(id);
      return;
    }

    clearTimer(holdTimerRef);
    active.phase = 'landing';
    setEffect(toPublicEffect(active));
    startGhostExit(id);

    clearTimer(landingTimerRef);
    landingTimerRef.current = setTimeout(() => {
      const current = activeRef.current;
      if (!current || current.id !== id || current.phase !== 'landing') {
        return;
      }
      current.phase = 'settling';
      setEffect(toPublicEffect(current));
      landingTimerRef.current = null;

      const remainingSettleMs = Math.max(0, SLOT_MOUNT_TIMINGS.settleMs - SLOT_MOUNT_TIMINGS.landingMs);
      settlingTimerRef.current = setTimeout(() => {
        settlingTimerRef.current = null;
        finishEffect(id);
      }, remainingSettleMs);
    }, SLOT_MOUNT_TIMINGS.landingMs);
  }, [abortById, clearTimer, finishEffect, startGhostExit]);

  const enterHolding = useCallback((id: number) => {
    const active = activeRef.current;
    if (!active || active.id !== id || active.phase !== 'flying') {
      return;
    }
    if (active.dataArrived) {
      land(id);
      return;
    }

    active.phase = 'holding';
    setEffect(toPublicEffect(active));
    setGhost((current) => current?.id === id ? { ...current, phase: 'holding' } : current);
    clearTimer(holdTimerRef);
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      abortById(id);
    }, SLOT_MOUNT_TIMINGS.holdTimeoutMs);
  }, [abortById, clearTimer, land]);

  const onFlightFinished = useCallback((id: number) => {
    const active = activeRef.current;
    if (!active || active.id !== id || active.phase !== 'flying') {
      return;
    }
    if (active.dataArrived) {
      land(id);
    } else {
      enterHolding(id);
    }
  }, [enterHolding, land]);

  const onGhostExitFinished = useCallback((id: number) => {
    clearTimer(ghostExitTimerRef);
    setGhost((current) => current?.id === id ? null : current);
  }, [clearTimer]);

  const abort = useCallback((id?: number | null) => {
    const resolvedId = id === undefined
      ? activeRef.current?.id ?? ghostRef.current?.id
      : id;
    if (resolvedId !== undefined && resolvedId !== null) {
      abortById(resolvedId);
    }
  }, [abortById]);

  const begin = useCallback((category: string, origin?: MountFlightOrigin, expectedPartId?: string) => {
    if (
      !enabledRef.current
      || !origin
      || !isSlotCategory(category)
      || typeof window === 'undefined'
      || typeof document === 'undefined'
      || prefersReducedMotion()
      || !isUsableRect(origin.rect)
    ) {
      return null;
    }

    const scene = document.querySelector<HTMLElement>('[data-testid="slot-board-motherboard-art"]');
    const sceneRect = scene?.getBoundingClientRect();
    if (!sceneRect || !isUsableRect(sceneRect)) {
      return null;
    }

    const resolvedMounts = mergeSlotBoardMounts(mountsRef.current);
    const art = slotIsoArtFor(category, resolvedMounts);
    const targetWidth = sceneRect.width * art.w / 100;
    const targetHeight = sceneRect.height * art.h / 100;
    const target: ViewportRect = {
      left: sceneRect.left + sceneRect.width * art.x / 100,
      top: sceneRect.top + sceneRect.height * art.y / 100 - targetHeight * 0.06,
      width: targetWidth,
      height: targetHeight
    };
    if (!isUsableRect(target)) {
      return null;
    }

    const previousId = activeRef.current?.id ?? ghostRef.current?.id;
    if (previousId !== undefined) {
      abortById(previousId);
    }
    clearTimer(ghostExitTimerRef);

    const id = ++nextIdRef.current;
    const baselineSignature = categorySignature(itemsRef.current, category);
    const active: ActiveMountFlight = {
      id,
      category,
      phase: 'flying',
      hadItems: baselineSignature.length > 0,
      baselineSignature,
      expectedPartId,
      expectedBaselineQuantity: expectedPartId
        ? partQuantity(itemsRef.current, category, expectedPartId)
        : 0,
      dataArrived: false
    };
    activeRef.current = active;
    setEffect(toPublicEffect(active));
    setGhost({
      id,
      src: art.src,
      source: { ...origin.rect },
      target,
      phase: 'flying'
    });
    return id;
  }, [abortById, clearTimer]);

  useEffect(() => {
    const active = activeRef.current;
    if (!active) {
      return;
    }
    const requestedPartArrived = hasRequestedArrival(active, items);
    if (!requestedPartArrived) {
      active.dataArrived = false;
      if (active.phase === 'landing' || active.phase === 'settling') {
        abortById(active.id);
      }
      return;
    }
    if (active.phase === 'landing' || active.phase === 'settling') {
      return;
    }

    active.dataArrived = true;
    if (active.phase === 'holding') {
      land(active.id);
    }
  }, [abortById, items, land]);

  useEffect(() => {
    const active = activeRef.current;
    if (!enabled && active && (active.phase === 'flying' || active.phase === 'holding')) {
      if (active.dataArrived) {
        land(active.id);
      } else {
        abort(active.id);
      }
    }
  }, [abort, enabled, land]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = () => {
      if (media.matches) {
        abort();
      }
    };
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, [abort]);

  useEffect(() => {
    const handleResize = () => {
      const active = activeRef.current;
      if (!active || (active.phase !== 'flying' && active.phase !== 'holding')) {
        return;
      }

      clearTimer(ghostExitTimerRef);
      setGhost((current) => current?.id === active.id ? null : current);
      if (active.dataArrived) {
        land(active.id);
      } else if (active.phase === 'flying') {
        enterHolding(active.id);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [clearTimer, enterHolding, land]);

  useEffect(() => () => {
    clearLifecycleTimers();
    clearTimer(ghostExitTimerRef);
    activeRef.current = null;
  }, [clearLifecycleTimers, clearTimer]);

  const layerProps = useMemo<MountFlightLayerProps>(() => ({
    ghost,
    onFlightFinished,
    onGhostExitFinished
  }), [ghost, onFlightFinished, onGhostExitFinished]);

  return { effect, begin, abort, layerProps };
}

export function MountFlightLayer({
  ghost,
  onFlightFinished,
  onGhostExitFinished
}: MountFlightLayerProps): ReactPortal | null {
  const ghostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ghostRef.current;
    if (!element || !ghost) {
      return;
    }

    if (ghost.phase === 'holding') {
      element.style.transform = targetTransform(ghost.target);
      return;
    }

    if (typeof element.animate !== 'function') {
      element.style.transform = targetTransform(ghost.target);
      if (ghost.phase === 'exiting') {
        element.style.opacity = '0';
      }
      const timer = setTimeout(() => {
        if (ghost.phase === 'flying') {
          onFlightFinished(ghost.id);
        } else {
          onGhostExitFinished(ghost.id);
        }
      }, ghost.phase === 'flying' ? SLOT_MOUNT_TIMINGS.flightMs : SLOT_MOUNT_TIMINGS.ghostFadeMs);
      return () => clearTimeout(timer);
    }

    if (ghost.phase === 'exiting') {
      const computed = window.getComputedStyle(element);
      const currentTransform = computed.transform === 'none' ? targetTransform(ghost.target) : computed.transform;
      const animation = element.animate([
        { opacity: Number.parseFloat(computed.opacity) || 1, transform: currentTransform },
        { opacity: 0, transform: `${currentTransform} scale(0.92)` }
      ], {
        duration: SLOT_MOUNT_TIMINGS.ghostFadeMs,
        easing: 'ease-out',
        fill: 'forwards'
      });
      animation.onfinish = () => onGhostExitFinished(ghost.id);
      return () => {
        animation.onfinish = null;
        animation.cancel();
      };
    }

    const sourceScaleX = ghost.source.width / ghost.target.width;
    const sourceScaleY = ghost.source.height / ghost.target.height;
    const midpointX = (ghost.source.left + ghost.target.left) / 2;
    const midpointY = Math.min(ghost.source.top, ghost.target.top) - 90;
    const midpointScaleX = (sourceScaleX + 1) / 2;
    const midpointScaleY = (sourceScaleY + 1) / 2;
    const animation = element.animate([
      {
        opacity: 0.96,
        transform: viewportTransform(ghost.source.left, ghost.source.top, sourceScaleX, sourceScaleY)
      },
      {
        opacity: 1,
        transform: viewportTransform(midpointX, midpointY, midpointScaleX, midpointScaleY),
        offset: 0.5
      },
      {
        opacity: 1,
        transform: targetTransform(ghost.target)
      }
    ], {
      duration: SLOT_MOUNT_TIMINGS.flightMs,
      easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)',
      fill: 'forwards'
    });
    animation.onfinish = () => {
      try {
        animation.commitStyles();
      } catch {
        element.style.transform = targetTransform(ghost.target);
      }
      animation.cancel();
      onFlightFinished(ghost.id);
    };
    return () => {
      animation.onfinish = null;
      if (animation.playState === 'running') {
        try {
          animation.commitStyles();
        } catch {
          // commitStyles가 없는 브라우저는 다음 단계의 target transform으로 안전하게 폴백한다.
        }
      }
      animation.cancel();
    };
  }, [ghost, onFlightFinished, onGhostExitFinished]);

  if (!ghost || typeof document === 'undefined') {
    return null;
  }

  const style: CSSProperties = {
    position: 'fixed',
    left: 0,
    top: 0,
    zIndex: 70,
    width: ghost.target.width,
    height: ghost.target.height,
    pointerEvents: 'none',
    transformOrigin: 'top left'
  };

  return createPortal(
    <div
      key={ghost.id}
      ref={ghostRef}
      data-testid="mount-flight-ghost"
      data-phase={ghost.phase}
      aria-hidden="true"
      className="mount-flight-ghost pointer-events-none fixed left-0 top-0 z-[70]"
      style={style}
    >
      <img
        src={ghost.src}
        alt=""
        draggable={false}
        className="mount-flight-ghost-img block h-full w-full object-fill"
      />
    </div>,
    document.body
  );
}

function toPublicEffect(active: ActiveMountFlight): MountEffect {
  return {
    id: active.id,
    category: active.category,
    phase: active.phase,
    hadItems: active.hadItems
  };
}

function categorySignature(items: QuoteDraftItem[], category: PartCategory): string {
  return items
    .filter((item) => item.category === category)
    .map((item) => `${item.partId}:${item.quantity}`)
    .sort()
    .join('|');
}

function partQuantity(items: QuoteDraftItem[], category: PartCategory, partId: string): number {
  return items
    .filter((item) => item.category === category && item.partId === partId)
    .reduce((quantity, item) => quantity + item.quantity, 0);
}

function hasRequestedArrival(active: ActiveMountFlight, items: QuoteDraftItem[]): boolean {
  return active.expectedPartId
    ? partQuantity(items, active.category, active.expectedPartId) > active.expectedBaselineQuantity
    : categorySignature(items, active.category) !== active.baselineSignature;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isUsableRect(rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'> | ViewportRect): boolean {
  return [rect.left, rect.top, rect.width, rect.height].every((value) => Number.isFinite(value))
    && rect.width > 0
    && rect.height > 0;
}

function viewportTransform(left: number, top: number, scaleX: number, scaleY: number): string {
  return `translate3d(${left}px, ${top}px, 0) scale(${scaleX}, ${scaleY})`;
}

function targetTransform(target: ViewportRect): string {
  return viewportTransform(target.left, target.top, 1, 1);
}
