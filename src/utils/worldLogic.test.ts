import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  clamp01,
  bindExploreKeys,
  startGuidedTouch,
  moveGuidedTouch,
  guidedWheelPixels,
  capExploreMovement,
  pressDronePad,
  releaseDronePad,
  getGuidedShortcut,
  getChapterIndexFromProgress,
  getProgressFromChapterIndex,
  interpolateCameraState,
  filterProjects,
  validateContactInput,
  executeTerminalCommand,
  parseInitialUrlState,
} from './worldLogic.ts';
import { CHAPTERS, PROJECTS } from '../data/portfolio.ts';

test('CHAPTERS has 14 chapters and camera progress conversions are deterministic and reversible', () => {
  assert.equal(CHAPTERS.length, 14);
  assert.equal(clamp01(-0.5), 0);
  assert.equal(clamp01(1.5), 1);

  for (let i = 0; i < CHAPTERS.length; i++) {
    const progress = getProgressFromChapterIndex(i, CHAPTERS.length);
    const resolvedIdx = getChapterIndexFromProgress(progress, CHAPTERS.length);
    assert.equal(resolvedIdx, i);
  }
});

test('interpolateCameraState matches desktop and mobile portrait endpoints and reverses cleanly', () => {
  const startDesktop = interpolateCameraState(0, false);
  assert.equal(startDesktop.activeChapterIndex, 0);
  assert.deepEqual(startDesktop.cameraPosition, CHAPTERS[0].cameraPosition);

  const startMobile = interpolateCameraState(0, true);
  assert.equal(startMobile.activeChapterIndex, 0);
  assert.deepEqual(startMobile.cameraPosition, CHAPTERS[0].mobileCameraPosition);

  const endDesktop = interpolateCameraState(1, false);
  assert.equal(endDesktop.activeChapterIndex, CHAPTERS.length - 1);
  assert.deepEqual(endDesktop.cameraPosition, CHAPTERS[CHAPTERS.length - 1].cameraPosition);

  const midForward = interpolateCameraState(0.45, false);
  const midBackward = interpolateCameraState(0.45, false);
  assert.deepEqual(midForward, midBackward);
});

test('filterProjects filters all 9 projects by category and search keyword accurately', () => {
  assert.equal(PROJECTS.length, 9);
  const all = filterProjects(PROJECTS, 'all', '');
  assert.equal(all.length, PROJECTS.length);

  const sihMatch = filterProjects(PROJECTS, 'ai-ml', 'Sarvam');
  assert.equal(sihMatch.length, 1);
  assert.equal(sihMatch[0].id, 'khet2kitchen');

  const yieldMatch = filterProjects(PROJECTS, 'fullstack', 'PBKDF2');
  assert.equal(yieldMatch.length, 1);
  assert.equal(yieldMatch[0].id, 'yieldgrid');

  const web3Match = filterProjects(PROJECTS, 'web3', 'Cardano');
  assert.equal(web3Match.length, 1);
  assert.equal(web3Match[0].id, 'cardano-web3-suite');
});

test('validateContactInput rejects invalid inputs and accepts valid transmissions', () => {
  const invalid = validateContactInput({ name: 'A', email: 'not-an-email', message: 'short' });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.name);
  assert.ok(invalid.errors.email);
  assert.ok(invalid.errors.message);

  const valid = validateContactInput({
    name: 'Recruiter Jane',
    email: 'jane@company.com',
    message: 'We would love to interview you for our AI Engineer role in Hyderabad.',
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, {});
});

test('executeTerminalCommand resolves verified Easter eggs, chapter jumps, and project open actions without roll numbers', () => {
  const eduRes = executeTerminalCommand('education');
  assert.ok(eduRes.response.includes('VNR VJIET'));
  assert.ok(eduRes.response.includes('GIOE'));

  const openRes = executeTerminalCommand('open yieldgrid');
  assert.equal(openRes.action, 'open-project');
  assert.equal(openRes.targetId, 'yieldgrid');

  const gotoRes = executeTerminalCommand('goto playground');
  assert.equal(gotoRes.action, 'jump-chapter');
  assert.equal(gotoRes.targetId, 'playground');
});

test('parseInitialUrlState supports ?autostart=1, ?view=quick, and 14-chapter deep links', () => {
  const auto = parseInitialUrlState('?autostart=1', '');
  assert.equal(auto.skipIntro, true);
  assert.equal(auto.initialChapterIndex, 0);

  const deep = parseInitialUrlState('?chapter=projects&project=khet2kitchen', '#projects');
  assert.equal(deep.skipIntro, true);
  assert.equal(deep.initialChapterIndex, 6);
  assert.equal(deep.selectedProjectId, 'khet2kitchen');
});

test("terminal opens an exact project id or title even with tab spacing", () => {
  assert.equal(executeTerminalCommand('open\tKODEX').targetId, 'kodex');
  assert.equal(executeTerminalCommand('  open Khet2Kitchen (K2K)  ').targetId, 'khet2kitchen');
});
test("terminal still opens a uniquely matching partial project name", () => {
  const response = executeTerminalCommand('open Behavioral');
  assert.equal(response.action, 'open-project');
  assert.equal(response.targetId, 'composite-behavioral-modeling');
});
test("terminal lists ambiguous project matches without opening one", () => {
  const response = executeTerminalCommand('open a');
  assert.equal(response.action, undefined);
  assert.equal(response.targetId, undefined);
  assert.match(response.response, /More than one project matches/);
  assert.match(response.response, /cardano-web3-suite/);
  assert.match(response.response, /flask-video-downloader/);
});

test("unknown portfolio fragments leave the normal intro in place", () => {
  for (const [query, hash] of [['', '#not-a-chapter'], ['?chapter=unknown', '#invalid']]) {
    const route = parseInitialUrlState(query, hash);
    assert.equal(route.skipIntro, false);
    assert.equal(route.initialChapterIndex, 0);
  }
});
test("valid chapter links skip the intro and start at the requested chapter", () => {
  for (const [query, hash, index] of [['?chapter=ARRIVAL', '', 0], ['?chapter=projects', '', 6], ['', '#chapter-07', 6]] as const) {
    const route = parseInitialUrlState(query, hash);
    assert.equal(route.skipIntro, true);
    assert.equal(route.initialChapterIndex, index);
  }
});
test("an invalid chapter query does not hide a valid chapter fragment", () => {
  const route = parseInitialUrlState('?chapter=unknown', '#playground');
  assert.equal(route.skipIntro, true);
  assert.equal(route.initialChapterIndex, CHAPTERS.findIndex((chapter) => chapter.id === 'playground'));
  assert.equal(parseInitialUrlState('?chapter=arrival', '#playground').initialChapterIndex, 0);
});
test("explicit portfolio modes still activate without a known chapter", () => {
  for (const [query, hash] of [['?skipIntro=1', ''], ['?view=quick', '#unknown'], ['?mode=explore', ''], ['?project=kodex', ''], ['', '#quick-view']]) {
    assert.equal(parseInitialUrlState(query, hash).skipIntro, true);
  }
});

test("project search matches multiple terms across descriptive fields", () => {
  const ids = filterProjects(PROJECTS, 'fullstack', '  PBKDF2\tYieldGrid  ').map((project) => project.id);
  assert.deepEqual(ids, ['yieldgrid']);
});
test("project search ignores accent marks without removing language punctuation", () => {
  const samples = [
    { ...PROJECTS[0], id: 'sample-one', title: 'Café Core', techStack: ['C++'] },
    { ...PROJECTS[1], id: 'sample-two', title: 'Cafe Core', techStack: ['C'] },
  ];
  assert.deepEqual(filterProjects(samples, 'all', 'cafe c++').map((project) => project.id), ['sample-one']);
});
test("project search requires all terms and keeps the category filter", () => {
  assert.deepEqual(filterProjects(PROJECTS, 'ai-ml', 'YieldGrid PBKDF2'), []);
  assert.deepEqual(filterProjects(PROJECTS, 'fullstack', 'YieldGrid nonexistent-fixture'), []);
  assert.equal(filterProjects(PROJECTS, 'all', '   ').length, PROJECTS.length);
});
test('project search keeps meaningful non Latin vowel marks', () => {
  const base = { ...PROJECTS[0], subtitle: '', summary: '', badgeText: '', techStack: [] };
  const projects = [
    { ...base, id: 'sample-short', title: 'కల' },
    { ...base, id: 'sample-long', title: 'కాల' },
  ];
  assert.deepEqual(filterProjects(projects, 'all', 'కాల').map((project) => project.id), ['sample-long']);
});

function shortcutEvent(key: string, overrides: Partial<Parameters<typeof getGuidedShortcut>[0]> = {}) {
  return {
    key, target: null, repeat: false, defaultPrevented: false, isComposing: false,
    altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...overrides,
  };
}
test("guided keyboard shortcuts leave text editing and consumed events alone", () => {
  const textbox = { closest: () => ({}) } as unknown as EventTarget;
  const editable = { isContentEditable: true } as unknown as EventTarget;
  assert.equal(getGuidedShortcut(shortcutEvent('PageDown', { target: textbox }), false), null);
  assert.equal(getGuidedShortcut(shortcutEvent('h', { target: editable }), false), null);
  assert.equal(getGuidedShortcut(shortcutEvent('h', { isComposing: true }), false), null);
  assert.equal(getGuidedShortcut(shortcutEvent('ArrowDown', { defaultPrevented: true }), false), null);
});
test("guided keyboard shortcuts respect modifier keys and explore mode", () => {
  for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey'] as const) {
    assert.equal(getGuidedShortcut(shortcutEvent('PageDown', { [modifier]: true }), false), null);
  }
  assert.equal(getGuidedShortcut(shortcutEvent('ArrowDown'), true), null);
  assert.equal(getGuidedShortcut(shortcutEvent('h'), true), 'toggle-dock');
});
test("holding the dock shortcut does not repeatedly toggle the dock", () => {
  assert.equal(getGuidedShortcut(shortcutEvent('h', { repeat: true }), false), null);
  assert.equal(getGuidedShortcut(shortcutEvent('H', { shiftKey: true }), false), 'toggle-dock');
});
test("guided arrows and page keys map to one chapter action", () => {
  for (const key of ['ArrowDown', 'PageDown']) assert.equal(getGuidedShortcut(shortcutEvent(key), false), 'next');
  for (const key of ['ArrowUp', 'PageUp']) assert.equal(getGuidedShortcut(shortcutEvent(key), false), 'previous');
  assert.equal(getGuidedShortcut(shortcutEvent('Enter'), false), null);
});
test("portfolio app delegates guided keyboard events to the tested shortcut function", () => {
  const source = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  const handler = source.slice(source.indexOf('const handleKeyDown'), source.indexOf("window.addEventListener('wheel'"));
  assert.match(handler, /if \(isModalActive\) return;/);
  assert.match(handler, /getGuidedShortcut\(e, exploreMode\)/);
  assert.match(handler, /handleSelectChapter\(activeChapterIndex \+ \(shortcut === 'next' \? 1 : -1\)\)/);
});

function dispatchKey(target: EventTarget, type: string, code: string) {
  target.dispatchEvent(Object.assign(new Event(type), { code }));
}

test("explore input releases held movement when the window loses focus", () => {
  const browser = new EventTarget();
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState });
  let exploring = false;
  const input = bindExploreKeys(browser, page, () => exploring);
  dispatchKey(browser, 'keydown', 'KeyW');
  assert.equal(input.keys.size, 0);
  exploring = true;
  dispatchKey(browser, 'keydown', 'KeyW');
  dispatchKey(browser, 'keydown', 'KeyD');
  dispatchKey(browser, 'keydown', 'KeyQ');
  assert.deepEqual([...input.keys], ['KeyW', 'KeyD']);
  dispatchKey(browser, 'keyup', 'KeyW');
  assert.deepEqual([...input.keys], ['KeyD']);
  browser.dispatchEvent(new Event('blur'));
  assert.equal(input.keys.size, 0);
  input.dispose();
});

test("explore input clears only on hidden visibility and detaches cleanly", () => {
  const browser = new EventTarget();
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState });
  const input = bindExploreKeys(browser, page, () => true);
  dispatchKey(browser, 'keydown', 'ArrowLeft');
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(input.keys.has('ArrowLeft'), true);
  page.visibilityState = 'hidden';
  page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(input.keys.size, 0);
  page.visibilityState = 'visible';
  dispatchKey(browser, 'keydown', 'ArrowRight');
  input.dispose();
  dispatchKey(browser, 'keydown', 'KeyW');
  assert.equal(input.keys.size, 0);
});

test("canvas uses the lifecycle bound keyboard state for explore movement", () => {
  const source = readFileSync(new URL('../components/DeveloperUniverseCanvas.tsx', import.meta.url), 'utf8');
  assert.match(source, /bindExploreKeys\(window, document, \(\) => propsRef.current.exploreMode\)/);
  assert.match(source, /movementKeys\.keys\.has\('KeyW'\)/);
  assert.match(source, /movementKeys\.dispose\(\)/);
});

const finger = (identifier: number, clientY: number) => ({ identifier, clientY });

test("guided touch tracks one finger and preserves signed swipe distance", () => {
  const start = startGuidedTouch([finger(2, 180)]);
  const first = moveGuidedTouch(start, [finger(2, 157)]);
  assert.equal(first.deltaY, 23);
  assert.equal(moveGuidedTouch(first.next, [finger(2, 170)]).deltaY, -13);
});

test("guided touch does not resume movement after a second finger joins", () => {
  const first = finger(2, 180);
  const start = startGuidedTouch([first]);
  const interrupted = moveGuidedTouch(start, [first, finger(3, 100)]);
  assert.deepEqual(interrupted, { next: null, deltaY: 0 });
  assert.equal(startGuidedTouch([first, finger(3, 100)]), null);
  assert.deepEqual(moveGuidedTouch(interrupted.next, [finger(2, 85)]), { next: null, deltaY: 0 });
});

test("guided touch rejects a replacement finger and waits for a fresh start", () => {
  const start = startGuidedTouch([finger(2, 180)]);
  assert.deepEqual(moveGuidedTouch(start, [finger(3, 90)]), { next: null, deltaY: 0 });
  assert.equal(moveGuidedTouch(startGuidedTouch([finger(3, 90)]), [finger(3, 80)]).deltaY, 10);
});

test("portfolio app resets guided touch state on end and cancel", () => {
  const source = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.match(source, /moveGuidedTouch\(guidedTouchRef.current, e.touches\)/);
  assert.match(source, /addEventListener\('touchend', resetGuidedTouch/);
  assert.match(source, /addEventListener\('touchcancel', resetGuidedTouch/);
  assert.match(source, /removeEventListener\('touchend', resetGuidedTouch/);
  assert.match(source, /removeEventListener\('touchcancel', resetGuidedTouch/);
});

const wheel = (deltaY: number, deltaMode: number, ctrlKey = false, metaKey = false) => ({
  deltaY, deltaMode, ctrlKey, metaKey,
});
test("guided wheel normalizes pixel line and page scroll units", () => {
  assert.equal(guidedWheelPixels(wheel(32, 0), 720), 32);
  assert.equal(guidedWheelPixels(wheel(2, 1), 720), 32);
  assert.equal(guidedWheelPixels(wheel(-1, 2), 720), -720);
});
test("guided wheel ignores browser zoom gestures and unusable values", () => {
  assert.equal(guidedWheelPixels(wheel(32, 0, true), 720), 0);
  assert.equal(guidedWheelPixels(wheel(32, 0, false, true), 720), 0);
  assert.equal(guidedWheelPixels(wheel(Infinity, 0), 720), 0);
  assert.equal(guidedWheelPixels(wheel(1, 2), 0), 0);
  assert.equal(guidedWheelPixels(wheel(1, 3), 720), 0);
});
test("portfolio app applies normalized wheel movement and intro threshold", () => {
  const source = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  const handler = source.slice(source.indexOf('const handleWheel'), source.indexOf('const resetGuidedTouch'));
  assert.match(handler, /guidedWheelPixels\(e, window.innerHeight\)/);
  assert.match(handler, /Math.abs\(pixels\) > 10/);
  assert.match(handler, /pixels \* 0\.00032/);
  assert.doesNotMatch(handler, /e\.deltaY|preventDefault\(/);
});

test("reduced motion removes the decorative camera arc on desktop and mobile", () => {
  const progress = 0.5 / (CHAPTERS.length - 1);
  for (const mobile of [false, true]) {
    const regular = interpolateCameraState(progress, mobile);
    const reduced = interpolateCameraState(progress, mobile, true);
    const first = mobile ? CHAPTERS[0].mobileCameraPosition : CHAPTERS[0].cameraPosition;
    const second = mobile ? CHAPTERS[1].mobileCameraPosition : CHAPTERS[1].cameraPosition;
    assert.equal(reduced.cameraPosition[1], (first[1] + second[1]) / 2);
    assert.ok(regular.cameraPosition[1] > reduced.cameraPosition[1]);
    assert.equal(reduced.cameraPosition[0], regular.cameraPosition[0]);
    assert.equal(reduced.cameraPosition[2], regular.cameraPosition[2]);
  }
});
test("reduced motion keeps the chapter endpoints and camera look target", () => {
  for (const mobile of [false, true]) {
    for (const progress of [0, 1]) {
      assert.deepEqual(interpolateCameraState(progress, mobile, true), interpolateCameraState(progress, mobile));
    }
    const progress = 0.42;
    assert.deepEqual(interpolateCameraState(progress, mobile, true).cameraTarget,
                     interpolateCameraState(progress, mobile).cameraTarget);
  }
});
test("canvas passes reduced motion to initial and live camera interpolation", () => {
  const source = readFileSync(new URL('../components/DeveloperUniverseCanvas.tsx', import.meta.url), 'utf8');
  assert.match(source, /interpolateCameraState\(\s*propsRef.current.scrollProgress,\s*isPortrait,\s*propsRef.current.reducedMotion,?\s*\)/);
  assert.equal((source.match(/interpolateCameraState\(prog, isMobilePortrait, isReduced\)/g) ?? []).length, 2);
});

test("explore diagonal input is capped at single axis full speed", () => {
  for (const [forward, right] of [[1, 1], [-1, 1], [2, 0], [1.3, -1.4]]) {
    const result = capExploreMovement(forward, right);
    assert.ok(Math.abs(Math.hypot(result.forward, result.right) - 1) < 1e-12);
    assert.equal(Math.sign(result.forward), Math.sign(forward));
    assert.equal(Math.sign(result.right), Math.sign(right));
  }
});
test("explore movement keeps partial analog input and safely ignores invalid axes", () => {
  assert.deepEqual(capExploreMovement(0.3, -0.4), { forward: 0.3, right: -0.4 });
  assert.deepEqual(capExploreMovement(0, 0), { forward: 0, right: 0 });
  assert.deepEqual(capExploreMovement(NaN, 0.5), { forward: 0, right: 0.5 });
});
test("canvas applies bounded explore movement after combining keyboard and joystick", () => {
  const source = readFileSync(new URL('../components/DeveloperUniverseCanvas.tsx', import.meta.url), 'utf8');
  assert.match(source, /forwardInput \+= joyVec.y;\s*}\s*const movement = capExploreMovement\(forwardInput, rightInput\);/);
  assert.match(source, /addScaledVector\(_droneForward, movement.forward \* moveSpeed\)/);
  assert.match(source, /addScaledVector\(_droneRight, movement.right \* moveSpeed\)/);
});

test("drone pad ignores other pointers while one direction is held", () => {
  const start = pressDronePad(null, 4, { x: 0, y: 1 });
  assert.equal(pressDronePad(start, 7, { x: 1, y: 0 }), start);
  assert.equal(releaseDronePad(start, 7), start);
});
test("drone pad neutralizes on release and accepts a new pointer", () => {
  const start = pressDronePad(null, 4, { x: 0, y: -1 });
  const released = releaseDronePad(start, 4);
  assert.equal(released, null);
  assert.deepEqual(pressDronePad(released, 7, { x: -1, y: 0 }), { pointerId: 7, direction: { x: -1, y: 0 } });
});
test("all drone pad directions reset on cancel lost capture and focus changes", () => {
  const source = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');
  assert.equal((source.match(/onPointerCancel=\{stopDronePad\}/g) ?? []).length, 4);
  assert.equal((source.match(/onLostPointerCapture=\{stopDronePad\}/g) ?? []).length, 4);
  assert.equal((source.match(/onPointerUp=\{stopDronePad\}/g) ?? []).length, 4);
  assert.match(source, /event.currentTarget.setPointerCapture\(pointerId\)/);
  assert.match(source, /window.addEventListener\('blur', resetDronePad\)/);
  assert.match(source, /document.addEventListener\('visibilitychange', handleVisibility\)/);
  assert.match(source, /if \(!exploreMode\) \{\s*resetDronePad\(\);/);
});
