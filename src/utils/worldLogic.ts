import {
  CHAPTERS,
  PROJECTS,
  TERMINAL_EASTER_EGGS,
  type ProjectItem,
} from '../data/portfolio.ts';

export function clamp01(val: number): number {
  if (Number.isNaN(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1));
  return t * t * (3 - 2 * t);
}

export function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [
    lerpNumber(a[0], b[0], t),
    lerpNumber(a[1], b[1], t),
    lerpNumber(a[2], b[2], t),
  ];
}

export function getChapterIndexFromProgress(
  progress: number,
  totalChapters = CHAPTERS.length,
): number {
  if (totalChapters <= 1) return 0;
  const clamped = clamp01(progress);
  const rawIdx = Math.round(clamped * (totalChapters - 1));
  return Math.max(0, Math.min(totalChapters - 1, rawIdx));
}

export function getProgressFromChapterIndex(
  index: number,
  totalChapters = CHAPTERS.length,
): number {
  if (totalChapters <= 1) return 0;
  const safeIndex = Math.max(0, Math.min(totalChapters - 1, Math.floor(index)));
  return safeIndex / (totalChapters - 1);
}

export interface InterpolatedWorldState {
  progress: number;
  activeChapterIndex: number;
  segmentIndex: number;
  segmentT: number;
  cameraPosition: [number, number, number];
  cameraTarget: [number, number, number];
  accentHex: string;
}

export function interpolateCameraState(
  progress: number,
  isMobilePortrait = false,
  reducedMotion = false,
): InterpolatedWorldState {
  const p = clamp01(progress);
  const count = CHAPTERS.length;
  const scaled = p * (count - 1);
  const segmentIndex = Math.min(count - 2, Math.max(0, Math.floor(scaled)));
  const rawLocalT = scaled - segmentIndex;
  const segmentT = smoothstep(0, 1, rawLocalT);

  const chA = CHAPTERS[segmentIndex];
  const chB = CHAPTERS[segmentIndex + 1] || chA;

  const posA = isMobilePortrait ? chA.mobileCameraPosition : chA.cameraPosition;
  const posB = isMobilePortrait ? chB.mobileCameraPosition : chB.cameraPosition;
  const targetA = isMobilePortrait ? chA.mobileCameraTarget : chA.cameraTarget;
  const targetB = isMobilePortrait ? chB.mobileCameraTarget : chB.cameraTarget;

  // Add a subtle arc on Y during transitions between islands for cinematic sweep
  const basePos = lerpVec3(posA, posB, segmentT);
  const arcBoost = reducedMotion ? 0 : Math.sin(segmentT * Math.PI) * (isMobilePortrait ? 1.0 : 1.4);
  const cameraPosition: [number, number, number] = [
    basePos[0],
    basePos[1] + arcBoost,
    basePos[2],
  ];

  const cameraTarget = lerpVec3(targetA, targetB, segmentT);
  const activeChapterIndex = getChapterIndexFromProgress(p, count);

  return {
    progress: p,
    activeChapterIndex,
    segmentIndex,
    segmentT,
    cameraPosition,
    cameraTarget,
    accentHex: CHAPTERS[activeChapterIndex].accentHex,
  };
}

function normalizeProjectSearch(value: string): string {
  return value.normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu, '$1').toLowerCase();
}

export function filterProjects(
  projects: ProjectItem[],
  category: 'all' | 'ai-ml' | 'fullstack' | 'web3' | 'systems',
  searchQuery = '',
): ProjectItem[] {
  const terms = normalizeProjectSearch(searchQuery).split(/\s+/u).filter(Boolean);
  return projects.filter((proj) => {
    const matchesCategory = category === 'all' || proj.category === category;
    if (!matchesCategory) return false;
    if (!terms.length) return true;
    const haystack = normalizeProjectSearch([
      proj.title,
      proj.subtitle,
      proj.summary,
      proj.badgeText,
      ...proj.techStack,
    ].join(' '));
    return terms.every((term) => haystack.includes(term));
  });
}

export interface ContactValidationResult {
  valid: boolean;
  errors: {
    name?: string;
    email?: string;
    message?: string;
  };
}

export function validateContactInput(input: {
  name: string;
  email: string;
  message: string;
}): ContactValidationResult {
  const errors: ContactValidationResult['errors'] = {};
  const cleanName = (input.name || '').trim();
  const cleanEmail = (input.email || '').trim();
  const cleanMsg = (input.message || '').trim();

  if (cleanName.length < 2) {
    errors.name = 'Please enter your name (at least 2 characters).';
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail)) {
    errors.email = 'Please enter a valid email address.';
  }
  if (cleanMsg.length < 10) {
    errors.message = 'Please write a message of at least 10 characters.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export interface TerminalCommandOutput {
  command: string;
  response: string;
  action?: 'clear' | 'jump-chapter' | 'open-project';
  targetId?: string;
}

export function executeTerminalCommand(rawInput: string): TerminalCommandOutput {
  const trimmed = rawInput.trim();
  const lower = trimmed.toLowerCase();

  if (!lower) {
    return { command: '', response: 'Type "help" to list available workshop commands.' };
  }

  if (lower === 'clear' || lower === 'cls') {
    return { command: trimmed, response: '', action: 'clear' };
  }

  if (TERMINAL_EASTER_EGGS[lower]) {
    return {
      command: trimmed,
      response: TERMINAL_EASTER_EGGS[lower],
    };
  }

  if (lower.startsWith('goto ') || lower.startsWith('chapter ')) {
    const query = lower.replace(/^(goto|chapter)\s+/, '').trim();
    const matchedCh = CHAPTERS.find(
      (c) =>
        c.id.toLowerCase() === query ||
        c.numberLabel === query.padStart(2, '0') ||
        String(c.index + 1) === query ||
        c.shortLabel.toLowerCase() === query,
    );
    if (matchedCh) {
      return {
        command: trimmed,
        response: `Warping camera to Chapter ${matchedCh.numberLabel}: ${matchedCh.title}...`,
        action: 'jump-chapter',
        targetId: matchedCh.id,
      };
    }
  }

  const openMatch = /^open\s+(.+)$/.exec(lower);
  if (openMatch) {
    const query = openMatch[1].trim();
    const fields = (project: ProjectItem) => [project.id, project.slug, project.title].map((value) => value.toLowerCase());
    const exact = PROJECTS.find((project) => fields(project).includes(query));
    const matches = exact ? [exact] : PROJECTS.filter((project) => fields(project).some((value) => value.includes(query)));
    if (matches.length > 1) {
      return {
        command: trimmed,
        response: `More than one project matches "${query}": ${matches.map((project) => project.id).join(', ')}. Use open <project-id> to choose.`,
      };
    }
    if (matches.length === 1) {
      const [matched] = matches;
      return {
        command: trimmed,
        response: `Opening my architectural dossier for ${matched.title}...`,
        action: 'open-project',
        targetId: matched.id,
      };
    }
  }

  return {
    command: trimmed,
    response: `Unknown command "${trimmed}". Type "help" for available commands (whoami, education, projects, sih, kodex, yieldgrid, kernel, stack, brainteaser, contact, open <project>, goto <chapter>).`,
  };
}

export interface InitialRouteState {
  skipIntro: boolean;
  quickView: boolean;
  exploreMode: boolean;
  initialChapterIndex: number;
  selectedProjectId: string | null;
}

export function parseInitialUrlState(
  search: string,
  hash: string,
): InitialRouteState {
  const params = new URLSearchParams(search || '');
  const cleanHash = (hash || '').replace(/^#/, '').toLowerCase();

  const autostart =
    params.get('autostart') === '1' ||
    params.get('skipIntro') === '1';
  const quickView =
    params.get('view') === 'quick' ||
    params.get('mode') === 'recruiter' ||
    cleanHash === 'quick-view';
  const exploreMode = params.get('mode') === 'explore';

  const findChapter = (value: string) =>
    CHAPTERS.findIndex(
      (chapter) =>
        chapter.id === value ||
        `chapter-${chapter.numberLabel}` === value ||
        chapter.numberLabel === value.padStart(2, '0') ||
        String(chapter.index + 1) === value,
    );
  const queryChapterIndex = findChapter(params.get('chapter')?.toLowerCase() || '');
  const hashChapterIndex = findChapter(cleanHash);
  const linkedChapterIndex = queryChapterIndex >= 0 ? queryChapterIndex : hashChapterIndex;
  const initialChapterIndex = Math.max(0, linkedChapterIndex);

  const projectParam = params.get('project');
  const matchedProj = projectParam
    ? PROJECTS.find((p) => p.id === projectParam || p.slug === projectParam)
    : undefined;

  return {
    skipIntro: autostart || quickView || exploreMode || linkedChapterIndex >= 0 || Boolean(matchedProj),
    quickView,
    exploreMode,
    initialChapterIndex,
    selectedProjectId: matchedProj ? matchedProj.id : null,
  };
}
type GuidedShortcut = 'toggle-dock' | 'next' | 'previous';

export function getGuidedShortcut(event: Pick<KeyboardEvent,
  'key' | 'target' | 'repeat' | 'defaultPrevented' | 'isComposing' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'
>, exploreMode: boolean): GuidedShortcut | null {
  if (event.defaultPrevented || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey) return null;
  const target = event.target as HTMLElement | null;
  if (target?.isContentEditable || target?.closest?.('input, textarea, select, [role="textbox"]')) return null;

  if (event.key.toLowerCase() === 'h') return event.repeat ? null : 'toggle-dock';
  if (exploreMode || event.shiftKey) return null;
  if (event.key === 'ArrowDown' || event.key === 'PageDown') return 'next';
  if (event.key === 'ArrowUp' || event.key === 'PageUp') return 'previous';
  return null;
}

const EXPLORE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight',
]);

export function bindExploreKeys(
  windowEvents: EventTarget,
  visibilityEvents: EventTarget & { readonly visibilityState: DocumentVisibilityState },
  isExploring: () => boolean,
) {
  const keys = new Set<string>();
  const onKeyDown = (event: Event) => {
    const code = (event as KeyboardEvent).code;
    if (isExploring() && EXPLORE_KEYS.has(code)) keys.add(code);
  };
  const onKeyUp = (event: Event) => { keys.delete((event as KeyboardEvent).code); };
  const clear = () => keys.clear();
  const onVisibilityChange = () => {
    if (visibilityEvents.visibilityState !== 'visible') clear();
  };

  windowEvents.addEventListener('keydown', onKeyDown);
  windowEvents.addEventListener('keyup', onKeyUp);
  windowEvents.addEventListener('blur', clear);
  visibilityEvents.addEventListener('visibilitychange', onVisibilityChange);

  return {
    keys,
    dispose() {
      clear();
      windowEvents.removeEventListener('keydown', onKeyDown);
      windowEvents.removeEventListener('keyup', onKeyUp);
      windowEvents.removeEventListener('blur', clear);
      visibilityEvents.removeEventListener('visibilitychange', onVisibilityChange);
    },
  };
}
type GuidedTouchPoint = Pick<Touch, 'identifier' | 'clientY'>;

export function startGuidedTouch(touches: ArrayLike<GuidedTouchPoint>): GuidedTouchPoint | null {
  if (touches.length !== 1) return null;
  const { identifier, clientY } = touches[0];
  return { identifier, clientY };
}

export function moveGuidedTouch(previous: GuidedTouchPoint | null, touches: ArrayLike<GuidedTouchPoint>) {
  const next = startGuidedTouch(touches);
  if (!previous || !next || previous.identifier !== next.identifier) {
    return { next: null, deltaY: 0 };
  }
  return { next, deltaY: previous.clientY - next.clientY };
}

export function guidedWheelPixels(
  event: Pick<WheelEvent, 'deltaMode' | 'deltaY' | 'ctrlKey' | 'metaKey'>,
  viewportHeight: number,
): number {
  if (event.ctrlKey || event.metaKey) return 0;
  const mode = event.deltaMode;
  const delta = event.deltaY;
  if (!Number.isFinite(delta)) return 0;

  if (mode === 0) return delta; // pixels
  if (mode === 1) return delta * 16; // approximate pixels per line
  if (mode === 2 && Number.isFinite(viewportHeight) && viewportHeight > 0) {
    return delta * viewportHeight;
  }
  return 0;
}
export function capExploreMovement(forward: number, right: number) {
  const safeForward = Number.isFinite(forward) ? forward : 0;
  const safeRight = Number.isFinite(right) ? right : 0;
  const limit = Math.max(1, Math.hypot(safeForward, safeRight));
  return { forward: safeForward / limit, right: safeRight / limit };
}
export type DronePadHold = { pointerId: number; direction: { x: number; y: number } };

export function pressDronePad(
  held: DronePadHold | null,
  pointerId: number,
  direction: DronePadHold['direction'],
): DronePadHold {
  return held ?? { pointerId, direction };
}

export function releaseDronePad(held: DronePadHold | null, pointerId: number): DronePadHold | null {
  return held?.pointerId === pointerId ? null : held;
}
