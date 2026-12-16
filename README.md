# Digital Twin — Heat-Based BAC Detection Prototype

Interactive 3D engineering Digital Twin for a portable enzymatic heat-based Blood Alcohol Concentration (BAC) detection prototype, built with React, TypeScript, and Three.js.

## Features

- **3D Engineering Assembly**: Two-tone medical housing, disposable test strip (removable/replaceable), external blood sample application region, enzymatic reaction region, strip insertion interface, gold electrical contacts, Temperature Sensor temperature sensor, Microcontroller Mini microcontroller, main PCB with trace routing, and live OLED display.
- **Component Inspection & Isolation**: Click any component or strip sub-region to inspect its function, technical specifications, inputs/outputs, and physical/electrical connections, or isolate it in 3D.
- **Exploded View**: Smoothly separates internal modules along their actual assembly axes while preserving relative alignment.
- **5-Stage Conceptual Simulation (`STIMULATE`)**: Visualizes sample application, capillary wicking, conceptual exothermic heat map, Temperature Sensor `+10.0 mV/°C` thermal response with conductive lag, Microcontroller ADC processing, and live OLED telemetry. All simulated outputs are clearly labeled as uncalibrated conceptual data.

## Development

```bash
npm install
npm run dev
npm run build
```
