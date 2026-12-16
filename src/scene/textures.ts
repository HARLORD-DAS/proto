import * as THREE from 'three';
import { SimulationSnapshot } from '../simulation/thermalModel';

export interface OledDisplayState {
  stripInserted: boolean;
  simActive: boolean;
  snapshot: SimulationSnapshot;
}

/**
 * Renders crisp biomedical telemetry onto a 1024x512 CanvasTexture for the 3D OLED bezel.
 * Strictly distinguishes simulated conceptual values from validated clinical BAC results.
 */
export function drawOledCanvas(ctx: CanvasRenderingContext2D, state: OledDisplayState): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;

  // Deep OLED panel background
  ctx.fillStyle = '#070B12';
  ctx.fillRect(0, 0, w, h);

  // Subtle internal pixel border
  ctx.strokeStyle = '#17253B';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  if (!state.stripInserted) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 30px "Inter", system-ui, sans-serif';
    ctx.fillText('STRIP SLOT OPEN', 56, 120);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = '700 48px "Inter", system-ui, sans-serif';
    ctx.fillText('INSERT TEST STRIP', 56, 210);

    ctx.fillStyle = '#64748B';
    ctx.font = '500 26px "JetBrains Mono", monospace';
    ctx.fillText('NO CONTINUITY · Temperature Sensor STANDBY', 56, 285);
    return;
  }

  if (!state.simActive || state.snapshot.stage === 0) {
    // Clean assembled standby state (matches clinical device clarity without fake BAC%)
    // Left icon: minimal droplet outline
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(155, 130);
    ctx.bezierCurveTo(225, 225, 225, 315, 155, 355);
    ctx.bezierCurveTo(85, 315, 85, 225, 155, 130);
    ctx.closePath();
    ctx.stroke();

    // Divider line
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(275, 110);
    ctx.lineTo(275, 395);
    ctx.stroke();

    // Right readout
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 50px "JetBrains Mono", monospace';
    ctx.fillText(`Temperature Sensor: ${state.snapshot.baselineTempC.toFixed(1)} °C`, 325, 195);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 28px "Inter", system-ui, sans-serif';
    ctx.fillText('STRIP DETECTED · STANDBY', 325, 260);

    // Status pill
    ctx.strokeStyle = '#22C55E';
    ctx.lineWidth = 4;
    roundRect(ctx, 325, 305, 360, 68, 34);
    ctx.stroke();

    ctx.fillStyle = '#4ADE80';
    ctx.font = '600 30px "Inter", system-ui, sans-serif';
    ctx.fillText('READY TO STIMULATE', 355, 349);
    return;
  }

  const snap = state.snapshot;

  // Active simulation OLED view
  // Header strip: clearly marks SIMULATED DATA
  ctx.fillStyle = '#0F2747';
  ctx.fillRect(24, 24, w - 48, 64);

  ctx.fillStyle = '#FDBA74';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText('SIMULATED CONCEPTUAL MODEL', 46, 65);

  ctx.fillStyle = '#93C5FD';
  ctx.textAlign = 'right';
  ctx.fillText(`STAGE ${snap.stage}/5`, w - 46, 65);
  ctx.textAlign = 'left';

  // Left indicator: thermal droplet
  const heatRatio = snap.heatIntensity;
  const dropColor =
    heatRatio > 0.25 ? `rgb(${Math.round(56 + heatRatio * 190)}, ${Math.round(189 - heatRatio * 100)}, ${Math.round(248 - heatRatio * 200)})` : '#38BDF8';

  ctx.strokeStyle = dropColor;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(145, 145);
  ctx.bezierCurveTo(210, 232, 210, 310, 145, 348);
  ctx.bezierCurveTo(80, 310, 80, 232, 145, 145);
  ctx.closePath();
  ctx.stroke();

  if (snap.dropletProgress > 0.2) {
    ctx.fillStyle = heatRatio > 0.2 ? 'rgba(234, 88, 12, 0.28)' : 'rgba(56, 189, 248, 0.22)';
    ctx.fill();
  }

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(255, 125);
  ctx.lineTo(255, 420);
  ctx.stroke();

  // Primary temperature readout
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 58px "JetBrains Mono", monospace';
  ctx.fillText(`${snap.sensorTempC.toFixed(2)} °C`, 300, 195);

  // Delta T and Temperature Sensor mV
  ctx.fillStyle = '#FDBA74';
  ctx.font = '600 32px "JetBrains Mono", monospace';
  ctx.fillText(`ΔT: +${snap.deltaTempC.toFixed(2)} °C`, 300, 260);

  ctx.fillStyle = '#93C5FD';
  ctx.font = '500 28px "JetBrains Mono", monospace';
  ctx.fillText(`Temperature Sensor: ${snap.lm35Millivolts.toFixed(1)} mV`, 615, 260);

  // Stage / Calibration honesty badge
  const isComplete = snap.stage === 5 && snap.progress > 0.96;
  ctx.strokeStyle = isComplete ? '#22C55E' : '#F59E0B';
  ctx.lineWidth = 4;
  roundRect(ctx, 300, 305, 650, 68, 18);
  ctx.stroke();

  ctx.fillStyle = isComplete ? '#4ADE80' : '#FCD34D';
  ctx.font = '600 25px "Inter", system-ui, sans-serif';
  const badgeText = isComplete
    ? 'THERMAL RESPONSE LOGGED (UNCALIBRATED)'
    : (snap.stageInfo?.shortTitle.toUpperCase() ?? 'SIMULATING');
  ctx.fillText(badgeText, 328, 349);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 21px "Inter", system-ui, sans-serif';
  ctx.fillText('Note: Temperature ΔT only — BAC% requires experimental calibration', 56, 468);
}

/**
 * Generates high-resolution surface artwork for the Disposable Test Strip top face,
 * including the hydrophobic sample well ring, capillary channel, enzymatic chamber markings,
 * directional insertion arrow, and live capillary/heat overlay.
 */
export function drawStripCanvas(
  ctx: CanvasRenderingContext2D,
  wickProgress: number,
  heatIntensity: number,
  samplePresent: boolean
): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;

  // Clean medical polymer substrate
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, w, h);

  // Subtle substrate edge border
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  // Coordinates along X (0 = distal tip left, w = inserted contact end right)
  const sampleX = w * 0.16;
  const reactionX = w * 0.52;
  const cy = h * 0.5;

  // Capillary micro-channel connecting sample well to enzymatic reaction region
  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(sampleX, cy - 12, reactionX - sampleX, 24);

  // Animated blood fluid wicking inside channel
  if (wickProgress > 0) {
    const fluidLen = (reactionX - sampleX) * Math.min(1, wickProgress);
    ctx.fillStyle = '#881337';
    ctx.fillRect(sampleX, cy - 8, fluidLen, 16);
  }

  // Sample Application Well (distal tip)
  ctx.beginPath();
  ctx.arc(sampleX, cy, 56, 0, Math.PI * 2);
  ctx.fillStyle = samplePresent ? '#F1F5F9' : '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#94A3B8';
  ctx.stroke();

  // Inner hydrophilic ring
  ctx.beginPath();
  ctx.arc(sampleX, cy, 38, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();

  // Enzymatic Reaction Region (middle zone aligned to thermal sensing interface)
  ctx.fillStyle = '#EEF2F6';
  roundRect(ctx, reactionX - 72, cy - 64, 144, 128, 22);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#94A3B8';
  ctx.stroke();

  // Subtle immobilized enzyme matrix dots
  ctx.fillStyle = '#CBD5E1';
  for (let gx = -42; gx <= 42; gx += 28) {
    for (let gy = -32; gy <= 32; gy += 32) {
      ctx.beginPath();
      ctx.arc(reactionX + gx, cy + gy, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Restrained orange/red heat map overlay during Stage 2-5
  if (heatIntensity > 0.01) {
    const grad = ctx.createRadialGradient(reactionX, cy, 8, reactionX, cy, 92);
    grad.addColorStop(0, `rgba(220, 38, 38, ${0.58 * heatIntensity})`);
    grad.addColorStop(0.5, `rgba(234, 88, 12, ${0.42 * heatIntensity})`);
    grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(reactionX, cy, 92, 0, Math.PI * 2);
    ctx.fill();
  }

  // Directional insertion arrow (blue) matching clinical reference aesthetic
  const arrowX = w * 0.72;
  ctx.fillStyle = '#2563EB';
  ctx.fillRect(arrowX - 36, cy - 8, 44, 16);
  ctx.beginPath();
  ctx.moveTo(arrowX + 8, cy - 22);
  ctx.lineTo(arrowX + 38, cy);
  ctx.lineTo(arrowX + 8, cy + 22);
  ctx.closePath();
  ctx.fill();
}

export function createCanvasTexture(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { canvas, ctx, texture };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
