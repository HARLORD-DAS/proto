export type SimulationStageId = 0 | 1 | 2 | 3 | 4 | 5;

export interface StageDefinition {
  id: Exclude<SimulationStageId, 0>;
  shortTitle: string;
  title: string;
  description: string;
  startSec: number;
  endSec: number;
  reactionStatus: string;
  sensorStatus: string;
}

export const SIMULATION_DURATION_SEC = 22.0;

export const SIMULATION_STAGES: StageDefinition[] = [
  {
    id: 1,
    shortTitle: 'Sample Application',
    title: 'STAGE 1 – Sample Application',
    description:
      'Blood micro-sample applied to the disposable strip’s external sample region and drawn toward the reaction zone via capillary wicking.',
    startSec: 0,
    endSec: 4.0,
    reactionStatus: 'Capillary Wicking',
    sensorStatus: 'Baseline Ready',
  },
  {
    id: 2,
    shortTitle: 'Enzymatic Reaction',
    title: 'STAGE 2 – Enzymatic Reaction',
    description:
      'Conceptual exothermic enzymatic reaction generates localized heat (ΔQ) in the reaction region without direct chemical validation.',
    startSec: 4.0,
    endSec: 9.5,
    reactionStatus: 'Conceptual Exothermic Reaction',
    sensorStatus: 'Thermal Coupling',
  },
  {
    id: 3,
    shortTitle: 'Temperature Sensing',
    title: 'STAGE 3 – Temperature Sensing',
    description:
      'Heat conducts across the strip interface to the Temperature Sensor sensor, producing a linear +10.0 mV/°C analog output proportional to temperature.',
    startSec: 9.5,
    endSec: 14.5,
    reactionStatus: 'Thermal Plateau',
    sensorStatus: 'Acquiring (10 mV/°C)',
  },
  {
    id: 4,
    shortTitle: 'Data Processing',
    title: 'STAGE 4 – Data Processing',
    description:
      'Microcontroller digitizes Temperature Sensor Vout via 12-bit ADC1, computes baseline-referenced ΔT, and prepares I2C telemetry frames.',
    startSec: 14.5,
    endSec: 18.5,
    reactionStatus: 'Thermal Equilibrium',
    sensorStatus: 'ADC1 Sampling Active',
  },
  {
    id: 5,
    shortTitle: 'OLED Output',
    title: 'STAGE 5 – OLED Output',
    description:
      'OLED displays simulated temperature response and ΔT clearly marked as uncalibrated conceptual simulation data.',
    startSec: 18.5,
    endSec: 22.0,
    reactionStatus: 'Simulation Complete',
    sensorStatus: 'Telemetry Displayed',
  },
];

export interface SimulationPoint {
  timeSec: number;
  reactionTempC: number;
  sensorTempC: number;
}

export interface SimulationSnapshot {
  elapsedSec: number;
  progress: number; // 0..1
  stage: SimulationStageId;
  stageInfo: StageDefinition | null;
  baselineTempC: number;
  reactionTempC: number;
  sensorTempC: number;
  deltaTempC: number;
  lm35Millivolts: number;
  heatIntensity: number; // 0..1 for subtle thermal heat map
  dropletProgress: number; // 0..1 blood drop landing & spreading
  wickProgress: number; // 0..1 capillary flow into reaction chamber
  dataPulsePhase: number; // 0..1 signal pulse Temperature Sensor -> Microcontroller -> OLED
  reactionStatus: string;
  sensorStatus: string;
  history: SimulationPoint[];
}

const BASELINE_TEMP_C = 25.0;
const PEAK_CONCEPTUAL_DELTA_C = 1.48;

/**
 * Evaluates a physically plausible conceptual thermal trajectory:
 * - Stage 1 (0-4s): Ambient baseline 25.0 °C while blood droplet lands and wicks.
 * - Stage 2 (4-9.5s): Conceptual exothermic heat generation rises smoothly at reaction zone.
 * - Stage 3-5 (9.5-22s): Temperature Sensor tracks reaction heat with realistic conductive thermal lag,
 *   reaching a gentle plateau followed by gradual natural dissipation.
 */
export function evaluateSimulationAtTime(elapsedSec: number): Omit<SimulationSnapshot, 'history'> {
  const t = Math.max(0, Math.min(SIMULATION_DURATION_SEC, elapsedSec));
  const progress = t / SIMULATION_DURATION_SEC;

  const activeStage =
    SIMULATION_STAGES.find((s) => t >= s.startSec && t < s.endSec) ??
    SIMULATION_STAGES[SIMULATION_STAGES.length - 1];

  const dropletProgress = Math.max(0, Math.min(1, (t - 0.3) / 1.7));
  const wickProgress = Math.max(0, Math.min(1, (t - 2.0) / 2.0));

  // Conceptual heat generation curve starting at t = 4.0s
  let reactionDelta = 0;
  if (t > 4.0) {
    const tr = t - 4.0;
    // Smooth logistic-exponential rise peaking around ~10-12s, gentle decay afterward
    const rise = 1 - Math.exp(-Math.pow(tr / 3.1, 1.8));
    const cool = tr > 9.0 ? Math.exp(-(tr - 9.0) * 0.032) : 1.0;
    reactionDelta = PEAK_CONCEPTUAL_DELTA_C * rise * cool;
  }

  // Temperature Sensor experiences ~1.4s conductive thermal lag across the strip substrate + thermal bridge
  let sensorDelta = 0;
  if (t > 4.8) {
    const ts = t - 4.8;
    const rise = 1 - Math.exp(-Math.pow(ts / 3.9, 1.75));
    const cool = ts > 9.5 ? Math.exp(-(ts - 9.5) * 0.028) : 1.0;
    sensorDelta = (PEAK_CONCEPTUAL_DELTA_C * 0.94) * rise * cool;
  }

  const reactionTempC = BASELINE_TEMP_C + reactionDelta;
  const sensorTempC = BASELINE_TEMP_C + sensorDelta;
  const lm35Millivolts = sensorTempC * 10.0; // Temperature Sensor: 10.0 mV / °C

  const heatIntensity = Math.max(0, Math.min(1, reactionDelta / (PEAK_CONCEPTUAL_DELTA_C * 0.92)));
  const dataPulsePhase = t >= 9.5 ? ((t - 9.5) * 0.85) % 1 : 0;

  return {
    elapsedSec: t,
    progress,
    stage: activeStage.id,
    stageInfo: activeStage,
    baselineTempC: BASELINE_TEMP_C,
    reactionTempC,
    sensorTempC,
    deltaTempC: sensorDelta,
    lm35Millivolts,
    heatIntensity,
    dropletProgress,
    wickProgress,
    dataPulsePhase,
    reactionStatus: activeStage.reactionStatus,
    sensorStatus: activeStage.sensorStatus,
  };
}

export function createIdleSnapshot(): SimulationSnapshot {
  return {
    elapsedSec: 0,
    progress: 0,
    stage: 0,
    stageInfo: null,
    baselineTempC: BASELINE_TEMP_C,
    reactionTempC: BASELINE_TEMP_C,
    sensorTempC: BASELINE_TEMP_C,
    deltaTempC: 0,
    lm35Millivolts: BASELINE_TEMP_C * 10.0,
    heatIntensity: 0,
    dropletProgress: 0,
    wickProgress: 0,
    dataPulsePhase: 0,
    reactionStatus: 'Idle',
    sensorStatus: 'Standby',
    history: [{ timeSec: 0, reactionTempC: BASELINE_TEMP_C, sensorTempC: BASELINE_TEMP_C }],
  };
}
