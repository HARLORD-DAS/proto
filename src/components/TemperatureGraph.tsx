import React from 'react';
import { SIMULATION_DURATION_SEC, SimulationPoint } from '../simulation/thermalModel';

interface TemperatureGraphProps {
  history: SimulationPoint[];
  baselineTempC: number;
}

export const TemperatureGraph: React.FC<TemperatureGraphProps> = ({
  history,
  baselineTempC,
}) => {
  const width = 310;
  const height = 136;
  const padL = 38;
  const padR = 12;
  const padT = 14;
  const padB = 24;

  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const minTemp = baselineTempC - 0.2;
  const maxTemp = baselineTempC + 1.8;

  const toX = (t: number) => padL + (t / SIMULATION_DURATION_SEC) * plotW;
  const toY = (temp: number) =>
    padT + plotH - ((temp - minTemp) / (maxTemp - minTemp)) * plotH;

  const reactionPath = history
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.timeSec).toFixed(1)} ${toY(pt.reactionTempC).toFixed(1)}`)
    .join(' ');

  const sensorPath = history
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(pt.timeSec).toFixed(1)} ${toY(pt.sensorTempC).toFixed(1)}`)
    .join(' ');

  const yTicks = [25.0, 25.8, 26.6];
  const xTicks = [0, 5, 10, 15, 22];

  return (
    <div className="graph-card">
      <div className="graph-header">
        <span className="graph-title">Simulated Thermal Response</span>
        <span className="graph-badge">CONCEPTUAL</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="temp-svg"
        role="img"
        aria-label="Simulated temperature over time graph"
      >
        {/* Horizontal reference gridlines */}
        {yTicks.map((tick) => {
          const y = toY(tick);
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#E2E6EC"
                strokeWidth="1"
              />
              <text
                x={padL - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="9.5"
                fill="#64748B"
                fontFamily="JetBrains Mono, monospace"
              >
                {tick.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* Baseline dashed reference */}
        <line
          x1={padL}
          y1={toY(baselineTempC)}
          x2={width - padR}
          y2={toY(baselineTempC)}
          stroke="#94A3B8"
          strokeDasharray="3 3"
          strokeWidth="1"
        />

        {/* X axis ticks */}
        {xTicks.map((sec) => {
          const x = toX(sec);
          return (
            <text
              key={sec}
              x={x}
              y={height - 6}
              textAnchor="middle"
              fontSize="9.5"
              fill="#64748B"
              fontFamily="JetBrains Mono, monospace"
            >
              {sec}s
            </text>
          );
        })}

        {/* Axis border */}
        <line
          x1={padL}
          y1={padT}
          x2={padL}
          y2={padT + plotH}
          stroke="#CBD5E1"
          strokeWidth="1"
        />
        <line
          x1={padL}
          y1={padT + plotH}
          x2={width - padR}
          y2={padT + plotH}
          stroke="#CBD5E1"
          strokeWidth="1"
        />

        {/* Reaction zone curve */}
        {history.length > 1 && (
          <path
            d={reactionPath}
            fill="none"
            stroke="#EA580C"
            strokeWidth="1.6"
            strokeDasharray="4 2"
          />
        )}

        {/* LM35 sensor curve */}
        {history.length > 1 && (
          <path
            d={sensorPath}
            fill="none"
            stroke="#0F294A"
            strokeWidth="2.2"
          />
        )}
      </svg>
      <div className="graph-legend">
        <span className="legend-item">
          <span className="legend-line solid-navy" /> LM35 Sensor (°C)
        </span>
        <span className="legend-item">
          <span className="legend-line dashed-orange" /> Reaction Zone (°C)
        </span>
      </div>
    </div>
  );
};
