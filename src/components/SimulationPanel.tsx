import React from 'react';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
import {
  SIMULATION_STAGES,
  SimulationSnapshot,
} from '../simulation/thermalModel';
import { TemperatureGraph } from './TemperatureGraph';

interface SimulationPanelProps {
  snapshot: SimulationSnapshot;
  isRunning: boolean;
  isPaused: boolean;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onExit: () => void;
}

export const SimulationPanel: React.FC<SimulationPanelProps> = ({
  snapshot,
  isRunning,
  isPaused,
  onStart,
  onPause,
  onResume,
  onReset,
  onExit,
}) => {
  const isComplete = snapshot.progress >= 0.999;

  return (
    <aside className="simulation-panel" aria-label="Simulation control panel">
      <div className="panel-header">
        <div>
          <div className="panel-eyebrow">CONCEPTUAL SIMULATION</div>
          <h2 className="panel-title">Thermal Assay Pipeline</h2>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          onClick={onExit}
          title="Close simulation workspace"
          aria-label="Close simulation workspace"
        >
          <X size={16} />
        </button>
      </div>

      {/* Simulation Transport Controls: Start / Pause / Resume / Reset */}
      <div className="sim-controls-bar">
        {!isRunning && !isPaused && (
          <button type="button" className="btn-sim-primary" onClick={onStart}>
            <Play size={14} />
            <span>{isComplete ? 'Restart' : 'Start'}</span>
          </button>
        )}
        {isRunning && (
          <button type="button" className="btn-sim-secondary" onClick={onPause}>
            <Pause size={14} />
            <span>Pause</span>
          </button>
        )}
        {isPaused && (
          <button type="button" className="btn-sim-primary" onClick={onResume}>
            <Play size={14} />
            <span>Resume</span>
          </button>
        )}
        <button type="button" className="btn-sim-secondary" onClick={onReset}>
          <RotateCcw size={14} />
          <span>Reset</span>
        </button>
      </div>

      {/* Simulation Progress */}
      <div className="sim-progress-block">
        <div className="progress-meta">
          <span>Simulation Progress</span>
          <span className="mono">{Math.round(snapshot.progress * 100)}%</span>
        </div>
        <div className="progress-track">
          <div
            className="progress-fill"
            style={{ width: `${Math.min(100, snapshot.progress * 100)}%` }}
          />
        </div>
      </div>

      {/* Telemetry Metrics */}
      <div className="telemetry-grid">
        <div className="telemetry-card">
          <span className="telemetry-label">Simulated Temp</span>
          <span className="telemetry-value mono">
            {snapshot.sensorTempC.toFixed(2)} °C
          </span>
          <span className="telemetry-sub mono">
            ΔT +{snapshot.deltaTempC.toFixed(2)} °C · {snapshot.lm35Millivolts.toFixed(1)} mV
          </span>
        </div>

        <div className="telemetry-card">
          <span className="telemetry-label">Reaction Status</span>
          <span
            className={`status-pill ${
              snapshot.stage >= 2 && snapshot.stage < 5
                ? 'status-orange'
                : snapshot.stage === 5
                ? 'status-green'
                : 'status-neutral'
            }`}
          >
            {snapshot.reactionStatus}
          </span>
          <span className="telemetry-label" style={{ marginTop: 6 }}>
            Sensor Status
          </span>
          <span
            className={`status-pill ${
              snapshot.stage >= 3 ? 'status-green' : 'status-neutral'
            }`}
          >
            {snapshot.sensorStatus}
          </span>
        </div>
      </div>

      {/* Real-Time Temperature Graph (only visible when simulation is active) */}
      <TemperatureGraph
        history={snapshot.history}
        baselineTempC={snapshot.baselineTempC}
      />

      {/* 5-Stage Conceptual Pipeline */}
      <div className="stages-list">
        {SIMULATION_STAGES.map((stage) => {
          const isCurrent = snapshot.stage === stage.id;
          const isDone = snapshot.stage > stage.id || (stage.id === 5 && isComplete);

          return (
            <div
              key={stage.id}
              className={`stage-row ${isCurrent ? 'stage-active' : ''} ${
                isDone ? 'stage-done' : ''
              }`}
            >
              <div className="stage-indicator">
                <span>{stage.id}</span>
              </div>
              <div className="stage-text">
                <div className="stage-title">{stage.shortTitle}</div>
                {isCurrent && <div className="stage-desc">{stage.description}</div>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="scientific-note">
        <strong>Calibration Notice:</strong> Values above represent simulated conceptual
        temperature response only. Temperature Sensor measures temperature, not ethanol directly; no
        unvalidated BAC% is inferred.
      </div>
    </aside>
  );
};
