import React, { lazy, Suspense, useState, useEffect, useCallback, useRef } from 'react';
import {
  CHAPTERS,
  PROJECTS,
  WORKSHOP_ARTIFACTS,
  CONSTELLATION_NODES,
  JOURNEY_MILESTONES,
  OWNER_PROFILE,
  type ProjectItem,
} from './data/portfolio';
import {
  clamp01,
  getChapterIndexFromProgress,
  getProgressFromChapterIndex,
  parseInitialUrlState,
  getGuidedShortcut,
  startGuidedTouch,
  moveGuidedTouch,
  guidedWheelPixels,
  pressDronePad,
  releaseDronePad,
  type DronePadHold,
} from './utils/worldLogic';
import { soundEngine } from './utils/soundEngine';
import type { Interactive3DSelection } from './components/DeveloperUniverseCanvas';
import { TopBar } from './components/TopBar';
import { BottomControlDock } from './components/BottomControlDock';
import { ChapterNarrativeOverlay } from './components/ChapterNarrativeOverlay';
import { ProjectDetailModal } from './components/ProjectDetailModal';
import { RecruiterQuickViewModal } from './components/RecruiterQuickViewModal';
import { AccessibleProjectGridDrawer } from './components/AccessibleProjectGridDrawer';
import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Compass } from 'lucide-react';

const AiArchitectureLabModal = lazy(() =>
  import('./components/AiArchitectureLabModal').then((module) => ({ default: module.AiArchitectureLabModal })),
);

const DeveloperUniverseCanvas = lazy(() =>
  import('./components/DeveloperUniverseCanvas').then((module) => ({ default: module.DeveloperUniverseCanvas })),
);

class UniverseLoadBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <p role="alert" className="pointer-events-none fixed bottom-28 left-4 z-10 max-w-sm rounded bg-slate-950 p-3 text-sm">
        The 3D scene could not load. You can still browse the portfolio, or refresh to try the scene again.
      </p>
    );
  }
}

class AiLabLoadBoundary extends React.Component<
  { isOpen: boolean; onClose: () => void; children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (!this.props.isOpen) return null;
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75">
        <div className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100">
          <p role="alert">The AI Architecture Lab could not load. Refresh the page to try again.</p>
          <button type="button" className="mt-3 underline" onClick={this.props.onClose}>Close</button>
        </div>
      </div>
    );
  }
}

export default function App() {
  const initialRoute = parseInitialUrlState(
    typeof window !== 'undefined' ? window.location.search : '',
    typeof window !== 'undefined' ? window.location.hash : '',
  );

  const [introDismissed, setIntroDismissed] = useState<boolean>(initialRoute.skipIntro);
  const [scrollProgress, setScrollProgress] = useState<number>(
    getProgressFromChapterIndex(initialRoute.initialChapterIndex, CHAPTERS.length),
  );
  const [exploreMode, setExploreMode] = useState<boolean>(initialRoute.exploreMode);
  const [quickViewOpen, setQuickViewOpen] = useState<boolean>(initialRoute.quickView);
  const showUniverse = introDismissed && !quickViewOpen;
  const [universeRequested, setUniverseRequested] = useState(false);
  useEffect(() => {
    if (showUniverse) setUniverseRequested(true);
  }, [showUniverse]);

  const [projectGridOpen, setProjectGridOpen] = useState<boolean>(false);
  const [aiLabOpen, setAiLabOpen] = useState<boolean>(false);
  const [aiLabRequested, setAiLabRequested] = useState(false);
  const [aiLabInitialPrompt, setAiLabInitialPrompt] = useState<string | undefined>(undefined);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [qualityMode, setQualityMode] = useState<'auto' | 'high' | 'eco'>('auto');
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);

  // Selected items inside chapters & modals
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(() =>
    initialRoute.selectedProjectId
      ? PROJECTS.find((p) => p.id === initialRoute.selectedProjectId) || null
      : null,
  );
  const [selectedMilestoneId, setSelectedMilestoneId] = useState<string>(
    JOURNEY_MILESTONES[0].id,
  );
  const [selectedArtifactId, setSelectedArtifactId] = useState<string>(
    WORKSHOP_ARTIFACTS[0].id,
  );
  const [selectedConstellationId, setSelectedConstellationId] = useState<string>(
    CONSTELLATION_NODES[0].id,
  );
  const [hovered3DObject, setHovered3DObject] = useState<Interactive3DSelection | null>(null);
  const [dronePadHold, setDronePadHold] = useState<DronePadHold | null>(null);

  const startDronePad = (event: React.PointerEvent<HTMLButtonElement>, direction: DronePadHold['direction']) => {
    if (!event.isPrimary || event.button !== 0) return;
    const pointerId = event.pointerId;
    event.currentTarget.setPointerCapture(pointerId);
    setDronePadHold((previous) => pressDronePad(previous, pointerId, direction));
  };

  const stopDronePad = (event: React.PointerEvent<HTMLButtonElement>) => {
    const pointerId = event.pointerId;
    setDronePadHold((previous) => releaseDronePad(previous, pointerId));
  };

  useEffect(() => {
    const resetDronePad = () => setDronePadHold(null);
    if (!exploreMode) {
      resetDronePad();
      return;
    }
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') resetDronePad();
    };
    window.addEventListener('blur', resetDronePad);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', resetDronePad);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [exploreMode]);

  const activeChapterIndex = getChapterIndexFromProgress(scrollProgress, CHAPTERS.length);
  const prevChapterRef = useRef<number>(activeChapterIndex);
  const guidedTouchRef = useRef<ReturnType<typeof startGuidedTouch>>(null);

  // Detect prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Sync URL hash and audio chime when active chapter changes
  useEffect(() => {
    const chapter = CHAPTERS[activeChapterIndex];
    if (chapter && prevChapterRef.current !== activeChapterIndex) {
      prevChapterRef.current = activeChapterIndex;
      soundEngine.playChapterTransition(activeChapterIndex);
      if (window.history.replaceState) {
        window.history.replaceState(null, '', `#${chapter.id}`);
      }
    }
  }, [activeChapterIndex]);

  const handleSelectChapter = useCallback((index: number) => {
    const safeIdx = Math.max(0, Math.min(CHAPTERS.length - 1, index));
    const targetProgress = getProgressFromChapterIndex(safeIdx, CHAPTERS.length);
    setScrollProgress(targetProgress);
    setExploreMode(false);
    setQuickViewOpen(false);
    setIntroDismissed(true);
    soundEngine.playClick();
  }, []);

  const handleSelectChapterById = useCallback(
    (chapterId: string) => {
      const idx = CHAPTERS.findIndex((c) => c.id === chapterId);
      if (idx >= 0) {
        handleSelectChapter(idx);
      }
    },
    [handleSelectChapter],
  );

  // Wheel, Touch-Swipe & Keyboard scroll navigation for Guided Mode
  useEffect(() => {
    const isModalActive =
      quickViewOpen || projectGridOpen || aiLabOpen || Boolean(selectedProject);

    const handleWheel = (e: WheelEvent) => {
      if (isModalActive || exploreMode) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.overflow-y-auto')) {
        return;
      }
      const pixels = guidedWheelPixels(e, window.innerHeight);
      if (!pixels) return;
      if (!introDismissed && Math.abs(pixels) > 10) {
        setIntroDismissed(true);
      }
      const delta = pixels * 0.00032;
      setScrollProgress((prev) => clamp01(prev + delta));
    };

    const resetGuidedTouch = () => { guidedTouchRef.current = null; };

    const handleTouchStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (isModalActive || exploreMode ||
          target?.closest?.('.overflow-y-auto, button, a, input, textarea, select, [contenteditable="true"]')) {
        resetGuidedTouch();
        return;
      }
      guidedTouchRef.current = startGuidedTouch(e.touches);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (isModalActive || exploreMode) {
        resetGuidedTouch();
        return;
      }
      const { next, deltaY } = moveGuidedTouch(guidedTouchRef.current, e.touches);
      guidedTouchRef.current = next;
      if (Math.abs(deltaY) > 2) {
        if (!introDismissed && Math.abs(deltaY) > 12) {
          setIntroDismissed(true);
        }
        setScrollProgress((prev) => clamp01(prev + deltaY * 0.0009));
      }
    };

    if (isModalActive || exploreMode) resetGuidedTouch();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isModalActive) return;
      const shortcut = getGuidedShortcut(e, exploreMode);
      if (shortcut === 'toggle-dock') {
        setDockCollapsed((p) => !p);
      } else if (shortcut) {
        e.preventDefault();
        handleSelectChapter(activeChapterIndex + (shortcut === 'next' ? 1 : -1));
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: true });
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', resetGuidedTouch, { passive: true });
    window.addEventListener('touchcancel', resetGuidedTouch, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', resetGuidedTouch);
      window.removeEventListener('touchcancel', resetGuidedTouch);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    quickViewOpen,
    projectGridOpen,
    aiLabOpen,
    selectedProject,
    exploreMode,
    introDismissed,
    activeChapterIndex,
    handleSelectChapter,
  ]);

  // Handle clicking/tapping a 3D landmark in the canvas
  const handleSelect3DObject = useCallback(
    (selection: Interactive3DSelection) => {
      soundEngine.playClick();
      setIntroDismissed(true);
      if (selection.type === 'project') {
        const proj = PROJECTS.find((p) => p.id === selection.id);
        if (proj) setSelectedProject(proj);
      } else if (selection.type === 'persona') {
        handleSelectChapter(1);
      } else if (selection.type === 'education') {
        handleSelectChapter(2);
      } else if (selection.type === 'milestone') {
        setSelectedMilestoneId(selection.id);
        handleSelectChapter(3);
      } else if (selection.type === 'artifact') {
        setSelectedArtifactId(selection.id);
        handleSelectChapter(4);
      } else if (selection.type === 'pipeline') {
        handleSelectChapter(5);
      } else if (selection.type === 'casestudy') {
        handleSelectChapter(7);
      } else if (selection.type === 'repo') {
        handleSelectChapter(8);
      } else if (selection.type === 'hackathon') {
        handleSelectChapter(9);
      } else if (selection.type === 'constellation') {
        setSelectedConstellationId(selection.id);
        handleSelectChapter(11);
      }
    },
    [handleSelectChapter],
  );

  const handleOpenAiLab = useCallback((initialPrompt?: string) => {
    soundEngine.playClick();
    setAiLabInitialPrompt(initialPrompt);
    setAiLabRequested(true);
    setAiLabOpen(true);
  }, []);

  const handleCycleQuality = useCallback(() => {
    setQualityMode((prev) =>
      prev === 'auto' ? 'high' : prev === 'high' ? 'eco' : 'auto',
    );
  }, []);

  const handleToggleSound = useCallback(() => {
    const next = soundEngine.toggleSound();
    setSoundEnabled(next);
  }, []);

  return (
    <div
      data-chapter={CHAPTERS[activeChapterIndex]?.id || 'arrival'}
      data-mode={exploreMode ? 'explore' : 'guided'}
      className="relative w-screen h-screen overflow-hidden bg-[#070B14] text-slate-100 select-none"
    >
      {/* Full-Viewport 3D Developer Universe Canvas */}
      {(showUniverse || universeRequested) && (
        <UniverseLoadBoundary>
          <Suspense fallback={showUniverse ? (
            <p role="status" className="pointer-events-none fixed bottom-28 left-4 z-10 rounded bg-slate-950 p-3 text-sm">
              Loading 3D scene…
            </p>
          ) : null}>
            <DeveloperUniverseCanvas
              scrollProgress={scrollProgress}
              exploreMode={exploreMode}
              qualityMode={qualityMode}
              reducedMotion={reducedMotion}
              selectedArtifactId={selectedArtifactId}
              selectedConstellationId={selectedConstellationId}
              onSelectObject={handleSelect3DObject}
              onHoverObject={setHovered3DObject}
              mobileJoystickVector={dronePadHold?.direction}
            />
          </Suspense>
        </UniverseLoadBoundary>
      )}

      {/* Top Navigation Bar (Strict 3-Zone Contract) */}
      <TopBar
        activeChapterIndex={activeChapterIndex}
        isQuickViewOpen={quickViewOpen}
        onSelectChapter={handleSelectChapter}
        onToggleQuickView={() => {
          setIntroDismissed(true);
          setQuickViewOpen((prev) => !prev);
        }}
      />

      {/* Introductory Awakening Gate (Dismissible immediately or via ?autostart=1) */}
      {!introDismissed && !quickViewOpen && (
        <div
          role="region"
          aria-label="Welcome to Sathya — Beyond the Screen"
          className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#070B14]/75"
        >
          <div className="max-w-xl w-full bg-[#0B1221] border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl text-center space-y-5">
            <div className="text-xs font-mono text-amber-400">
              My Interactive 3D Engineering World · 14 Chapters · Hyderabad, India
            </div>
            <h1 className="text-3xl sm:text-5xl font-bold text-white tracking-tight font-display">
              {OWNER_PROFILE.fullName.toUpperCase()}
            </h1>
            <p className="text-sm sm:text-base text-sky-300 font-medium">
              AI/ML Engineer · Full-Stack Builder · Creative Technologist
            </p>
            <p className="text-sm text-slate-300 leading-relaxed max-w-md mx-auto">
              &ldquo;{OWNER_PROFILE.introLine}&rdquo;
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIntroDismissed(true);
                  soundEngine.playClick();
                }}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Explore My World
              </button>
              <button
                type="button"
                onClick={() => handleSelectChapter(6)}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-medium text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Discover My Projects
              </button>
              <button
                type="button"
                onClick={() => {
                  setIntroDismissed(true);
                  setQuickViewOpen(true);
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white font-medium text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Skip to Quick Dossier
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Chapter Narrative & Interactive Overlay */}
      {introDismissed && !quickViewOpen && (
        <main>
          <ChapterNarrativeOverlay
            activeChapterIndex={activeChapterIndex}
            exploreMode={exploreMode}
            hovered3DObject={hovered3DObject}
            selectedMilestoneId={selectedMilestoneId}
            selectedArtifactId={selectedArtifactId}
            selectedConstellationId={selectedConstellationId}
            onSelectMilestone={setSelectedMilestoneId}
            onSelectArtifact={setSelectedArtifactId}
            onSelectConstellation={setSelectedConstellationId}
            onSelectProject={(proj) => setSelectedProject(proj)}
            onSelectChapter={handleSelectChapter}
            onToggleExploreMode={() => setExploreMode((p) => !p)}
            onOpenProjectGrid={() => setProjectGridOpen(true)}
            onOpenAiLab={handleOpenAiLab}
            onOpenQuickView={() => setQuickViewOpen(true)}
          />

          {/* Free Exploration Mode Helper & Touch D-Pad */}
          {exploreMode && (
            <div className="fixed top-16 right-3 sm:top-auto sm:bottom-24 sm:right-6 z-20 flex flex-col items-end gap-2 sm:gap-3 pointer-events-none">
              <div className="pointer-events-auto bg-[#0B1221]/95 border border-sky-500/40 rounded-xl px-3.5 py-2 text-xs text-slate-200 shadow-xl max-w-xs">
                <div className="font-mono text-sky-400 flex items-center gap-1.5 mb-0.5">
                  <Compass className="w-3.5 h-3.5" />
                  <span>Scout Drone Flight Active</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed hidden sm:block">
                  Use <span className="text-white font-mono">WASD / Arrow Keys</span> or the touch pad to fly my Scout Drone, drag to orbit, and tap any 3D monument.
                </p>
              </div>

              {/* Touch-Friendly Drone Pad for Mobile & Tablet */}
              <div className="pointer-events-auto touch-none grid grid-cols-3 gap-1.5 bg-[#0B1221]/95 border border-slate-800 p-2 rounded-xl">
                <div />
                <button
                  type="button"
                  aria-label="Fly Drone Forward"
                  onPointerDown={(event) => startDronePad(event, { x: 0, y: 1 })}
                  onPointerUp={stopDronePad}
                  onPointerCancel={stopDronePad}
                  onLostPointerCapture={stopDronePad}
                  className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 active:bg-amber-500 active:text-slate-950 text-slate-200 border border-slate-800 cursor-pointer"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
                <div />
                <button
                  type="button"
                  aria-label="Fly Drone Left"
                  onPointerDown={(event) => startDronePad(event, { x: -1, y: 0 })}
                  onPointerUp={stopDronePad}
                  onPointerCancel={stopDronePad}
                  onLostPointerCapture={stopDronePad}
                  className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 active:bg-amber-500 active:text-slate-950 text-slate-200 border border-slate-800 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Fly Drone Backward"
                  onPointerDown={(event) => startDronePad(event, { x: 0, y: -1 })}
                  onPointerUp={stopDronePad}
                  onPointerCancel={stopDronePad}
                  onLostPointerCapture={stopDronePad}
                  className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 active:bg-amber-500 active:text-slate-950 text-slate-200 border border-slate-800 cursor-pointer"
                >
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Fly Drone Right"
                  onPointerDown={(event) => startDronePad(event, { x: 1, y: 0 })}
                  onPointerUp={stopDronePad}
                  onPointerCancel={stopDronePad}
                  onLostPointerCapture={stopDronePad}
                  className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 active:bg-amber-500 active:text-slate-950 text-slate-200 border border-slate-800 cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </main>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <BottomControlDock
        activeChapterIndex={activeChapterIndex}
        scrollProgress={scrollProgress}
        exploreMode={exploreMode}
        soundEnabled={soundEnabled}
        qualityMode={qualityMode}
        dockCollapsed={dockCollapsed}
        onSelectChapter={handleSelectChapter}
        onToggleExploreMode={() => {
          setIntroDismissed(true);
          setExploreMode((prev) => !prev);
        }}
        onToggleSound={handleToggleSound}
        onCycleQuality={handleCycleQuality}
        onOpenAiLab={() => handleOpenAiLab()}
        onOpenProjectGrid={() => setProjectGridOpen(true)}
        onToggleDockCollapse={() => setDockCollapsed((prev) => !prev)}
      />

      {/* Project Detail Overlay Modal */}
      <ProjectDetailModal
        project={selectedProject}
        onClose={() => setSelectedProject(null)}
        onAnalyzeWithAi={(title) => {
          setSelectedProject(null);
          handleOpenAiLab(
            `Perform a deep architectural analysis of ${title}, covering the problem statement, technical stack, and my engineering trade-offs.`,
          );
        }}
      />

      {/* Accessible Secondary Project Grid Drawer */}
      <AccessibleProjectGridDrawer
        isOpen={projectGridOpen}
        onClose={() => setProjectGridOpen(false)}
        onSelectProject={(proj) => {
          setProjectGridOpen(false);
          setSelectedProject(proj);
        }}
        onAnalyzeWithAi={(title) => {
          setProjectGridOpen(false);
          handleOpenAiLab(`Explain the architecture and key engineering innovations of ${title}.`);
        }}
      />

      {/* Recruiter Quick View Full Dossier Modal */}
      <RecruiterQuickViewModal
        isOpen={quickViewOpen}
        onClose={() => setQuickViewOpen(false)}
        onSelectProject={(proj) => setSelectedProject(proj)}
        onOpenAiLab={(promptText) => handleOpenAiLab(promptText)}
        onJumpToContact={() => handleSelectChapter(13)}
      />

      {/* Gemini High-Thinking Architecture Lab & Workshop CLI Modal */}
      {aiLabRequested && (
        <AiLabLoadBoundary isOpen={aiLabOpen} onClose={() => setAiLabOpen(false)}>
          <Suspense fallback={aiLabOpen ? (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75">
              <div className="rounded-xl border border-slate-700 bg-slate-900 p-4 text-slate-100">
                <p role="status">Loading AI Architecture Lab…</p>
                <button type="button" className="mt-3 underline" onClick={() => setAiLabOpen(false)}>
                  Close
                </button>
              </div>
            </div>
          ) : null}>
            <AiArchitectureLabModal
              isOpen={aiLabOpen}
              initialPrompt={aiLabInitialPrompt}
              onClose={() => setAiLabOpen(false)}
              onSelectChapterById={handleSelectChapterById}
              onOpenProjectById={(id) => {
                const found = PROJECTS.find((p) => p.id === id);
                if (found) {
                  setAiLabOpen(false);
                  setSelectedProject(found);
                }
              }}
            />
          </Suspense>
        </AiLabLoadBoundary>
      )}
    </div>
  );
}
