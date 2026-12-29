/**
 * Material Symbols Rounded untuk RushTune (Material You / Material 3).
 * Font subset (lihat styles.css @font-face) dirender lewat karakter PUA (bukan ligature)
 * supaya nama ikon tidak pernah tampil sebagai teks saat font belum siap.
 * Dihasilkan otomatis dari codepoints resmi Google Material Symbols Rounded.
 */
const GLYPH = {"account_circle":"f20b","add":"e145","add_circle_outline":"e990","album":"e019","arrow_downward":"e5db","auto_awesome":"e65f","bar_chart":"e26b","bolt":"ea0b","calendar_month":"ebcc","casino":"eb40","cast":"e307","celebration":"ea65","chat_bubble":"e0cb","check":"e668","check_circle":"f0be","chevron_left":"e5cb","chevron_right":"e5cc","circle":"ef4a","close":"e5cd","cloud":"f15c","cloud_download":"e2c0","cloud_off":"e2c1","code":"e86f","content_copy":"e14d","content_paste":"e14f","dark_mode":"e51c","delete":"e92e","directions_car":"eff7","download":"f090","download_done":"f091","edit":"f097","emoji_events":"ea23","equalizer":"e01d","error":"f8b6","expand_more":"e5cf","explore":"e87a","fast_forward":"e01f","fast_rewind":"e020","favorite":"e87e","folder":"e2c7","folder_open":"e2c8","format_list_bulleted":"e241","fullscreen":"e5d0","fullscreen_exit":"e5d1","graphic_eq":"e1b8","grid_view":"e9b0","groups":"f233","headphones":"f01f","history":"e8b3","home":"e9b2","image":"e3f4","inbox":"e156","info":"e88e","insights":"f092","keyboard":"e312","label":"e893","library_music":"e030","light_mode":"e518","lightbulb":"e90f","local_cafe":"eb44","local_fire_department":"ef55","lock":"e899","lock_open":"e898","login":"ea77","logout":"e9ba","lyrics":"ec0b","memory":"e322","menu":"e5d2","menu_book":"ea19","mic":"e31d","mic_off":"e02b","monitor_heart":"eaa2","more_horiz":"e5d3","more_vert":"e5d4","movie":"e404","music_note":"e405","offline_pin":"e90a","open_in_new":"e89e","palette":"e40a","pause":"e034","pause_circle":"e1a2","person":"f0d3","piano":"e521","picture_in_picture_alt":"e911","play_arrow":"e037","play_circle":"e1c4","playlist_add":"e03b","playlist_play":"e05f","public":"e80b","queue_music":"e03d","queue_play_next":"e066","radio":"e03e","radio_button_checked":"e837","rainy":"f176","refresh":"e5d5","repeat":"e040","repeat_one":"e041","save":"e161","schedule":"efd6","search":"ef7a","send":"e163","sensors":"e51e","settings":"e8b8","share":"e80d","shield":"e9e0","shuffle":"e043","skip_next":"e044","skip_previous":"e045","smart_display":"f06a","speaker":"e32d","speed":"e9e4","sports_esports":"ea28","star":"f09a","stars":"e8d0","stop":"e047","stop_circle":"ef71","storage":"e1db","subject":"e8d2","subtitles":"e048","sync":"e627","sync_problem":"e629","system_update":"f2cd","terminal":"eb8e","timer":"e425","translate":"e8e2","tune":"e429","tv":"e63b","upload":"f09b","vertical_split":"e949","volume_off":"e04f","volume_up":"e050","warning":"f083","wifi":"e63e"};

const KEY_TO_MS = {"home":"home","search":"search","charts":"insights","radio":"radio","downloads":"download","heart":"favorite","history":"history","playlist":"playlist_play","plus":"add","shuffle":"shuffle","prev":"skip_previous","play":"play_arrow","pause":"pause","next":"skip_next","repeat":"repeat","repeatOne":"repeat_one","lyrics":"lyrics","eq":"graphic_eq","volume":"volume_up","mute":"volume_off","menu":"menu","chevronDown":"expand_more","settings":"settings","x":"close","keyboard":"keyboard","moon":"dark_mode","trash":"delete","lightning":"bolt","queue":"queue_music","translate":"translate","sync":"sync","mic":"mic","album":"album","user":"person","wifi":"wifi","cloud":"cloud","stage":"grid_view","dotsVertical":"more_vert","dotsHorizontal":"more_horiz","globe":"public","party":"celebration","speaker":"speaker","tv":"tv","clock":"schedule","playNext":"queue_play_next","sparkles":"auto_awesome","flame":"local_fire_department","coffee":"local_cafe","disc":"radio_button_checked","music":"music_note","guitar":"music_note","piano":"piano","drum":"graphic_eq","book":"menu_book","calendar":"calendar_month","trophy":"emoji_events","check":"check","alert":"warning","externalLink":"open_in_new","clipboard":"content_paste","upload":"upload","palette":"palette","cpu":"memory","sliders":"tune","cassette":"album","timer":"timer","car":"directions_car","cloudRain":"rainy","database":"storage","dices":"casino","headphones":"headphones","lightbulb":"lightbulb","zap":"bolt"};

/** Render satu ikon Material Symbols Rounded. */
export function ms(name, size = 16, opts) {
  const hex = GLYPH[name];
  if (!hex) return '';
  const o = opts || {};
  const filled = !!o.filled;
  const cls = ['msr', filled ? 'msr--fill' : '', o.cls || ''].filter(Boolean).join(' ');
  const weight = o.weight || (filled ? 500 : 400);
  const opsz = o.opsz || 24;
  const grade = o.grade != null ? o.grade : 0;
  return '<span class="' + cls + '" style="font-size:' + size + 'px;font-variation-settings:\'FILL\' ' + (filled ? 1 : 0) + ',\'wght\' ' + weight + ',\'GRAD\' ' + grade + ',\'opsz\' ' + opsz + '" aria-hidden="true">&#x' + hex + ';</span>';
}

export const Icons = {
  home: (s = 16) => ms('home', s),
  search: (s = 16) => ms('search', s),
  charts: (s = 16) => ms('insights', s),
  radio: (s = 16) => ms('radio', s),
  downloads: (s = 16) => ms('download', s),
  heart: (s = 16, filled = false) => ms('favorite', s, { filled }),
  history: (s = 16) => ms('history', s),
  playlist: (s = 16) => ms('playlist_play', s),
  plus: (s = 16) => ms('add', s),
  shuffle: (s = 16) => ms('shuffle', s),
  prev: (s = 16) => ms('skip_previous', s),
  play: (s = 16) => ms('play_arrow', s),
  pause: (s = 16) => ms('pause', s),
  next: (s = 16) => ms('skip_next', s),
  repeat: (s = 16) => ms('repeat', s),
  repeatOne: (s = 16) => ms('repeat_one', s),
  lyrics: (s = 16) => ms('lyrics', s),
  eq: (s = 16) => ms('graphic_eq', s),
  volume: (s = 16) => ms('volume_up', s),
  mute: (s = 16) => ms('volume_off', s),
  menu: (s = 16) => ms('menu', s),
  chevronDown: (s = 16) => ms('expand_more', s),
  settings: (s = 16) => ms('settings', s),
  x: (s = 16) => ms('close', s),
  keyboard: (s = 16) => ms('keyboard', s),
  moon: (s = 16) => ms('dark_mode', s),
  trash: (s = 16) => ms('delete', s),
  lightning: (s = 16) => ms('bolt', s),
  queue: (s = 16) => ms('queue_music', s),
  translate: (s = 16) => ms('translate', s),
  sync: (s = 16) => ms('sync', s),
  mic: (s = 16) => ms('mic', s),
  album: (s = 16) => ms('album', s),
  user: (s = 16) => ms('person', s),
  wifi: (s = 16) => ms('wifi', s),
  cloud: (s = 16) => ms('cloud', s),
  stage: (s = 16) => ms('grid_view', s),
  dotsVertical: (s = 16) => ms('more_vert', s),
  dotsHorizontal: (s = 16) => ms('more_horiz', s),
  globe: (s = 16) => ms('public', s),
  party: (s = 16) => ms('celebration', s),
  speaker: (s = 16) => ms('speaker', s),
  tv: (s = 16) => ms('tv', s),
  clock: (s = 16) => ms('schedule', s),
  playNext: (s = 16) => ms('queue_play_next', s),
  sparkles: (s = 16) => ms('auto_awesome', s),
  flame: (s = 16) => ms('local_fire_department', s),
  coffee: (s = 16) => ms('local_cafe', s),
  disc: (s = 16) => ms('radio_button_checked', s),
  music: (s = 16) => ms('music_note', s),
  guitar: (s = 16) => ms('music_note', s),
  piano: (s = 16) => ms('piano', s),
  drum: (s = 16) => ms('graphic_eq', s),
  book: (s = 16) => ms('menu_book', s),
  calendar: (s = 16) => ms('calendar_month', s),
  trophy: (s = 16) => ms('emoji_events', s),
  check: (s = 16) => ms('check', s),
  alert: (s = 16) => ms('warning', s),
  externalLink: (s = 16) => ms('open_in_new', s),
  clipboard: (s = 16) => ms('content_paste', s),
  upload: (s = 16) => ms('upload', s),
  palette: (s = 16) => ms('palette', s),
  cpu: (s = 16) => ms('memory', s),
  sliders: (s = 16) => ms('tune', s),
  cassette: (s = 16) => ms('album', s),
  timer: (s = 16) => ms('timer', s),
  car: (s = 16) => ms('directions_car', s),
  cloudRain: (s = 16) => ms('rainy', s),
  database: (s = 16) => ms('storage', s),
  dices: (s = 16) => ms('casino', s),
  headphones: (s = 16) => ms('headphones', s),
  lightbulb: (s = 16) => ms('lightbulb', s),
  zap: (s = 16) => ms('bolt', s),
  login: (s = 16) => ms('login', s),
  logout: (s = 16) => ms('logout', s),
  accountCircle: (s = 16) => ms('account_circle', s),
  playCircle: (s = 16) => ms('play_circle', s),
  pauseCircle: (s = 16) => ms('pause_circle', s),
  stopCircle: (s = 16) => ms('stop_circle', s),
  folder: (s = 16) => ms('folder', s),
  folderOpen: (s = 16) => ms('folder_open', s),
  video: (s = 16) => ms('movie', s),
  error: (s = 16) => ms('error', s),
  info: (s = 16) => ms('info', s),
  lock: (s = 16) => ms('lock', s),
  lockOpen: (s = 16) => ms('lock_open', s),
  cloudDownload: (s = 16) => ms('cloud_download', s),
  cloudOff: (s = 16) => ms('cloud_off', s),
  syncProblem: (s = 16) => ms('sync_problem', s),
  offlinePin: (s = 16) => ms('offline_pin', s),
  libraryMusic: (s = 16) => ms('library_music', s),
  checkCircle: (s = 16) => ms('check_circle', s),
  update: (s = 16) => ms('system_update', s),
  downloadDone: (s = 16) => ms('download_done', s),
  stars: (s = 16) => ms('stars', s),
  lyricsOff: (s = 16) => ms('lyrics', s),
  speed: (s = 16) => ms('speed', s),
  explore: (s = 16) => ms('explore', s),
  star: (s = 16) => ms('star', s),
  person: (s = 16) => ms('person', s),
  queuePlayNext: (s = 16) => ms('queue_play_next', s),
  /** Helper mentah: Icons.ms('nama_material_symbols', ukuran, { filled, weight, opsz, grade }) */
  ms,
  glyph: (name) => GLYPH[name] || ''
};

if (typeof window !== 'undefined') { window.RT_ms = ms; window.RT_glyph = GLYPH; }
