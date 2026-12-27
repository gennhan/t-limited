import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ALLOWED_VIDEO_EXTENSIONS,
  COVER_FILE_CANDIDATES,
  sha1Hex,
} from './config.js';

export interface LibraryEpisode {
  id: string;
  title: string;
  fileName: string;
  relativePath: string;
  streamUrl: string;
  thumbUrl: string;
  subtitleUrl: string | null;
}

export interface LibrarySeries {
  id: string;
  levelName: string;
  name: string;
  relativePath: string;
  episodeCount: number;
  coverUrl: string;
  episodes: LibraryEpisode[];
}

export interface LibraryLevel {
  id: string;
  name: string;
  relativePath: string;
  seriesCount: number;
  series: LibrarySeries[];
}

export interface LibraryResponse {
  mediaRoot: string;
  levelsCount: number;
  totalSeries: number;
  totalEpisodes: number;
  levels: LibraryLevel[];
}

const naturalCollator = new Intl.Collator('en', {
  numeric: true,
  sensitivity: 'base',
});

export function naturalCompare(a: string, b: string): number {
  return naturalCollator.compare(a, b);
}

function formatEpisodeTitle(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, '');
  return withoutExt.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function buildAssetUrl(
  endpoint: '/api/stream' | '/api/thumb' | '/api/subtitle',
  relativePath: string,
  token: string,
): string {
  const params = new URLSearchParams({ path: relativePath });
  if (token) {
    params.set('token', token);
  }
  return `${endpoint}?${params.toString()}`;
}

async function listSeriesFilesMap(
  seriesAbsDir: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const entries = await fs.readdir(seriesAbsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && !entry.name.startsWith('.')) {
        map.set(entry.name.toLowerCase(), entry.name);
      }
    }
  } catch {
    // Bỏ qua
  }
  return map;
}

function findMatchingSubtitleFile(
  videoFileName: string,
  filesByLowerName: Map<string, string>,
): string | null {
  const baseLower = videoFileName.replace(/\.[^.]+$/, '').toLowerCase();
  const candidates = [
    `${baseLower}.vtt`,
    `${baseLower}.en.vtt`,
    `${baseLower}.srt`,
    `${baseLower}.en.srt`,
  ];
  for (const cand of candidates) {
    const matched = filesByLowerName.get(cand);
    if (matched) return matched;
  }
  return null;
}

export async function findSeriesCoverFile(
  seriesAbsDir: string,
): Promise<string | null> {
  try {
    const entries = await fs.readdir(seriesAbsDir, { withFileTypes: true });
    const fileNames = new Map<string, string>();
    for (const entry of entries) {
      if (entry.isFile() && !entry.name.startsWith('.')) {
        fileNames.set(entry.name.toLowerCase(), entry.name);
      }
    }

    for (const candidate of COVER_FILE_CANDIDATES) {
      const matched = fileNames.get(candidate);
      if (matched) {
        return path.join(seriesAbsDir, matched);
      }
    }
  } catch {
    // Bỏ qua nếu không đọc được thư mục
  }
  return null;
}

export async function listSortedVideoFiles(
  seriesAbsDir: string,
): Promise<string[]> {
  try {
    const entries = await fs.readdir(seriesAbsDir, { withFileTypes: true });
    return entries
      .filter((entry) => {
        if (!entry.isFile() || entry.name.startsWith('.')) return false;
        const ext = path.extname(entry.name).toLowerCase();
        return ALLOWED_VIDEO_EXTENSIONS.has(ext);
      })
      .map((entry) => entry.name)
      .sort(naturalCompare);
  } catch {
    return [];
  }
}

export async function countLevels(mediaRoot: string): Promise<number> {
  try {
    const entries = await fs.readdir(mediaRoot, { withFileTypes: true });
    return entries.filter(
      (entry) => entry.isDirectory() && !entry.name.startsWith('.'),
    ).length;
  } catch {
    return 0;
  }
}

/**
 * Quét 3 cấp thư mục: Level -> Series -> Episodes (.mp4, .m4v, .webm)
 * Bỏ qua mọi thư mục/file ẩn bắt đầu bằng `.` (như `.thumbs`)
 * Sắp xếp tự nhiên (1, 2, ..., 10)
 */
export async function scanMediaLibrary(
  mediaRoot: string,
  tokenForUrls: string,
): Promise<LibraryResponse> {
  let rootEntries;
  try {
    rootEntries = await fs.readdir(mediaRoot, { withFileTypes: true });
  } catch {
    return {
      mediaRoot,
      levelsCount: 0,
      totalSeries: 0,
      totalEpisodes: 0,
      levels: [],
    };
  }

  const levelDirs = rootEntries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort(naturalCompare);

  const levels: LibraryLevel[] = [];
  let totalSeries = 0;
  let totalEpisodes = 0;

  for (const levelName of levelDirs) {
    const levelAbsDir = path.join(mediaRoot, levelName);
    let seriesEntries;
    try {
      seriesEntries = await fs.readdir(levelAbsDir, { withFileTypes: true });
    } catch {
      continue;
    }

    const seriesDirs = seriesEntries
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort(naturalCompare);

    const seriesList: LibrarySeries[] = [];

    for (const seriesName of seriesDirs) {
      const seriesAbsDir = path.join(levelAbsDir, seriesName);
      const seriesRelPath = `${levelName}/${seriesName}`;
      const videoFiles = await listSortedVideoFiles(seriesAbsDir);

      if (videoFiles.length === 0) continue;

      const filesByLowerName = await listSeriesFilesMap(seriesAbsDir);

      const episodes: LibraryEpisode[] = videoFiles.map((fileName) => {
        const relativePath = `${seriesRelPath}/${fileName}`;
        const subFile = findMatchingSubtitleFile(fileName, filesByLowerName);
        const subtitleUrl = subFile
          ? buildAssetUrl(
              '/api/subtitle',
              `${seriesRelPath}/${subFile}`,
              tokenForUrls,
            )
          : null;

        return {
          id: sha1Hex(relativePath).slice(0, 16),
          title: formatEpisodeTitle(fileName),
          fileName,
          relativePath,
          streamUrl: buildAssetUrl('/api/stream', relativePath, tokenForUrls),
          thumbUrl: buildAssetUrl('/api/thumb', relativePath, tokenForUrls),
          subtitleUrl,
        };
      });

      const coverFile = await findSeriesCoverFile(seriesAbsDir);
      const coverUrl = coverFile
        ? buildAssetUrl('/api/thumb', seriesRelPath, tokenForUrls)
        : episodes[0].thumbUrl;

      seriesList.push({
        id: sha1Hex(seriesRelPath).slice(0, 16),
        levelName,
        name: seriesName,
        relativePath: seriesRelPath,
        episodeCount: episodes.length,
        coverUrl,
        episodes,
      });

      totalSeries += 1;
      totalEpisodes += episodes.length;
    }

    levels.push({
      id: sha1Hex(levelName).slice(0, 12),
      name: levelName,
      relativePath: levelName,
      seriesCount: seriesList.length,
      series: seriesList,
    });
  }

  return {
    mediaRoot,
    levelsCount: levels.length,
    totalSeries,
    totalEpisodes,
    levels,
  };
}
