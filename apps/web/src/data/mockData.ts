import type {
  CategoryName,
  HouseholdConfig,
  LibraryLevel,
  TimetableDay,
  TimetableRow,
  VideoItem,
  WhitelistChannel,
  WhitelistChannelRow,
} from '../types/tv';

export const PRESET_CATEGORIES: string[] = [
  'Tiếng Anh',
  'Khoa học',
  'Toán học',
  'Hoạt hình',
  'Âm nhạc',
  'Tổng hợp',
];

export const MOCK_HOUSEHOLD: HouseholdConfig = {
  id: 'mock-household-001',
  pairing_code: '842915',
  family_name: 'Gia đình Bé Thóc',
  pin_code: '1234',
  daily_limit_minutes: 60,
  soft_warn_interval_minutes: 30,
  school_name: 'Trường Tiểu học Chu Văn An',
  class_name: 'Lớp 3A2',
  duty_note:
    'Thứ 4 trực nhật bảng • Chiều Thứ 5 mang hộp sáp màu & giấy A4 • Ôn bảng cửu chương 7 và 8 trước khi ngủ.',
  smartthings_device_id: '',
  smartthings_pat: '',
  current_video_title: '',
  last_active_at: null,
  media_server_url: '',
  media_server_token: '',
  library_only_mode: false,
  quiet_hours_enabled: false,
  quiet_start_time: '21:30',
  quiet_end_time: '06:30',
  quiet_label: 'Đến giờ đi ngủ rồi!',
};

export const MOCK_CATEGORIES: CategoryName[] = [
  'Tất cả',
  'Tiếng Anh',
  'Khoa học',
  'Toán học',
  'Hoạt hình',
];

const CHANNEL_ACCENTS: ReadonlyArray<[string, string]> = [
  ['#f59e0b', '#ef4444'],
  ['#06b6d4', '#2563eb'],
  ['#10b981', '#0d9488'],
  ['#ec4899', '#9333ea'],
  ['#ef4444', '#b91c1c'],
  ['#6366f1', '#0ea5e9'],
];

export const MOCK_CHANNELS: WhitelistChannel[] = [
  {
    id: 'ch-super-simple',
    channel_id: 'UCLsooMJoIpl_7ux2jvdPB-Q',
    channel_handle: '@SuperSimpleSongs',
    title: 'Super Simple Songs',
    shortName: 'Super Simple',
    category: 'Tiếng Anh',
    avatar_url: null,
    is_active: true,
    sort_order: 0,
    accentFrom: '#f59e0b',
    accentTo: '#ef4444',
    badgeText: 'SS',
    description: 'Bài hát thiếu nhi tiếng Anh vui nhộn, dễ nghe và phát âm chuẩn.',
  },
  {
    id: 'ch-scishow-kids',
    channel_id: 'UCRFIPG2u1DxKLNuE3y2SjHA',
    channel_handle: '@scishowkids',
    title: 'SciShow Kids',
    shortName: 'SciShow Kids',
    category: 'Khoa học',
    avatar_url: null,
    is_active: true,
    sort_order: 1,
    accentFrom: '#06b6d4',
    accentTo: '#2563eb',
    badgeText: 'SK',
    description: 'Khám phá thí nghiệm khoa học, động vật và hiện tượng tự nhiên.',
  },
  {
    id: 'ch-crash-course-kids',
    channel_id: 'UCONtPx56PSebXJOxbFv-2jQ',
    channel_handle: '@crashcoursekids',
    title: 'Crash Course Kids',
    shortName: 'Crash Course',
    category: 'Khoa học',
    avatar_url: null,
    is_active: true,
    sort_order: 2,
    accentFrom: '#10b981',
    accentTo: '#0d9488',
    badgeText: 'CC',
    description: 'Kiến thức khoa học & kỹ năng đọc hiểu cho học sinh tiểu học.',
  },
  {
    id: 'ch-numberblocks',
    channel_id: 'UCPlwvN0w4qFSP1FllALB92w',
    channel_handle: '@Numberblocks',
    title: 'Numberblocks',
    shortName: 'Numberblocks',
    category: 'Toán học',
    avatar_url: null,
    is_active: true,
    sort_order: 3,
    accentFrom: '#ec4899',
    accentTo: '#9333ea',
    badgeText: '123',
    description: 'Hoạt hình học đếm, cộng trừ nhân chia tư duy trực quan cho bé.',
  },
  {
    id: 'ch-ted-ed',
    channel_id: 'UCsooa4yRKGN_zEE8iknghZA',
    channel_handle: '@TEDEd',
    title: 'TED-Ed',
    shortName: 'TED-Ed',
    category: 'Hoạt hình',
    avatar_url: null,
    is_active: true,
    sort_order: 4,
    accentFrom: '#ef4444',
    accentTo: '#b91c1c',
    badgeText: 'TED',
    description: 'Phim hoạt hình giải đáp câu hỏi thú vị về thế giới quanh ta.',
  },
];

const ytThumb = (videoId: string) =>
  `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`;

export const MOCK_VIDEOS: VideoItem[] = [
  {
    id: 'aQysGkH70QU',
    channelId: 'UCLsooMJoIpl_7ux2jvdPB-Q',
    channelTitle: 'Super Simple Songs',
    category: 'Tiếng Anh',
    title: "Twinkle Twinkle Peppa's Lullaby | Super Simple Songs",
    durationLabel: '03:18',
    publishedLabel: 'Mới tuần này',
    thumbnailUrl: ytThumb('aQysGkH70QU'),
  },
  {
    id: 'WX_E1CAZjaQ',
    channelId: 'UCRFIPG2u1DxKLNuE3y2SjHA',
    channelTitle: 'SciShow Kids',
    category: 'Khoa học',
    title: 'KABOOM! All About Volcanoes! | Khám phá núi lửa',
    durationLabel: '14:22',
    publishedLabel: '2 ngày trước',
    thumbnailUrl: ytThumb('WX_E1CAZjaQ'),
  },
  {
    id: 'nQuzUw_GHM0',
    channelId: 'UCPlwvN0w4qFSP1FllALB92w',
    channelTitle: 'Numberblocks',
    category: 'Toán học',
    title: 'Tall Tales to Watch Whilst You Eat | Học đếm cùng Numberblocks',
    durationLabel: '15:04',
    publishedLabel: '3 ngày trước',
    thumbnailUrl: ytThumb('nQuzUw_GHM0'),
  },
  {
    id: 'j2IWjZe09q8',
    channelId: 'UCsooa4yRKGN_zEE8iknghZA',
    channelTitle: 'TED-Ed',
    category: 'Hoạt hình',
    title: 'Why does a microphone go eeeEEEeeeeEE? — Âm thanh hoạt động thế nào?',
    durationLabel: '04:45',
    publishedLabel: '4 ngày trước',
    thumbnailUrl: ytThumb('j2IWjZe09q8'),
  },
  {
    id: 'PkWU-lMdnJg',
    channelId: 'UCONtPx56PSebXJOxbFv-2jQ',
    channelTitle: 'Crash Course Kids',
    category: 'Khoa học',
    title: 'How to Compare and Contrast (Little Red Riding Hood) #6',
    durationLabel: '06:12',
    publishedLabel: '5 ngày trước',
    thumbnailUrl: ytThumb('PkWU-lMdnJg'),
  },
  {
    id: 'lGCLpg82QDU',
    channelId: 'UCLsooMJoIpl_7ux2jvdPB-Q',
    channelTitle: 'Super Simple Songs',
    category: 'Tiếng Anh',
    title: 'Best Kids Songs Playlist — Hát tiếng Anh vui mỗi ngày',
    durationLabel: '28:15',
    publishedLabel: '1 tuần trước',
    thumbnailUrl: ytThumb('lGCLpg82QDU'),
  },
  {
    id: '0jKoOUZ1GBM',
    channelId: 'UCRFIPG2u1DxKLNuE3y2SjHA',
    channelTitle: 'SciShow Kids',
    category: 'Khoa học',
    title: 'Every Kind of Volcano — Các loại núi lửa trên Trái Đất',
    durationLabel: '04:58',
    publishedLabel: '1 tuần trước',
    thumbnailUrl: ytThumb('0jKoOUZ1GBM'),
  },
  {
    id: 'wt8Oav74Hpk',
    channelId: 'UCPlwvN0w4qFSP1FllALB92w',
    channelTitle: 'Numberblocks',
    category: 'Toán học',
    title: 'Winter Counting Adventure — Học toán cộng trừ cùng Numberblocks',
    durationLabel: '18:30',
    publishedLabel: '1 tuần trước',
    thumbnailUrl: ytThumb('wt8Oav74Hpk'),
  },
  {
    id: 'ngjMB3Cq8tk',
    channelId: 'UCsooa4yRKGN_zEE8iknghZA',
    channelTitle: 'TED-Ed',
    category: 'Hoạt hình',
    title: 'Why does it sometimes feel impossible to wake up? — Giấc ngủ kỳ diệu',
    durationLabel: '05:10',
    publishedLabel: '2 tuần trước',
    thumbnailUrl: ytThumb('ngjMB3Cq8tk'),
  },
  {
    id: 'klu7TNy-7qw',
    channelId: 'UCONtPx56PSebXJOxbFv-2jQ',
    channelTitle: 'Crash Course Kids',
    category: 'Khoa học',
    title: 'Poetry Explained (Inside Out & Back Again) — Crash Course Kids #5',
    durationLabel: '06:40',
    publishedLabel: '2 tuần trước',
    thumbnailUrl: ytThumb('klu7TNy-7qw'),
  },
  {
    id: '4VinwOQkHGg',
    channelId: 'UCRFIPG2u1DxKLNuE3y2SjHA',
    channelTitle: 'SciShow Kids',
    category: 'Khoa học',
    title: 'The Yuckiest Animals — Những loài vật kỳ lạ trong tự nhiên',
    durationLabel: '12:08',
    publishedLabel: '2 tuần trước',
    thumbnailUrl: ytThumb('4VinwOQkHGg'),
  },
  {
    id: 'sxX8uOr8190',
    channelId: 'UCPlwvN0w4qFSP1FllALB92w',
    channelTitle: 'Numberblocks',
    category: 'Toán học',
    title: 'Full Counting Song & Math Games — Numberblocks Compilation',
    durationLabel: '11:25',
    publishedLabel: '3 tuần trước',
    thumbnailUrl: ytThumb('sxX8uOr8190'),
  },
  {
    id: 'Jt-18xu2hGg',
    channelId: 'UCsooa4yRKGN_zEE8iknghZA',
    channelTitle: 'TED-Ed',
    category: 'Hoạt hình',
    title: 'How can communities share food fairly? — Bài học về sẻ chia',
    durationLabel: '05:22',
    publishedLabel: '3 tuần trước',
    thumbnailUrl: ytThumb('Jt-18xu2hGg'),
  },
  {
    id: '3WWm929hbTw',
    channelId: 'UCONtPx56PSebXJOxbFv-2jQ',
    channelTitle: 'Crash Course Kids',
    category: 'Khoa học',
    title: 'Crash Course Kids Literature • Tuyển tập kỹ năng tư duy đọc hiểu',
    durationLabel: '24:15',
    publishedLabel: '1 tháng trước',
    thumbnailUrl: ytThumb('3WWm929hbTw'),
  },
];

export const MOCK_LITTLE_FOX_LEVELS: LibraryLevel[] = [
  {
    id: 'demo-level-2',
    name: 'Level 2',
    relativePath: 'Level 2',
    seriesCount: 2,
    series: [
      {
        id: 'demo-series-rocket-girl',
        levelName: 'Level 2',
        name: 'Rocket Girl',
        relativePath: 'Level 2/Rocket Girl',
        episodeCount: 3,
        coverUrl: '',
        episodes: [
          {
            id: 'demo-ep-rg-1',
            title: '01 Rocket Girl Arrives (Demo 15s)',
            fileName: '01 Rocket Girl Arrives.mp4',
            relativePath: 'Level 2/Rocket Girl/01 Rocket Girl Arrives.mp4',
            streamUrl:
              'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
            thumbUrl: '',
          },
          {
            id: 'demo-ep-rg-2',
            title: '02 The Big Rescue (Demo 15s)',
            fileName: '02 The Big Rescue.mp4',
            relativePath: 'Level 2/Rocket Girl/02 The Big Rescue.mp4',
            streamUrl:
              'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
            thumbUrl: '',
          },
          {
            id: 'demo-ep-rg-3',
            title: '03 Dr. Odd Strikes Again (Demo 15s)',
            fileName: '03 Dr. Odd Strikes Again.mp4',
            relativePath: 'Level 2/Rocket Girl/03 Dr. Odd Strikes Again.mp4',
            streamUrl:
              'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
            thumbUrl: '',
          },
        ],
      },
      {
        id: 'demo-series-wishing-well',
        levelName: 'Level 2',
        name: 'The Wishing Well',
        relativePath: 'Level 2/The Wishing Well',
        episodeCount: 2,
        coverUrl: '',
        episodes: [
          {
            id: 'demo-ep-ww-1',
            title: '01 The Magic Coin (Demo 60s)',
            fileName: '01 The Magic Coin.mp4',
            relativePath: 'Level 2/The Wishing Well/01 The Magic Coin.mp4',
            streamUrl:
              'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
            thumbUrl: '',
          },
          {
            id: 'demo-ep-ww-2',
            title: '02 Three Wishes (Demo 15s)',
            fileName: '02 Three Wishes.mp4',
            relativePath: 'Level 2/The Wishing Well/02 Three Wishes.mp4',
            streamUrl:
              'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4',
            thumbUrl: '',
          },
        ],
      },
    ],
  },
  {
    id: 'demo-level-3',
    name: 'Level 3',
    relativePath: 'Level 3',
    seriesCount: 1,
    series: [
      {
        id: 'demo-series-wizard-oz',
        levelName: 'Level 3',
        name: 'The Wizard of Oz',
        relativePath: 'Level 3/The Wizard of Oz',
        episodeCount: 2,
        coverUrl: '',
        episodes: [
          {
            id: 'demo-ep-oz-1',
            title: '01 The Cyclone (Demo 15s)',
            fileName: '01 The Cyclone.mp4',
            relativePath: 'Level 3/The Wizard of Oz/01 The Cyclone.mp4',
            streamUrl:
              'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
            thumbUrl: '',
          },
          {
            id: 'demo-ep-oz-2',
            title: '02 Yellow Brick Road (Demo 15s)',
            fileName: '02 Yellow Brick Road.mp4',
            relativePath: 'Level 3/The Wizard of Oz/02 Yellow Brick Road.mp4',
            streamUrl:
              'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
            thumbUrl: '',
          },
        ],
      },
    ],
  },
  {
    id: 'demo-level-4',
    name: 'Level 4',
    relativePath: 'Level 4',
    seriesCount: 1,
    series: [
      {
        id: 'demo-series-journey-west',
        levelName: 'Level 4',
        name: 'Journey to the West',
        relativePath: 'Level 4/Journey to the West',
        episodeCount: 2,
        coverUrl: '',
        episodes: [
          {
            id: 'demo-ep-jw-1',
            title: '01 The Monkey King (Demo 15s)',
            fileName: '01 The Monkey King.mp4',
            relativePath: 'Level 4/Journey to the West/01 The Monkey King.mp4',
            streamUrl:
              'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
            thumbUrl: '',
          },
          {
            id: 'demo-ep-jw-2',
            title: '02 Cloud Mountain (Demo 15s)',
            fileName: '02 Cloud Mountain.mp4',
            relativePath: 'Level 4/Journey to the West/02 Cloud Mountain.mp4',
            streamUrl:
              'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4',
            thumbUrl: '',
          },
        ],
      },
    ],
  },
  {
    id: 'demo-level-5',
    name: 'Level 5',
    relativePath: 'Level 5',
    seriesCount: 1,
    series: [
      {
        id: 'demo-series-sherlock',
        levelName: 'Level 5',
        name: 'Sherlock Holmes',
        relativePath: 'Level 5/Sherlock Holmes',
        episodeCount: 2,
        coverUrl: '',
        episodes: [
          {
            id: 'demo-ep-sh-1',
            title: '01 The Red-Headed League (Demo 15s)',
            fileName: '01 The Red-Headed League.mp4',
            relativePath: 'Level 5/Sherlock Holmes/01 The Red-Headed League.mp4',
            streamUrl:
              'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
            thumbUrl: '',
          },
          {
            id: 'demo-ep-sh-2',
            title: '02 A Scandal in Bohemia (Demo 15s)',
            fileName: '02 A Scandal in Bohemia.mp4',
            relativePath: 'Level 5/Sherlock Holmes/02 A Scandal in Bohemia.mp4',
            streamUrl:
              'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
            thumbUrl: '',
          },
        ],
      },
    ],
  },
];

export const EMPTY_TIMETABLE_TEMPLATE: TimetableDay[] = [
  { dayOfWeek: 2, dayLabel: 'Thứ Hai', shortLabel: 'T2', morningSubjects: [], afternoonSubjects: [] },
  { dayOfWeek: 3, dayLabel: 'Thứ Ba', shortLabel: 'T3', morningSubjects: [], afternoonSubjects: [] },
  { dayOfWeek: 4, dayLabel: 'Thứ Tư', shortLabel: 'T4', morningSubjects: [], afternoonSubjects: [] },
  { dayOfWeek: 5, dayLabel: 'Thứ Năm', shortLabel: 'T5', morningSubjects: [], afternoonSubjects: [] },
  { dayOfWeek: 6, dayLabel: 'Thứ Sáu', shortLabel: 'T6', morningSubjects: [], afternoonSubjects: [] },
  { dayOfWeek: 7, dayLabel: 'Thứ Bảy', shortLabel: 'T7', morningSubjects: [], afternoonSubjects: [] },
];

export const MOCK_TIMETABLE: TimetableDay[] = [
  {
    dayOfWeek: 2,
    dayLabel: 'Thứ Hai',
    shortLabel: 'T2',
    morningSubjects: ['Chào cờ', 'Toán', 'Tiếng Việt', 'Tiếng Anh'],
    afternoonSubjects: ['Tự nhiên & Xã hội', 'Luyện chữ đẹp', 'Đọc sách thư viện'],
  },
  {
    dayOfWeek: 3,
    dayLabel: 'Thứ Ba',
    shortLabel: 'T3',
    morningSubjects: ['Toán', 'Tiếng Việt', 'Tin học', 'Giáo dục thể chất'],
    afternoonSubjects: ['Tiếng Anh', 'Âm nhạc', 'Ôn tập Toán'],
  },
  {
    dayOfWeek: 4,
    dayLabel: 'Thứ Tư',
    shortLabel: 'T4',
    morningSubjects: ['Tiếng Việt', 'Toán', 'Đạo đức', 'Tiếng Anh'],
    afternoonSubjects: ['Khoa học vui', 'Luyện Tiếng Việt', 'Trực nhật lớp'],
  },
  {
    dayOfWeek: 5,
    dayLabel: 'Thứ Năm',
    shortLabel: 'T5',
    morningSubjects: ['Toán', 'Tiếng Việt', 'Tự nhiên & Xã hội', 'Giáo dục thể chất'],
    afternoonSubjects: ['Mỹ thuật (mang màu vẽ)', 'Tiếng Anh giao tiếp', 'Hoạt động trải nghiệm'],
  },
  {
    dayOfWeek: 6,
    dayLabel: 'Thứ Sáu',
    shortLabel: 'T6',
    morningSubjects: ['Toán', 'Tiếng Việt', 'Công nghệ', 'Sinh hoạt lớp'],
    afternoonSubjects: ['CLB Cờ vua', 'Ôn tập cuối tuần'],
  },
  {
    dayOfWeek: 7,
    dayLabel: 'Thứ Bảy',
    shortLabel: 'T7',
    morningSubjects: ['CLB Tiếng Anh thiếu nhi', 'Bơi lội / Thể thao'],
    afternoonSubjects: ['Đọc truyện tranh', 'Dọn góc học tập & chuẩn bị sách vở'],
  },
];

/** Chuyển bản ghi Supabase whitelist_channels sang model hiển thị trên TV */
export function mapChannelRowToUi(
  row: WhitelistChannelRow,
  index: number,
): WhitelistChannel {
  const [accentFrom, accentTo] = CHANNEL_ACCENTS[index % CHANNEL_ACCENTS.length];
  const words = row.title.trim().split(/\s+/).filter(Boolean);
  const badgeText =
    words.length >= 2
      ? `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase()
      : row.title.slice(0, 3).toUpperCase();

  return {
    id: row.id,
    channel_id: row.channel_id,
    channel_handle: row.channel_handle,
    title: row.title,
    shortName: row.title.length > 18 ? `${row.title.slice(0, 16)}…` : row.title,
    category: row.category || 'Tổng hợp',
    avatar_url: row.avatar_url,
    is_active: row.is_active,
    sort_order: row.sort_order,
    accentFrom,
    accentTo,
    badgeText: badgeText || 'YT',
    description: row.channel_handle
      ? `${row.channel_handle} • Kênh được phụ huynh phê duyệt`
      : 'Kênh được phụ huynh phê duyệt',
  };
}

/** Gộp các dòng bảng timetables từ Supabase vào đủ 6 ngày Thứ 2 - Thứ 7 */
export function mergeTimetableRows(rows: TimetableRow[]): TimetableDay[] {
  if (rows.length === 0) {
    return EMPTY_TIMETABLE_TEMPLATE.map((d) => ({
      ...d,
      morningSubjects: [...d.morningSubjects],
      afternoonSubjects: [...d.afternoonSubjects],
    }));
  }

  const byDay = new Map<number, TimetableRow>();
  for (const row of rows) {
    byDay.set(row.day_of_week, row);
  }

  return EMPTY_TIMETABLE_TEMPLATE.map((tpl) => {
    const matched = byDay.get(tpl.dayOfWeek);
    return {
      ...tpl,
      morningSubjects: matched?.morning_subjects ?? [],
      afternoonSubjects: matched?.afternoon_subjects ?? [],
    };
  });
}

/** Chuyển Date.getDay() (0=CN, 1=T2..6=T7) sang chuẩn VN (2=T2..7=T7, 8=CN) */
export function getVietnameseDayOfWeek(date: Date = new Date()): number {
  const jsDay = date.getDay();
  return jsDay === 0 ? 8 : jsDay + 1;
}

/** Ngày hiện tại theo múi giờ Việt Nam (Asia/Ho_Chi_Minh) dạng YYYY-MM-DD */
export function getVietnamDateKey(date: Date = new Date()): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback cho trình duyệt TV cũ không có timezone database
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatVietnameseDate(date: Date = new Date()): string {
  const dayNames = [
    'Chủ Nhật',
    'Thứ Hai',
    'Thứ Ba',
    'Thứ Tư',
    'Thứ Năm',
    'Thứ Sáu',
    'Thứ Bảy',
  ];
  const dayName = dayNames[date.getDay()];
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dayName}, ${dd}/${mm}/${yyyy}`;
}

export function formatClockTime(date: Date = new Date(), withSeconds = false): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  if (!withSeconds) return `${hh}:${mm}`;
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatWatchedSummary(watchedSeconds: number): string {
  const mins = Math.floor(watchedSeconds / 60);
  const secs = watchedSeconds % 60;
  if (mins === 0) return `${secs} giây`;
  if (secs === 0) return `${mins} phút`;
  return `${mins}p ${String(secs).padStart(2, '0')}s`;
}

export function formatRelativePublished(isoDate: string): string {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return 'Mới đăng';
  const diffHours = Math.max(0, Math.floor((Date.now() - ts) / 3_600_000));
  if (diffHours < 1) return 'Vừa đăng';
  if (diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Hôm qua';
  if (diffDays < 30) return `${diffDays} ngày trước`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths} tháng trước`;
}

export function formatPairingCode(code: string): string {
  const clean = code.replace(/\D/g, '').slice(0, 6);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)}-${clean.slice(3)}`;
}

function parseMinutesOfDay(hhmm: string | undefined, fallback: number): number {
  if (!hhmm) return fallback;
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return fallback;
  const h = Number.parseInt(match[1], 10);
  const m = Number.parseInt(match[2], 10);
  if (h < 0 || h > 23 || m < 0 || m > 59) return fallback;
  return h * 60 + m;
}

function getVietnamMinutesOfDay(date: Date): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const hPart = parts.find((p) => p.type === 'hour')?.value;
    const mPart = parts.find((p) => p.type === 'minute')?.value;
    if (hPart && mPart) {
      const h = Number.parseInt(hPart, 10) % 24;
      const m = Number.parseInt(mPart, 10);
      if (Number.isFinite(h) && Number.isFinite(m)) {
        return h * 60 + m;
      }
    }
  } catch {
    // Fallback giờ máy cục bộ cho TV cũ
  }
  return date.getHours() * 60 + date.getMinutes();
}

/** Kiểm tra thời điểm hiện tại có nằm trong khung giờ cấm xem (giờ ngủ / giờ học) hay không */
export function isWithinQuietHours(
  now: Date,
  enabled?: boolean,
  startHHMM?: string,
  endHHMM?: string,
): boolean {
  if (!enabled) return false;
  const start = parseMinutesOfDay(startHHMM, 21 * 60 + 30);
  const end = parseMinutesOfDay(endHHMM, 6 * 60 + 30);
  if (start === end) return false;

  const current = getVietnamMinutesOfDay(now);
  if (start < end) {
    // Khung giờ trong cùng 1 ngày (VD: 19:30 -> 20:30)
    return current >= start && current < end;
  }
  // Khung giờ qua đêm (VD: 21:30 -> 06:30 sáng hôm sau)
  return current >= start || current < end;
}

export interface UpcomingScheduleInfo {
  title: string;
  dayLabel: string;
  sessionLabel: string;
  subjects: string[];
}

export function getUpcomingSchedule(
  timetable: TimetableDay[],
  now: Date = new Date(),
): UpcomingScheduleInfo {
  const effective = timetable.length > 0 ? timetable : MOCK_TIMETABLE;
  const vnDay = getVietnameseDayOfWeek(now);
  const hour = now.getHours();

  if (vnDay === 8) {
    const monday = effective.find((d) => d.dayOfWeek === 2) ?? effective[0];
    return {
      title: 'Lịch học ngày mai',
      dayLabel: monday.dayLabel,
      sessionLabel: 'Buổi sáng',
      subjects:
        monday.morningSubjects.length > 0
          ? monday.morningSubjects
          : ['Chưa cập nhật môn học'],
    };
  }

  const today = effective.find((d) => d.dayOfWeek === vnDay);

  if (today && hour < 11) {
    return {
      title: 'Lịch học hôm nay',
      dayLabel: today.dayLabel,
      sessionLabel: 'Buổi sáng',
      subjects:
        today.morningSubjects.length > 0
          ? today.morningSubjects
          : ['Chưa cập nhật môn học'],
    };
  }

  if (today && hour < 17 && today.afternoonSubjects.length > 0) {
    return {
      title: 'Lịch học chiều nay',
      dayLabel: today.dayLabel,
      sessionLabel: 'Buổi chiều',
      subjects: today.afternoonSubjects,
    };
  }

  const nextVnDay = vnDay >= 7 ? 2 : vnDay + 1;
  const nextDay = effective.find((d) => d.dayOfWeek === nextVnDay) ?? effective[0];
  return {
    title: 'Lịch học buổi kế tiếp',
    dayLabel: nextDay.dayLabel,
    sessionLabel: 'Buổi sáng',
    subjects:
      nextDay.morningSubjects.length > 0
        ? nextDay.morningSubjects
        : ['Chưa cập nhật môn học'],
  };
}
