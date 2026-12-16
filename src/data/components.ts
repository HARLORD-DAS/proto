export type ComponentId =
  | 'housing-top'
  | 'housing-bottom'
  | 'disposable-strip'
  | 'sample-region'
  | 'reaction-region'
  | 'strip-interface'
  | 'electrical-contacts'
  | 'lm35'
  | 'c3-mini'
  | 'oled'
  | 'pcb';

export interface ComponentSpec {
  id: ComponentId;
  name: string;
  subsystem: string;
  function: string;
  specifications: Array<{ label: string; value: string }>;
  inputOutput: {
    input: string;
    output: string;
  };
  connections: string[];
  scientificNotes?: string;
  isDisposable?: boolean;
}

export const COMPONENT_SPECS: Record<ComponentId, ComponentSpec> = {
  'disposable-strip': {
    id: 'disposable-strip',
    name: 'Disposable Test Strip',
    subsystem: 'Single-Use Microfluidic Assay',
    isDisposable: true,
    function:
      'Receives the blood sample externally, transports fluid via capillary channel to the immobilized enzymatic reaction zone, couples thermal energy to the sensing pad, and signals strip insertion via gold contact pads.',
    specifications: [
      { label: 'Usage Status', value: 'Single-Use Disposable (Removable & Replaceable)' },
      { label: 'Sample Application Region', value: 'Hydrophilic micro-well at distal tip (5–10 µL)' },
      { label: 'Enzymatic Reaction Region', value: 'Immobilized reagent chamber aligned above Temperature Sensor pad' },
      { label: 'Thermal Sensing Interface', value: 'Thin-film polymer base for low thermal resistance' },
      { label: 'Electrical Contacts', value: '3-pad ENIG gold edge array (ID / GND / Continuity)' },
    ],
    inputOutput: {
      input: 'Blood micro-sample applied strictly to distal strip well (never on housing)',
      output: 'Conceptual reaction heat flux (ΔQ) + electrical strip-presence continuity',
    },
    connections: [
      'Slides into Strip Insertion Interface mechanical guide slot',
      'Gold contact pads mate with spring-loaded Electrical Contacts',
      'Enzymatic Reaction Region sits directly over Temperature Sensor thermal bridge',
    ],
    scientificNotes:
      'Replaceable after each test. Enzymatic heat output requires experimental calibration before correlating ΔT with blood alcohol concentration.',
  },
  'sample-region': {
    id: 'sample-region',
    name: 'Blood Sample Application Region',
    subsystem: 'Disposable Test Strip (Distal Zone)',
    isDisposable: true,
    function:
      'Isolated hydrophilic sample well located at the outer tip of the disposable strip, keeping biological fluid completely clear of the reusable electronic housing.',
    specifications: [
      { label: 'Location', value: 'Distal strip tip (external to housing slot)' },
      { label: 'Target Volume', value: '~5–10 µL capillary draw (conceptual)' },
      { label: 'Containment', value: 'Raised hydrophobic barrier ring' },
      { label: 'Fluid Transport', value: 'Capillary micro-channel feeding reaction zone' },
    ],
    inputOutput: {
      input: 'Whole-blood drop applied externally onto disposable strip',
      output: 'Metered capillary flow into Enzymatic Reaction Region',
    },
    connections: [
      'Integrated onto Disposable Test Strip substrate',
      'Microfluidic channel links directly to Enzymatic Reaction Region',
    ],
    scientificNotes:
      'Sample must always be applied to the disposable strip well, preventing contamination or shorting of internal electronics.',
  },
  'reaction-region': {
    id: 'reaction-region',
    name: 'Enzymatic Reaction Region',
    subsystem: 'Disposable Test Strip (Thermal Zone)',
    isDisposable: true,
    function:
      'Houses the conceptual immobilized enzyme matrix where substrate oxidation releases localized thermal energy, transferred downward across the thermal sensing interface.',
    specifications: [
      { label: 'Process Model', value: 'Conceptual exothermic reaction (simulated ΔQ)' },
      { label: 'Alignment', value: 'Co-located with internal Temperature Sensor thermal coupling pad' },
      { label: 'Thermal Visualization', value: 'Restrained orange/red heat map during simulation' },
      { label: 'Validation State', value: 'Unvalidated conceptual kinetics (simulation only)' },
    ],
    inputOutput: {
      input: 'Capillary fluid from Sample Application Region',
      output: 'Localized conceptual thermal energy (ΔT) conducted to Temperature Sensor interface',
    },
    connections: [
      'Fed by Blood Sample Application Region via micro-channel',
      'Thermally coupled through strip underside to Temperature Sensor Temperature Sensor',
    ],
    scientificNotes:
      'Represented as a conceptual heat-generation process until exact enzyme chemistry, enthalpy, and calibration curves are experimentally established.',
  },
  lm35: {
    id: 'lm35',
    name: 'Temperature Sensor Temperature Sensor',
    subsystem: 'Analog Thermal Transducer',
    function:
      'Precision integrated-circuit temperature sensor that measures temperature linearly in degrees Celsius at the strip thermal coupling bridge. It measures temperature only and does not directly identify alcohol.',
    specifications: [
      { label: 'Measurement Principle', value: 'Band-gap PTAT IC; linear +10.0 mV/°C scale factor' },
      { label: 'Sensor Position', value: 'Front PCB thermal pad beneath strip reaction zone' },
      { label: 'Signal Output', value: 'Analog voltage Vout (e.g., 250 mV at 25.0 °C)' },
      { label: 'Supply / Range', value: '4–30 V (or 3.3 V conditioned) · 0 °C to +100 °C' },
    ],
    inputOutput: {
      input: 'Conducted thermal energy (T °C) across the strip thermal interface',
      output: 'Linear analog DC voltage proportional to Celsius temperature (10 mV/°C)',
    },
    connections: [
      'Thermal pad contacts Strip Insertion Interface thermal bridge',
      'Vout pin routes via PCB trace to Microcontroller GPIO0 (ADC1_CH0)',
      'VCC & GND pins connected to regulated PCB power rails',
    ],
    scientificNotes:
      'The Temperature Sensor measures temperature only; it cannot chemically distinguish ethanol from ambient drift or non-specific thermal effects without validated calibration.',
  },
  'c3-mini': {
    id: 'c3-mini',
    name: 'Microcontroller Microcontroller (Microcontroller)',
    subsystem: 'Embedded Signal Acquisition & Control',
    function:
      '32-bit RISC-V microcontroller responsible for digitizing the Temperature Sensor analog voltage via its 12-bit SAR ADC, monitoring strip-presence contacts, computing baseline-referenced temperature shifts (ΔT), and driving the OLED display.',
    specifications: [
      { label: 'Architecture', value: 'Microcontroller 32-bit RISC-V Single-Core @ 160 MHz' },
      { label: 'Sensor Input', value: 'GPIO0 (ADC1) 12-bit SAR ADC reading Temperature Sensor Vout' },
      { label: 'OLED Output', value: 'I2C Bus (GPIO8 SDA / GPIO9 SCL @ 400 kHz)' },
      { label: 'Strip Detect', value: 'GPIO4 digital pull-up sensing strip contact closure' },
    ],
    inputOutput: {
      input: 'Temperature Sensor analog voltage (Vout) + Strip continuity signal + Tactile button',
      output: 'Formatted telemetry frames over I2C to OLED Display Module',
    },
    connections: [
      'Receives Temperature Sensor Vout on GPIO0 (ADC1) via Main PCB trace',
      'Reads Electrical Contacts continuity on GPIO4',
      'Drives OLED Display via I2C header (SDA/SCL)',
      'Powered via 3.3 V LDO and USB-C interface on Main PCB',
    ],
  },
  oled: {
    id: 'oled',
    name: 'OLED Display Module',
    subsystem: 'User Readout Interface',
    function:
      'High-contrast 0.96-inch monochrome/dual-zone OLED module recessed under the top housing window, displaying real-time simulated temperature, ΔT shift, sensor voltage, and conceptual stage status.',
    specifications: [
      { label: 'Panel Type', value: '0.96" 128×64 OLED (SSD1306 Driver IC)' },
      { label: 'Data Input', value: 'I2C serial interface (SDA, SCL, VCC, GND)' },
      { label: 'Displayed Parameters', value: 'Simulated Temp (°C), ΔT, Temperature Sensor mV, Simulation Label' },
      { label: 'Optical Window', value: 'Flush smoked-glass bezel in Upper Shell' },
    ],
    inputOutput: {
      input: 'I2C display commands and pixel buffer from Microcontroller controller',
      output: 'Visual telemetry readout (clearly distinguishing simulated values)',
    },
    connections: [
      '4-pin I2C header (VCC, GND, SCL, SDA) connected to Microcontroller via Main PCB',
      'Seated in dedicated cradle above Microcontroller inside Upper Housing Shell',
    ],
  },
  'strip-interface': {
    id: 'strip-interface',
    name: 'Strip Insertion Interface',
    subsystem: 'Electro-Mechanical Front Port',
    function:
      'Precision-molded front insertion port that guides the disposable test strip into exact axial alignment over the Temperature Sensor thermal pad and locks it against the internal electrical contacts.',
    specifications: [
      { label: 'Slot Geometry', value: 'Chamfered guide channel with mechanical stop' },
      { label: 'Thermal Window', value: 'Cutout aligning strip reaction zone to Temperature Sensor pad' },
      { label: 'Ingress Barrier', value: 'Recessed lip isolating internal PCB from sample tip' },
    ],
    inputOutput: {
      input: 'Mechanical insertion of Disposable Test Strip',
      output: 'Aligned thermal & electrical registration with internal sensor/contacts',
    },
    connections: [
      'Mounted at front edge of Main PCB and seated in Lower Housing nose',
      'Houses Electrical Contacts spring array and borders Temperature Sensor thermal bridge',
    ],
  },
  'electrical-contacts': {
    id: 'electrical-contacts',
    name: 'Electrical Contacts',
    subsystem: 'Strip Continuity & ID Interconnect',
    function:
      'Gold-plated phosphor-bronze spring contacts inside the insertion interface that press against the strip’s ENIG pads to detect strip insertion and verify continuity.',
    specifications: [
      { label: 'Contact Array', value: '3-pin spring cantilever fingers (2.54 mm pitch)' },
      { label: 'Plating', value: 'Hard gold over nickel (low contact resistance)' },
      { label: 'Signal Role', value: 'Strip-present detection & strip-ID loop' },
    ],
    inputOutput: {
      input: 'Mechanical closure against Disposable Test Strip gold contact pads',
      output: 'Digital strip-insertion state signal to Microcontroller GPIO4',
    },
    connections: [
      'Soldered onto front pads of Main PCB inside Strip Insertion Interface',
      'Mates directly with gold pads on Disposable Test Strip',
      'Routes continuity line to Microcontroller GPIO4',
    ],
  },
  pcb: {
    id: 'pcb',
    name: 'Main Printed Circuit Board (PCB)',
    subsystem: 'Core Electronic Interconnect',
    function:
      'Custom 2-layer FR-4 circuit board mechanically anchoring the Microcontroller, Temperature Sensor temperature sensor, strip contacts, OLED header, and tactile power button while routing clean analog and digital signals.',
    specifications: [
      { label: 'Substrate', value: '1.6 mm FR-4, matte navy solder mask, ENIG finish' },
      { label: 'Analog Routing', value: 'Short shielded trace from Temperature Sensor Vout to Microcontroller ADC1' },
      { label: 'Power Subsystem', value: '3.3 V LDO regulator + Li-Po battery header + USB-C' },
    ],
    inputOutput: {
      input: 'Regulated 3.3 V power + Temperature Sensor analog signal + strip-detect switch',
      output: 'Conditioned power and I2C/GPIO bus routing across all modules',
    },
    connections: [
      'Hosts Microcontroller, Temperature Sensor, Strip Insertion Interface, and Electrical Contacts',
      'Connects upward to OLED Display Module via 4-pin header',
      'Secured onto internal bosses of Lower Housing Enclosure',
    ],
  },
  'housing-top': {
    id: 'housing-top',
    name: 'Reusable Electronic Housing (Upper Shell)',
    subsystem: 'Medical-Grade Enclosure',
    function:
      'Ergonomic satin-white upper shell protecting the OLED module and internal electronics, featuring a flush optical display window and integrated tactile control button.',
    specifications: [
      { label: 'Material', value: 'Medical-grade satin ABS / Polycarbonate (#F7F9FC)' },
      { label: 'Features', value: 'Flush OLED glass bezel + LED-ring tactile button' },
      { label: 'Reusability', value: 'Reusable; wiped clean without contact with blood sample' },
    ],
    inputOutput: {
      input: 'User tactile button press + optical transmission from OLED',
      output: 'Mechanical protection and clean clinical ergonomics',
    },
    connections: [
      'Snap-fits cleanly onto Lower Housing Enclosure',
      'Frames OLED Display Module and Strip Insertion Interface bezel',
    ],
  },
  'housing-bottom': {
    id: 'housing-bottom',
    name: 'Reusable Electronic Housing (Lower Enclosure)',
    subsystem: 'Structural Chassis & Battery Bay',
    function:
      'Contoured deep-navy lower chassis providing structural rigidity, internal mounting standoffs for the Main PCB, rear USB-C port aperture, and contoured front strip port.',
    specifications: [
      { label: 'Material', value: 'Deep-navy structural polycarbonate (#122B4A)' },
      { label: 'Internal Layout', value: 'PCB mounting bosses + Li-Po cell recess' },
      { label: 'Rear Aperture', value: 'USB-C charging & firmware access cutout' },
    ],
    inputOutput: {
      input: 'Structural support for PCB, battery, and front strip port',
      output: 'Sealed underside enclosure with stable benchtop resting profile',
    },
    connections: [
      'Supports Main PCB and Strip Insertion Interface',
      'Mates along perimeter seam with Upper Housing Shell',
    ],
  },
};
