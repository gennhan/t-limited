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

  const isCompleted =
    Boolean(params.forceCompleted) ||
    Boolean(prev?.completed) ||
    (safeDuration > 10 && safeTime / safeDuration >= 0.85);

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
