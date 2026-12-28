import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { normalizeTvKey, type TvKeyAction } from '../lib/tizenKeys';

export interface UseSpatialNavOptions {
  containerRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  initialFocusId?: string;
  onBack?: () => void;
  /** Callback thông báo khi phần tử đang focus thay đổi để ghi nhớ & khôi phục sau khi đóng overlay */
  onFocusChange?: (focusId: string) => void;
  /** Các dependency khi thay đổi danh sách phần tử (ví dụ đổi bộ lọc danh mục) */
  deps?: ReadonlyArray<unknown>;
}

function escapeFocusSelector(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/(["\\[\]])/g, '\\$1');
}

interface FocusableCandidate {
  id: string;
  element: HTMLElement;
  rect: DOMRect;
  cx: number;
  cy: number;
}

function getFocusableElements(container: HTMLElement | null): FocusableCandidate[] {
  if (!container) return [];
  const nodes = container.querySelectorAll<HTMLElement>('[data-focus-id]');
  const result: FocusableCandidate[] = [];

  nodes.forEach((el) => {
    if (el.getAttribute('data-focus-disabled') === 'true') return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const id = el.getAttribute('data-focus-id');
    if (!id) return;
    result.push({
      id,
      element: el,
      rect,
      cx: rect.left + rect.width / 2,
      cy: rect.top + rect.height / 2,
    });
  });

  return result;
}

function findNextCandidate(
  current: FocusableCandidate,
  candidates: FocusableCandidate[],
  direction: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT',
): FocusableCandidate | null {
  const others = candidates.filter((c) => c.id !== current.id);
  if (others.length === 0) return null;

  const isHorizontal = direction === 'LEFT' || direction === 'RIGHT';

  const pickBest = (
    pool: FocusableCandidate[],
    requireOverlap: boolean,
  ): FocusableCandidate | null => {
    let best: FocusableCandidate | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const cand of pool) {
      let inDirection = false;
      let edgeGap = 0;
      let hasCrossOverlap = false;
      let crossDist = 0;

      if (direction === 'RIGHT') {
        inDirection = cand.cx > current.cx + 4 && cand.rect.left >= current.rect.left + 4;
        edgeGap = Math.max(0, cand.rect.left - current.rect.right);
        const overlap =
          Math.min(current.rect.bottom, cand.rect.bottom) -
          Math.max(current.rect.top, cand.rect.top);
        hasCrossOverlap = overlap > -12;
        crossDist = Math.abs(cand.cy - current.cy);
      } else if (direction === 'LEFT') {
        inDirection = cand.cx < current.cx - 4 && cand.rect.right <= current.rect.right - 4;
        edgeGap = Math.max(0, current.rect.left - cand.rect.right);
        const overlap =
          Math.min(current.rect.bottom, cand.rect.bottom) -
          Math.max(current.rect.top, cand.rect.top);
        hasCrossOverlap = overlap > -12;
        crossDist = Math.abs(cand.cy - current.cy);
      } else if (direction === 'DOWN') {
        inDirection = cand.cy > current.cy + 4 && cand.rect.top >= current.rect.top + 4;
        edgeGap = Math.max(0, cand.rect.top - current.rect.bottom);
        const overlap =
          Math.min(current.rect.right, cand.rect.right) -
          Math.max(current.rect.left, cand.rect.left);
        hasCrossOverlap = overlap > 0;
        crossDist = Math.abs(cand.cx - current.cx);
      } else {
        inDirection = cand.cy < current.cy - 4 && cand.rect.bottom <= current.rect.bottom - 4;
        edgeGap = Math.max(0, current.rect.top - cand.rect.bottom);
        const overlap =
          Math.min(current.rect.right, cand.rect.right) -
          Math.max(current.rect.left, cand.rect.left);
        hasCrossOverlap = overlap > 0;
        crossDist = Math.abs(cand.cx - current.cx);
      }

      if (!inDirection) continue;
      if (requireOverlap && !hasCrossOverlap) continue;

      const primaryDist = isHorizontal
        ? Math.abs(cand.cx - current.cx)
        : Math.abs(cand.cy - current.cy);

      // Ưu tiên mạnh phần tử gần nhất theo trục di chuyển & thẳng hàng theo trục vuông góc
      const crossWeight = hasCrossOverlap ? 0.35 : 2.6;
      const score = edgeGap * 1.8 + primaryDist * 0.4 + crossDist * crossWeight;

      if (score < bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    return best;
  };

  if (isHorizontal) {
    // Với Trái/Phải: ưu tiên các phần tử cùng hàng (có giao nhau theo trục dọc)
    const sameRow = pickBest(others, true);
    if (sameRow) return sameRow;

    // Chỉ cho phép nhảy chéo sang cột khác ở layout 2 cột có khai báo tường minh
    const currentGroup = current.element.getAttribute('data-focus-group');
    if (currentGroup === 'two-col-left' || currentGroup === 'two-col-right') {
      const targetGroup =
        currentGroup === 'two-col-left' ? 'two-col-right' : 'two-col-left';
      const oppositeCol = others.filter(
        (c) => c.element.getAttribute('data-focus-group') === targetGroup,
      );
      if (oppositeCol.length > 0) {
        return pickBest(oppositeCol, false);
      }
    }

    return null;
  }

  // Với Lên/Xuống: ưu tiên thẳng cột trước, nếu không có thì lấy hàng gần nhất theo trục dọc
  return pickBest(others, false);
}

export function useSpatialNav({
  containerRef,
  enabled,
  initialFocusId,
  onBack,
  onFocusChange,
  deps = [],
}: UseSpatialNavOptions) {
  const [focusedId, setFocusedIdState] = useState<string | null>(
    initialFocusId ?? null,
  );
  const focusedIdRef = useRef<string | null>(focusedId);
  const actionsMapRef = useRef<Map<string, () => void>>(new Map());
  const onBackRef = useRef(onBack);
  const onFocusChangeRef = useRef(onFocusChange);

  focusedIdRef.current = focusedId;
  onBackRef.current = onBack;
  onFocusChangeRef.current = onFocusChange;

  const setFocusedId = useCallback((id: string | null) => {
    focusedIdRef.current = id;
    setFocusedIdState(id);
    if (id) {
      onFocusChangeRef.current?.(id);
    }
  }, []);

  // Đảm bảo luôn có 1 phần tử hợp lệ đang focus và tự khôi phục focus khi enabled chuyển false -> true
  useEffect(() => {
    if (!enabled) return;

    // Lấy lại focus cửa sổ sau khi đóng overlay hoặc gỡ iframe YouTube trên Tizen Chromium
    try {
      window.focus();
    } catch {
      // Bỏ qua
    }

    const frame = window.requestAnimationFrame(() => {
      const items = getFocusableElements(containerRef.current);
      if (items.length === 0) return;

      const currentId = focusedIdRef.current;
      const stillExists = currentId && items.some((i) => i.id === currentId);

      if (stillExists && currentId) {
        onFocusChangeRef.current?.(currentId);
        return;
      }

      if (initialFocusId && items.some((i) => i.id === initialFocusId)) {
        setFocusedId(initialFocusId);
      } else {
        setFocusedId(items[0].id);
      }
    });

    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, initialFocusId, containerRef, setFocusedId, ...deps]);

  // Cuộn mượt phần tử đang focus vào vùng nhìn thấy của TV (tương thích Chromium 69+)
  useEffect(() => {
    if (!enabled || !focusedId || !containerRef.current) return;
    const el = containerRef.current.querySelector<HTMLElement>(
      `[data-focus-id="${escapeFocusSelector(focusedId)}"]`,
    );
    if (!el) return;

    try {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    } catch {
      try {
        el.scrollIntoView(false);
      } catch {
        // Bỏ qua
      }
    }
  }, [enabled, focusedId, containerRef]);

  // Lắng nghe phím D-Pad + Enter + Back
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const { action } = normalizeTvKey(event);

      if (
        action === 'UP' ||
        action === 'DOWN' ||
        action === 'LEFT' ||
        action === 'RIGHT'
      ) {
        event.preventDefault();
        event.stopPropagation();

        const candidates = getFocusableElements(containerRef.current);
        if (candidates.length === 0) return;

        const current = candidates.find((c) => c.id === focusedIdRef.current);
        if (!current) {
          setFocusedId(candidates[0].id);
          return;
        }

        const next = findNextCandidate(
          current,
          candidates,
          action as Extract<TvKeyAction, 'UP' | 'DOWN' | 'LEFT' | 'RIGHT'>,
        );
        if (next) {
          setFocusedId(next.id);
        }
        return;
      }

      if (action === 'ENTER') {
        event.preventDefault();
        event.stopPropagation();

        const id = focusedIdRef.current;
        if (!id) return;
        const handler = actionsMapRef.current.get(id);
        if (handler) {
          handler();
        }
        return;
      }

      if (action === 'BACK') {
        if (onBackRef.current) {
          event.preventDefault();
          event.stopPropagation();
          onBackRef.current();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, containerRef, setFocusedId]);

  const isFocused = useCallback(
    (id: string) => enabled && focusedId === id,
    [enabled, focusedId],
  );

  const getItemProps = useCallback(
    (id: string, onSelect?: () => void, group?: string) => {
      if (onSelect) {
        actionsMapRef.current.set(id, onSelect);
      } else {
        actionsMapRef.current.delete(id);
      }

      return {
        'data-focus-id': id,
        'data-focus-group': group,
        tabIndex: -1,
        onClick: () => {
          setFocusedId(id);
          onSelect?.();
        },
      };
    },
    [setFocusedId],
  );

  return {
    focusedId,
    setFocusedId,
    isFocused,
    getItemProps,
  };
}

/** Tiện ích gộp class viền focus TV cực rõ (`ring-4 ring-yellow-400 scale-105`) nổi bật trên nền Cosmic Pop */
export function tvFocusClass(focused: boolean): string {
  return focused
    ? 'ring-4 ring-yellow-400 scale-105 z-20 transition-transform duration-150 shadow-[0_0_26px_rgba(255,77,141,0.38)]'
    : 'transition-transform duration-150';
}
