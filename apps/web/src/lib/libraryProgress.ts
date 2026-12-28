import type { LibraryEpisode, LibraryLevel, LibrarySeries } from '../types/tv';

export interface EpisodeWatchProgress {
  completed: boolean;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

export interface SeriesLastEpisode {
  episodeId: string;
  title: string;
  currentTime: number;
  updatedAt: number;
}

export interface LibraryProgressStore {
  episodes: Record<string, EpisodeWatchProgress>;
  lastBySeries: Record<string, SeriesLastEpisode>;
}

const STORAGE_KEY = 'kidsafe_littlefox_progress_v1';

export function readLibraryProgress(): LibraryProgressStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { episodes: {}, lastBySeries: {} };
    }
    const parsed = JSON.parse(raw) as Partial<LibraryProgressStore>;
    return {
      episodes:
        parsed.episodes && typeof parsed.episodes === 'object'
          ? parsed.episodes
          : {},
      lastBySeries:
        parsed.lastBySeries && typeof parsed.lastBySeries === 'object'
          ? parsed.lastBySeries
          : {},
    };
  } catch {
    return { episodes: {}, lastBySeries: {} };
  }
}

function writeLibraryProgress(store: LibraryProgressStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Bỏ qua nếu trình duyệt chặn localStorage
  }
}

export function saveEpisodeProgress(params: {
  seriesId: string;
  episodeId: string;
  episodeTitle: string;
  currentTime: number;
  duration: number;
  forceCompleted?: boolean;
}): LibraryProgressStore {
  const store = readLibraryProgress();
  const prev = store.episodes[params.episodeId];
  const safeDuration = Number.isFinite(params.duration) && params.duration > 0 ? params.duration : 0;
  const safeTime = Number.isFinite(params.currentTime) && params.currentTime >= 0 ? params.currentTime : 0;

  const reachedEnd =
    Boolean(params.forceCompleted) ||
    (safeDuration > 10 && safeTime / safeDuration >= 0.9);

  // Nếu người dùng tua lùi hoặc xem lại ở đoạn giữa tập (> 5s và < 90%) thì coi là đang xem dở để Auto-Resume đúng vị trí.
  // Nếu mới mở < 5s rồi thoát ngay thì giữ nguyên trạng thái đã xem trước đó.
  const isCompleted = reachedEnd || (Boolean(prev?.completed) && safeTime < 5);

  const now = Date.now();

  store.episodes[params.episodeId] = {
    completed: isCompleted,
    currentTime: params.forceCompleted ? 0 : Math.floor(safeTime),
    duration: Math.floor(safeDuration),
    updatedAt: now,
  };

  store.lastBySeries[params.seriesId] = {
    episodeId: params.episodeId,
    title: params.episodeTitle,
    currentTime: params.forceCompleted ? 0 : Math.floor(safeTime),
    updatedAt: now,
  };

  writeLibraryProgress(store);
  return store;
}

export interface RecentSeriesResumeItem {
  series: LibrarySeries;
  episode: LibraryEpisode;
  episodeIndex: number;
  currentTime: number;
  duration: number;
  isNextEpisode: boolean;
  updatedAt: number;
}

/** Lấy danh sách tối đa `limit` bộ truyện bé xem gần nhất để hiện ở hàng "Xem tiếp gần đây" */
export function getRecentSeriesItems(
  levels: LibraryLevel[],
  store: LibraryProgressStore,
  limit = 4,
): RecentSeriesResumeItem[] {
  const seriesById = new Map<string, LibrarySeries>();
  for (const level of levels) {
    for (const s of level.series) {
      seriesById.set(s.id, s);
    }
  }

  const items: RecentSeriesResumeItem[] = [];

  for (const [seriesId, last] of Object.entries(store.lastBySeries)) {
    const series = seriesById.get(seriesId);
    if (!series || series.episodes.length === 0) continue;

    const lastIdx = series.episodes.findIndex((e) => e.id === last.episodeId);
    if (lastIdx === -1) continue;

    const lastEp = series.episodes[lastIdx];
    const lastProg = store.episodes[lastEp.id];

    // Nếu tập gần nhất đã xem xong -> tự gợi ý tập tiếp theo trong cùng bộ truyện
    let targetIdx = lastIdx;
    let isNextEpisode = false;
    if (lastProg?.completed && lastIdx + 1 < series.episodes.length) {
      targetIdx = lastIdx + 1;
      isNextEpisode = true;
    }

    const targetEp = series.episodes[targetIdx];
    const targetProg = store.episodes[targetEp.id];

    items.push({
      series,
      episode: targetEp,
      episodeIndex: targetIdx,
      currentTime: isNextEpisode ? 0 : targetProg?.currentTime ?? 0,
      duration: targetProg?.duration ?? 0,
      isNextEpisode,
      updatedAt: last.updatedAt || 0,
    });
  }

  return items.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, limit);
}
