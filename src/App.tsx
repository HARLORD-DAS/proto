import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  Layers,
  Play,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ComponentId } from './data/components';
import { DigitalTwinScene } from './scene/DigitalTwinScene';
import {
  createIdleSnapshot,
  evaluateSimulationAtTime,
  SIMULATION_DURATION_SEC,
  SimulationPoint,
  SimulationSnapshot,
} from './simulation/thermalModel';
import { ComponentInspector } from './components/ComponentInspector';
import { SimulationPanel } from './components/SimulationPanel';

export const App: React.FC = () => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<DigitalTwinScene | null>(null);

  const [selectedId, setSelectedId] = useState<ComponentId | null>(null);
  const [isolatedId, setIsolatedId] = useState<ComponentId | null>(null);
  const [isExploded, setIsExploded] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [stripInserted, setStripInserted] = useState(true);

  // Simulation state (panel strictly hidden until STIMULATE is clicked)
  const [simWorkspaceOpen, setSimWorkspaceOpen] = useState(false);
  const [simRunning, setSimRunning] = useState(false);
  const [simPaused, setSimPaused] = useState(false);
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(() =>
    createIdleSnapshot()
  );

  const simTimeRef = useRef(0);
  const historyRef = useRef<SimulationPoint[]>(createIdleSnapshot().history);
  const lastSampleTimeRef = useRef(0);

  // Initialize 3D Digital Twin Scene
  useEffect(() => {
    if (!viewportRef.current) return;

    const twin = new DigitalTwinScene(viewportRef.current, {
      onSelectComponent: (id) => {
        setSelectedId(id);
        if (!id) {
          setIsolatedId(null);
        }
      },
    });

    sceneRef.current = twin;

    return () => {
      twin.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Sync selection & isolation to 3D scene
  useEffect(() => {
    sceneRef.current?.setSelectedComponent(selectedId);
  }, [selectedId]);

  useEffect(() => {
    sceneRef.current?.setIsolatedComponent(isolatedId);
  }, [isolatedId]);

  useEffect(() => {
    sceneRef.current?.setExploded(isExploded);
  }, [isExploded]);

  useEffect(() => {
    sceneRef.current?.setAutoRotate(autoRotate);
  }, [autoRotate]);

  useEffect(() => {
    sceneRef.current?.setStripInserted(stripInserted);
  }, [stripInserted]);

  // Sync simulation snapshot to 3D OLED, strip heat map, blood drop, and signal pulses
  useEffect(() => {
    sceneRef.current?.updateSimulation(simWorkspaceOpen, snapshot);
  }, [simWorkspaceOpen, snapshot]);

  // Simulation time step loop
  useEffect(() => {
    if (!simWorkspaceOpen || !simRunning || simPaused) return;

    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const nextTime = Math.min(SIMULATION_DURATION_SEC, simTimeRef.current + dt);
      simTimeRef.current = nextTime;

      const evaluated = evaluateSimulationAtTime(nextTime);

      if (
        nextTime - lastSampleTimeRef.current >= 0.25 ||
        nextTime >= SIMULATION_DURATION_SEC
      ) {
        lastSampleTimeRef.current = nextTime;
        historyRef.current = [
          ...historyRef.current,
          {
            timeSec: nextTime,
            reactionTempC: evaluated.reactionTempC,
            sensorTempC: evaluated.sensorTempC,
          },
        ];
      }

      setSnapshot({
        ...evaluated,
        history: historyRef.current,
      });

      if (nextTime >= SIMULATION_DURATION_SEC) {
        setSimRunning(false);
        setSimPaused(false);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [simWorkspaceOpen, simRunning, simPaused]);

  const resetSimulationValues = useCallback(() => {
    const idle = createIdleSnapshot();
    simTimeRef.current = 0;
    lastSampleTimeRef.current = 0;
    historyRef.current = idle.history;
    setSnapshot(idle);
  }, []);

  const handleStimulateClick = () => {
    // Ensure a fresh strip is seated and assembled device is visible
    setStripInserted(true);
    setIsolatedId(null);
    if (isExploded) {
      setIsExploded(false);
    }
    resetSimulationValues();
    setSimWorkspaceOpen(true);
    setSimPaused(false);
    setSimRunning(true);
  };

  const handleSimStart = () => {
    setStripInserted(true);
    resetSimulationValues();
    setSimPaused(false);
    setSimRunning(true);
  };

  const handleSimPause = () => {
    setSimPaused(true);
  };

  const handleSimResume = () => {
    setSimPaused(false);
  };

  const handleSimReset = () => {
    setSimRunning(false);
    setSimPaused(false);
    resetSimulationValues();
  };

  const handleSimExit = () => {
    setSimRunning(false);
    setSimPaused(false);
    setSimWorkspaceOpen(false);
    resetSimulationValues();
  };

  const handleResetView = () => {
    setIsolatedId(null);
    setAutoRotate(false);
    sceneRef.current?.resetView();
  };

  const handleToggleExploded = () => {
    setIsolatedId(null);
    setIsExploded((prev) => !prev);
  };

  const handleToggleIsolate = () => {
    if (!selectedId) return;
    setIsolatedId((prev) => (prev === selectedId ? null : selectedId));
  };

  const handleToggleStrip = () => {
    if (stripInserted && simWorkspaceOpen) {
      handleSimReset();
    }
    setStripInserted((prev) => !prev);
  };

  const handleReplaceStrip = () => {
    handleSimReset();
    setStripInserted(false);
    window.setTimeout(() => {
      setStripInserted(true);
    }, 320);
  };

  return (
    <div className="app-shell">
      {/* Main 3D Digital Twin Viewport */}
      <main className="viewport-area">
        <div
          ref={viewportRef}
          className="three-canvas-host"
          aria-label="3D Digital Twin of Heat-Based BAC Detection Prototype"
        />

        {/* Simulation Control Panel (only rendered after STIMULATE is clicked) */}
        {simWorkspaceOpen && (
          <SimulationPanel
            snapshot={snapshot}
            isRunning={simRunning && !simPaused}
            isPaused={simPaused}
            onStart={handleSimStart}
            onPause={handleSimPause}
            onResume={handleSimResume}
            onReset={handleSimReset}
            onExit={handleSimExit}
          />
        )}

        {/* Contextual Component Inspection Panel (only rendered when a component is clicked) */}
        {selectedId && (
          <ComponentInspector
            componentId={selectedId}
            isIsolated={isolatedId === selectedId}
            stripInserted={stripInserted}
            onToggleIsolate={handleToggleIsolate}
            onToggleStrip={handleToggleStrip}
            onReplaceStrip={handleReplaceStrip}
            onClose={() => {
              setSelectedId(null);
              setIsolatedId(null);
            }}
          />
        )}

        {/* Minimal Fixed Control Dock: Rotate, Zoom, Reset View, STIMULATE, Exploded View */}
        <div className="control-dock" role="toolbar" aria-label="Digital twin controls">
          <div className="control-cluster">
            <button
              type="button"
              className={`ctrl-icon-btn ${autoRotate ? 'ctrl-active' : ''}`}
              onClick={() => setAutoRotate((prev) => !prev)}
              title="Toggle continuous rotation (or drag 3D model directly)"
              aria-label="Rotate"
            >
              <RotateCw size={16} />
              <span>Rotate</span>
            </button>

            <div className="zoom-pair" aria-label="Zoom controls">
              <button
                type="button"
                className="ctrl-icon-btn"
                onClick={() => sceneRef.current?.zoom(0.84)}
                title="Zoom in"
                aria-label="Zoom in"
              >
                <ZoomIn size={16} />
              </button>
              <button
                type="button"
                className="ctrl-icon-btn"
                onClick={() => sceneRef.current?.zoom(1.18)}
                title="Zoom out"
                aria-label="Zoom out"
              >
                <ZoomOut size={16} />
              </button>
            </div>

            <button
              type="button"
              className="ctrl-icon-btn"
              onClick={handleResetView}
              title="Reset camera view"
              aria-label="Reset View"
            >
              <RotateCcw size={16} />
              <span>Reset View</span>
            </button>
          </div>

          <div className="dock-divider" />

          <button
            type="button"
            className="btn-stimulate"
            onClick={handleStimulateClick}
          >
            <Play size={16} fill="currentColor" />
            <span>STIMULATE</span>
          </button>

          <div className="dock-divider" />

          <div className="control-cluster">
            <button
              type="button"
              className={`ctrl-icon-btn ${isExploded ? 'ctrl-active' : ''}`}
              onClick={handleToggleExploded}
              title={
                isExploded
                  ? 'Restore assembled device'
                  : 'Inspect internal components in exploded view'
              }
              aria-label={isExploded ? 'Restore Assembled' : 'Exploded View'}
            >
              {isExploded ? <Box size={16} /> : <Layers size={16} />}
              <span>{isExploded ? 'Restore Assembled' : 'Exploded View'}</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;
