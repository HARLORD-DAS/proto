import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ComponentId } from '../data/components';
import { createIdleSnapshot, SimulationSnapshot } from '../simulation/thermalModel';
import { createCanvasTexture, drawOledCanvas, drawStripCanvas } from './textures';

interface ExplodeTarget {
  group: THREE.Object3D;
  assembledPos: THREE.Vector3;
  explodedPos: THREE.Vector3;
}

interface ComponentEntry {
  id: ComponentId;
  group: THREE.Group;
  meshes: THREE.Mesh[];
  focusOffset: THREE.Vector3;
  focusDistance: number;
}

export interface SceneCallbacks {
  onSelectComponent: (id: ComponentId | null) => void;
  onHoverComponent?: (id: ComponentId | null) => void;
}

const DEFAULT_CAM_POS = new THREE.Vector3(-4.2, 5.2, 10.6);
const DEFAULT_TARGET = new THREE.Vector3(-0.8, 0.15, 0);

export class DigitalTwinScene {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;

  private rootGroup = new THREE.Group();
  private componentEntries = new Map<ComponentId, ComponentEntry>();
  private explodeTargets: ExplodeTarget[] = [];
  private originalMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();

  // Dynamic meshes & textures
  private oledTex = createCanvasTexture(1024, 512);
  private stripTex = createCanvasTexture(1024, 320);
  private bloodDropMesh!: THREE.Mesh;
  private reactionGlowMesh!: THREE.Mesh;
  private lm35GlowMesh!: THREE.Mesh;
  private c3GlowMesh!: THREE.Mesh;
  private sampleRingGlowMesh!: THREE.Mesh;
  private pulseLm35ToC3!: THREE.Mesh;
  private pulseC3ToOled!: THREE.Mesh;
  private traceLm35Curve!: THREE.CatmullRomCurve3;
  private traceOledCurve!: THREE.CatmullRomCurve3;

  // State
  private selectedId: ComponentId | null = null;
  private hoveredId: ComponentId | null = null;
  private isolatedId: ComponentId | null = null;
  private isExploded = false;
  private explodeFactor = 0; // 0..1 smooth lerp
  private stripInserted = true;
  private stripSlideFactor = 1; // 1 = inserted, 0 = ejected
  private simActive = false;
  private snapshot: SimulationSnapshot = createIdleSnapshot();

  // Camera animation
  private camAnimActive = false;
  private camTargetPos = DEFAULT_CAM_POS.clone();
  private camTargetLook = DEFAULT_TARGET.clone();

  // Raycasting
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = new THREE.Vector2();
  private rafId = 0;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: SceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#FFFFFF');

    const width = container.clientWidth || 1280;
    const height = container.clientHeight || 720;

    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    this.camera.position.copy(DEFAULT_CAM_POS);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    container.appendChild(this.renderer.domElement);

    // Clean neutral studio reflection environment
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = this.pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.55;
    roomEnv.dispose();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 20;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minPolarAngle = 0.12;

    this.setupLighting();
    this.buildDeviceGeometry();
    this.scene.add(this.rootGroup);

    this.refreshOledTexture();
    this.refreshStripTexture();

    this.bindEvents();
    this.animate();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#FFFFFF', '#CBD5E1', 0.85);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFFFFF', 1.45);
    keyLight.position.set(-4.5, 9.5, 6.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.camera.left = -10;
    keyLight.shadow.camera.right = 10;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -7;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.radius = 3.5;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#EFF6FF', 0.65);
    fillLight.position.set(7, 4, -5);
    this.scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#FFFFFF', 0.45);
    rimLight.position.set(-8, 2, -6);
    this.scene.add(rimLight);

    // Pure white floor that only receives soft contact shadow
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.ShadowMaterial({ opacity: 0.13 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.52;
    shadowPlane.receiveShadow = true;
    this.scene.add(shadowPlane);
  }

  private registerComponent(
    id: ComponentId,
    group: THREE.Group,
    assembledPos: THREE.Vector3,
    explodedOffset: THREE.Vector3,
    focusOffset: THREE.Vector3,
    focusDistance: number
  ): void {
    group.position.copy(assembledPos);
    const meshes: THREE.Mesh[] = [];
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (!obj.userData.ignoreRaycast) {
          obj.userData.componentId = obj.userData.componentId ?? id;
        }
        obj.castShadow = true;
        obj.receiveShadow = true;
        meshes.push(obj);
        this.originalMaterials.set(obj, obj.material);
      }
    });

    this.componentEntries.set(id, {
      id,
      group,
      meshes,
      focusOffset,
      focusDistance,
    });

    this.explodeTargets.push({
      group,
      assembledPos: assembledPos.clone(),
      explodedPos: assembledPos.clone().add(explodedOffset),
    });
  }

  private buildDeviceGeometry(): void {
    // 1. LOWER HOUSING ENCLOSURE (Deep Navy Contoured Shell wrapping up to Y = +0.22)
    const bottomGroup = new THREE.Group();
    const outerRadius = 1.48;
    const halfSpan = 3.05; // total length ~ 9.34

    // Lower hull spans Y = [-0.48, +0.22] with a clean front U-notch for the strip port
    const bottomShellGeo = createBottomShellWithSlot(halfSpan, outerRadius, 0.44, 0.13);
    const navyMat = new THREE.MeshPhysicalMaterial({
      color: '#122B4A',
      roughness: 0.34,
      metalness: 0.05,
      clearcoat: 0.22,
      clearcoatRoughness: 0.28,
    });
    const bottomShell = new THREE.Mesh(bottomShellGeo, navyMat);
    bottomShell.rotation.x = Math.PI / 2;
    bottomShell.position.y = -0.13;
    bottomGroup.add(bottomShell);

    // Internal dark cavity liner (visible when exploded)
    const cavityGeo = createCapsuleExtrude(halfSpan - 0.18, outerRadius - 0.2, 0.12, 0.02);
    const cavityMesh = new THREE.Mesh(
      cavityGeo,
      new THREE.MeshStandardMaterial({ color: '#0B1A2E', roughness: 0.7 })
    );
    cavityMesh.rotation.x = Math.PI / 2;
    cavityMesh.position.y = -0.04;
    bottomGroup.add(cavityMesh);

    // Internal Li-Po battery pouch inside lower bay
    const battery = new THREE.Mesh(
      new THREE.BoxGeometry(3.1, 0.18, 1.75),
      new THREE.MeshStandardMaterial({ color: '#94A3B8', metalness: 0.6, roughness: 0.35 })
    );
    battery.position.set(1.5, -0.22, 0);
    bottomGroup.add(battery);

    // PCB mounting brass standoffs
    const standoffGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.18, 16);
    const brassMat = new THREE.MeshStandardMaterial({ color: '#D4AF37', metalness: 0.85, roughness: 0.25 });
    for (const [sx, sz] of [
      [-2.8, -0.95],
      [-2.8, 0.95],
      [3.2, -0.95],
      [3.2, 0.95],
    ]) {
      const standoff = new THREE.Mesh(standoffGeo, brassMat);
      standoff.position.set(sx, -0.07, sz);
      bottomGroup.add(standoff);
    }

    // Front lower nose port floor lip under the entering strip
    const noseLip = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.2, 1.56),
      navyMat
    );
    noseLip.position.set(-4.38, -0.02, 0);
    bottomGroup.add(noseLip);

    this.rootGroup.add(bottomGroup);
    this.registerComponent(
      'housing-bottom',
      bottomGroup,
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -1.75, 0),
      new THREE.Vector3(0, -0.18, 0),
      9.2
    );

    // 2. MAIN PCB (FR-4 Slate Navy with Traces, LDO, USB-C, SMD Components, Y = [0.02, 0.10])
    const pcbGroup = new THREE.Group();
    const pcbGeo = createCapsuleExtrude(halfSpan - 0.38, outerRadius - 0.32, 0.07, 0.01);
    const pcbMat = new THREE.MeshStandardMaterial({
      color: '#162D4C',
      roughness: 0.42,
      metalness: 0.12,
    });
    const pcbBoard = new THREE.Mesh(pcbGeo, pcbMat);
    pcbBoard.rotation.x = Math.PI / 2;
    pcbBoard.position.set(0.1, 0.06, 0);
    pcbGroup.add(pcbBoard);

    // Rear USB-C charging & firmware receptacle
    const usbcShell = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.18, 0.62),
      new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.88, roughness: 0.22 })
    );
    usbcShell.position.set(3.98, 0.11, 0);
    pcbGroup.add(usbcShell);

    // 3.3V LDO regulator + passive SMD components
    const smdChipMat = new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.5 });
    const ldo = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.28), smdChipMat);
    ldo.position.set(3.05, 0.11, -0.58);
    pcbGroup.add(ldo);

    for (const [cx, cz] of [
      [-2.1, 0.42],
      [-1.7, 0.42],
      [-0.2, -0.62],
      [2.8, 0.58],
    ]) {
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.07, 0.09),
        new THREE.MeshStandardMaterial({ color: '#B45309', roughness: 0.35 })
      );
      cap.position.set(cx, 0.1, cz);
      pcbGroup.add(cap);
    }

    // Copper/gold PCB traces: Temperature Sensor -> Microcontroller -> OLED
    const traceMat = new THREE.MeshStandardMaterial({
      color: '#D97706',
      metalness: 0.85,
      roughness: 0.25,
    });

    this.traceLm35Curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.65, 0.1, 0),
      new THREE.Vector3(-2.6, 0.1, 0.18),
      new THREE.Vector3(-0.9, 0.1, 0.18),
      new THREE.Vector3(0.65, 0.1, 0.36),
    ]);
    const traceLm35Mesh = new THREE.Mesh(
      new THREE.TubeGeometry(this.traceLm35Curve, 32, 0.024, 8, false),
      traceMat
    );
    pcbGroup.add(traceLm35Mesh);

    this.traceOledCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.15, 0.12, -0.35),
      new THREE.Vector3(0.75, 0.12, -0.35),
      new THREE.Vector3(0.45, 0.28, -0.42),
      new THREE.Vector3(0.45, 0.48, -0.42),
    ]);
    const traceOledMesh = new THREE.Mesh(
      new THREE.TubeGeometry(this.traceOledCurve, 24, 0.022, 8, false),
      traceMat
    );
    pcbGroup.add(traceOledMesh);

    // Animated signal pulse spheres along traces (hidden until simulation stages 3-5)
    this.pulseLm35ToC3 = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#F97316' })
    );
    this.pulseLm35ToC3.visible = false;
    this.pulseLm35ToC3.userData.ignoreRaycast = true;
    pcbGroup.add(this.pulseLm35ToC3);

    this.pulseC3ToOled = new THREE.Mesh(
      new THREE.SphereGeometry(0.06, 16, 16),
      new THREE.MeshBasicMaterial({ color: '#38BDF8' })
    );
    this.pulseC3ToOled.visible = false;
    this.pulseC3ToOled.userData.ignoreRaycast = true;
    pcbGroup.add(this.pulseC3ToOled);

    this.rootGroup.add(pcbGroup);
    this.registerComponent(
      'pcb',
      pcbGroup,
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.3, 0),
      new THREE.Vector3(0, 0.06, 0),
      8.2
    );

    // 3. STRIP INSERTION INTERFACE (Front Guide Housing + Copper Thermal Bridge Pad)
    const interfaceGroup = new THREE.Group();
    const housingSlotMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.45,
      metalness: 0.15,
    });
    // Left/right guide rails forming precision strip channel
    const railL = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.18, 0.16), housingSlotMat);
    railL.position.set(-4.05, 0.18, -0.62);
    const railR = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.18, 0.16), housingSlotMat);
    railR.position.set(-4.05, 0.18, 0.62);
    const slotBase = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.06, 1.36), housingSlotMat);
    slotBase.position.set(-4.05, 0.11, 0);
    const backStop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 1.36), housingSlotMat);
    backStop.position.set(-3.26, 0.18, 0);

    // Protruding front thermal sensing shelf supporting the strip enzymatic reaction zone (x = -5.53)
    const thermalShelf = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 0.06, 1.16),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4 })
    );
    thermalShelf.position.set(-5.32, 0.105, 0);

    // Copper thermal bridge bar running from underside of reaction zone (-5.68) to Temperature Sensor (-3.72)
    const thermalBridge = new THREE.Mesh(
      new THREE.BoxGeometry(2.04, 0.035, 0.72),
      new THREE.MeshStandardMaterial({ color: '#C87533', metalness: 0.88, roughness: 0.22 })
    );
    thermalBridge.position.set(-4.72, 0.138, 0);

    interfaceGroup.add(railL, railR, slotBase, backStop, thermalShelf, thermalBridge);
    this.rootGroup.add(interfaceGroup);
    this.registerComponent(
      'strip-interface',
      interfaceGroup,
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-1.35, 0.35, 0),
      new THREE.Vector3(-4.45, 0.16, 0),
      4.6
    );

    // 4. ELECTRICAL CONTACTS (3 Gold-Plated Spring Cantilever Fingers)
    const contactsGroup = new THREE.Group();
    const goldMat = new THREE.MeshStandardMaterial({
      color: '#EAB308',
      metalness: 0.94,
      roughness: 0.16,
    });
    for (const cz of [-0.28, 0, 0.28]) {
      const basePad = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.14), goldMat);
      basePad.position.set(-3.48, 0.14, cz);
      const springArm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.11), goldMat);
      springArm.position.set(-3.68, 0.175, cz);
      springArm.rotation.z = -0.16;
      const contactTip = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.11, 12), goldMat);
      contactTip.rotation.x = Math.PI / 2;
      contactTip.position.set(-3.86, 0.19, cz);
      contactsGroup.add(basePad, springArm, contactTip);
    }
    this.rootGroup.add(contactsGroup);
    this.registerComponent(
      'electrical-contacts',
      contactsGroup,
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-1.1, 0.78, 0),
      new THREE.Vector3(-3.68, 0.17, 0),
      3.5
    );

    // 5. Temperature Sensor TEMPERATURE SENSOR (TO-92 Package + 3 Leads + Thermal Pad Coupling)
    const lm35Group = new THREE.Group();
    const lm35BodyMat = new THREE.MeshStandardMaterial({ color: '#18181B', roughness: 0.42 });
    const lm35Body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.26, 20, 1, false, 0, Math.PI),
      lm35BodyMat
    );
    lm35Body.rotation.z = Math.PI / 2;
    lm35Body.position.set(-3.82, 0.21, 0);

    // Flat face of TO-92
    const lm35Flat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.36), lm35BodyMat);
    lm35Flat.position.set(-3.82, 0.19, 0);

    // 3 metallic leads (+Vs, Vout, GND)
    const leadMat = new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.9, roughness: 0.2 });
    for (const lz of [-0.11, 0, 0.11]) {
      const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8), leadMat);
      lead.rotation.z = Math.PI / 2;
      lead.position.set(-3.58, 0.13, lz);
      lm35Group.add(lead);
    }

    // Restrained sensing highlight ring around Temperature Sensor (Stage 3)
    this.lm35GlowMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.35, 32),
      new THREE.MeshBasicMaterial({
        color: '#EA580C',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      })
    );
    this.lm35GlowMesh.rotation.x = -Math.PI / 2;
    this.lm35GlowMesh.position.set(-3.82, 0.25, 0);
    this.lm35GlowMesh.userData.ignoreRaycast = true;

    lm35Group.add(lm35Body, lm35Flat, this.lm35GlowMesh);
    this.rootGroup.add(lm35Group);
    this.registerComponent(
      'lm35',
      lm35Group,
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.45, 0.95, 0.85),
      new THREE.Vector3(-3.75, 0.2, 0),
      3.4
    );

    // 6. C3 MINI MICROCONTROLLER (Microcontroller SuperMini Board)
    const c3Group = new THREE.Group();
    const c3BasePos = new THREE.Vector3(1.55, 0.21, 0);
    // Carrier PCB
    const c3Pcb = new THREE.Mesh(
      new THREE.BoxGeometry(1.95, 0.07, 1.48),
      new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.45 })
    );
    c3Group.add(c3Pcb);

    // Pin headers on both long edges
    for (let i = -3; i <= 3; i++) {
      for (const pz of [-0.62, 0.62]) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 8), goldMat);
        pin.position.set(i * 0.23, -0.05, pz);
        c3Group.add(pin);
      }
    }

    // Microcontroller QFN IC & Metal RF Shield
    const qfnIc = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.09, 0.56),
      new THREE.MeshStandardMaterial({ color: '#1E293B', roughness: 0.35 })
    );
    qfnIc.position.set(-0.08, 0.07, 0);
    c3Group.add(qfnIc);

    // Red ceramic chip antenna
    const antenna = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.1, 0.48),
      new THREE.MeshStandardMaterial({ color: '#B91C1C', roughness: 0.4 })
    );
    antenna.position.set(-0.78, 0.07, 0);
    c3Group.add(antenna);

    // Mini USB-C on Microcontroller + RESET/BOOT micro buttons
    const c3Usb = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.13, 0.46),
      new THREE.MeshStandardMaterial({ color: '#CBD5E1', metalness: 0.88, roughness: 0.22 })
    );
    c3Usb.position.set(0.84, 0.09, 0);
    c3Group.add(c3Usb);

    for (const bz of [-0.36, 0.36]) {
      const btn = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.06, 0.14),
        new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.3 })
      );
      btn.position.set(0.45, 0.06, bz);
      c3Group.add(btn);
    }

    // Subtle navy/cyan processing pulse halo (Stage 4)
    this.c3GlowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 1.65),
      new THREE.MeshBasicMaterial({
        color: '#2563EB',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      })
    );
    this.c3GlowMesh.rotation.x = -Math.PI / 2;
    this.c3GlowMesh.position.set(0, 0.13, 0);
    this.c3GlowMesh.userData.ignoreRaycast = true;
    c3Group.add(this.c3GlowMesh);

    this.rootGroup.add(c3Group);
    this.registerComponent(
      'c3-mini',
      c3Group,
      c3BasePos,
      new THREE.Vector3(0.45, 0.95, 0),
      new THREE.Vector3(1.55, 0.25, 0),
      4.5
    );

    // 7. OLED DISPLAY MODULE (Glass Panel flush-recessed under top window at Y = 0.59)
    const oledGroup = new THREE.Group();
    const oledBasePos = new THREE.Vector3(0.42, 0.56, 0);

    // Carrier PCB beneath OLED glass
    const oledCarrier = new THREE.Mesh(
      new THREE.BoxGeometry(3.25, 0.06, 1.62),
      new THREE.MeshStandardMaterial({ color: '#1E3A5F', roughness: 0.4 })
    );
    oledCarrier.position.y = -0.05;
    oledGroup.add(oledCarrier);

    // Glass substrate
    const oledGlass = new THREE.Mesh(
      new THREE.BoxGeometry(3.15, 0.055, 1.48),
      new THREE.MeshPhysicalMaterial({
        color: '#0A0F18',
        roughness: 0.08,
        clearcoat: 0.9,
        clearcoatRoughness: 0.06,
      })
    );
    oledGroup.add(oledGlass);

    // Active OLED Canvas Display Surface
    const oledScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(2.96, 1.34),
      new THREE.MeshBasicMaterial({ map: this.oledTex.texture })
    );
    oledScreen.rotation.x = -Math.PI / 2;
    oledScreen.position.y = 0.032;
    oledGroup.add(oledScreen);

    // 4-pin I2C Header (VCC, GND, SCL, SDA)
    for (let i = 0; i < 4; i++) {
      const hdrPin = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.24, 8), goldMat);
      hdrPin.position.set(0.32 + i * 0.16, -0.17, -0.58);
      oledGroup.add(hdrPin);
    }

    // Orange polyimide flex tail
    const flexCable = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.02, 0.58),
      new THREE.MeshStandardMaterial({ color: '#D97706', roughness: 0.35 })
    );
    flexCable.position.set(-1.35, -0.04, 0);
    oledGroup.add(flexCable);

    this.rootGroup.add(oledGroup);
    this.registerComponent(
      'oled',
      oledGroup,
      oledBasePos,
      new THREE.Vector3(0, 1.4, 0),
      new THREE.Vector3(0.42, 0.56, 0),
      5.2
    );

    // 8. UPPER HOUSING SHELL (Medical Satin White Capsule: Y = [+0.23, +0.62], flush with OLED bezel)
    const topGroup = new THREE.Group();
    const whiteMat = new THREE.MeshPhysicalMaterial({
      color: '#F5F7FA',
      roughness: 0.25,
      metalness: 0.02,
      clearcoat: 0.45,
      clearcoatRoughness: 0.2,
    });

    // Extrude upper shell with rectangular OLED window cutout
    const topShellGeo = createTopShellWithCutout(halfSpan, outerRadius, 0.13, 0.13);
    const topShell = new THREE.Mesh(topShellGeo, whiteMat);
    topShell.rotation.x = Math.PI / 2;
    topShell.position.y = 0.425; // spans Y = [0.23, 0.62]
    topGroup.add(topShell);

    // Smoked dark bezel frame flush around OLED cutout
    const bezelMat = new THREE.MeshPhysicalMaterial({
      color: '#090D14',
      roughness: 0.12,
      clearcoat: 0.85,
    });
    const bezelTop = new THREE.Mesh(new THREE.BoxGeometry(3.46, 0.04, 0.14), bezelMat);
    bezelTop.position.set(0.42, 0.61, -0.78);
    const bezelBot = new THREE.Mesh(new THREE.BoxGeometry(3.46, 0.04, 0.14), bezelMat);
    bezelBot.position.set(0.42, 0.61, 0.78);
    const bezelL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 1.7), bezelMat);
    bezelL.position.set(-1.24, 0.61, 0);
    const bezelR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 1.7), bezelMat);
    bezelR.position.set(2.08, 0.61, 0);
    topGroup.add(bezelTop, bezelBot, bezelL, bezelR);

    // Circular Tactile Button on right end of upper shell (proud of Y = 0.62)
    const buttonCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.48, 0.05, 36),
      new THREE.MeshStandardMaterial({ color: '#E2E8F0', roughness: 0.3 })
    );
    buttonCollar.position.set(3.25, 0.62, 0);

    const buttonCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.38, 0.09, 36),
      navyMat
    );
    buttonCap.position.set(3.25, 0.645, 0);

    const buttonRingLed = new THREE.Mesh(
      new THREE.TorusGeometry(0.31, 0.022, 12, 36),
      new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        emissive: '#0284C7',
        emissiveIntensity: 0.9,
      })
    );
    buttonRingLed.rotation.x = Math.PI / 2;
    buttonRingLed.position.set(3.25, 0.695, 0);
    topGroup.add(buttonCollar, buttonCap, buttonRingLed);

    this.rootGroup.add(topGroup);
    this.registerComponent(
      'housing-top',
      topGroup,
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 2.55, 0),
      new THREE.Vector3(0.4, 0.45, 0),
      9.2
    );

    // 9. DISPOSABLE TEST STRIP (Removable & Replaceable, Y = [0.155, 0.225] cleanly inside slot)
    const stripGroup = new THREE.Group();
    const stripAssembledPos = new THREE.Vector3(-5.65, 0.19, 0);

    // Polymer/ceramic strip body (length 4.5, width 1.06, thickness 0.07)
    const stripBody = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 0.07, 1.06),
      new THREE.MeshPhysicalMaterial({
        color: '#F8FAFC',
        roughness: 0.32,
        clearcoat: 0.15,
      })
    );
    stripGroup.add(stripBody);

    // Top printed strip artwork (sample ring, capillary channel, reaction matrix, heat map, arrow)
    const stripTopFace = new THREE.Mesh(
      new THREE.PlaneGeometry(4.46, 1.02),
      new THREE.MeshStandardMaterial({
        map: this.stripTex.texture,
        roughness: 0.35,
      })
    );
    stripTopFace.rotation.x = -Math.PI / 2;
    stripTopFace.position.y = 0.039;
    stripGroup.add(stripTopFace);

    // Strip-side 3 Gold Electrical Contact Pads (at right/inner end of strip)
    for (const pz of [-0.28, 0, 0.28]) {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.016, 0.18), goldMat);
      pad.position.set(1.88, 0.036, pz);
      pad.userData.componentId = 'electrical-contacts';
      stripGroup.add(pad);
    }

    // Sub-region hitbox & visuals: Blood Sample Application Region (distal left tip: local x = -1.55)
    const sampleRegionMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.09, 28),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.01, depthWrite: false })
    );
    sampleRegionMesh.position.set(-1.53, 0.045, 0);
    sampleRegionMesh.userData.componentId = 'sample-region';
    stripGroup.add(sampleRegionMesh);

    this.sampleRingGlowMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.32, 32),
      new THREE.MeshBasicMaterial({
        color: '#DC2626',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      })
    );
    this.sampleRingGlowMesh.rotation.x = -Math.PI / 2;
    this.sampleRingGlowMesh.position.set(-1.53, 0.044, 0);
    this.sampleRingGlowMesh.userData.ignoreRaycast = true;
    stripGroup.add(this.sampleRingGlowMesh);

    // Realistic 3D translucent crimson blood droplet (appears during Stage 1)
    const dropGeo = new THREE.SphereGeometry(0.18, 28, 24);
    dropGeo.scale(1.0, 0.62, 1.0);
    this.bloodDropMesh = new THREE.Mesh(
      dropGeo,
      new THREE.MeshPhysicalMaterial({
        color: '#7F1D1D',
        roughness: 0.08,
        metalness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.94,
      })
    );
    this.bloodDropMesh.position.set(-1.53, 0.12, 0);
    this.bloodDropMesh.visible = false;
    this.bloodDropMesh.userData.componentId = 'sample-region';
    stripGroup.add(this.bloodDropMesh);

    // Sub-region hitbox & visuals: Enzymatic Reaction Region (middle zone: local x = +0.10, world x = -5.55 -> aligns on thermal shelf)
    const reactionRegionMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.86, 0.1, 0.72),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.01, depthWrite: false })
    );
    reactionRegionMesh.position.set(0.12, 0.045, 0);
    reactionRegionMesh.userData.componentId = 'reaction-region';
    stripGroup.add(reactionRegionMesh);

    // Restrained thermal halo over reaction region during Stage 2-5
    this.reactionGlowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.46, 32),
      new THREE.MeshBasicMaterial({
        color: '#EA580C',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      })
    );
    this.reactionGlowMesh.rotation.x = -Math.PI / 2;
    this.reactionGlowMesh.position.set(0.12, 0.044, 0);
    this.reactionGlowMesh.userData.ignoreRaycast = true;
    stripGroup.add(this.reactionGlowMesh);

    this.rootGroup.add(stripGroup);
    this.registerComponent(
      'disposable-strip',
      stripGroup,
      stripAssembledPos,
      new THREE.Vector3(-2.65, 0.25, 0),
      new THREE.Vector3(-5.8, 0.16, 0),
      5.2
    );

    // Register sub-regions on the strip for focused inspection
    this.componentEntries.set('sample-region', {
      id: 'sample-region',
      group: stripGroup,
      meshes: [sampleRegionMesh, this.bloodDropMesh],
      focusOffset: new THREE.Vector3(-7.18, 0.18, 0),
      focusDistance: 2.8,
    });
    this.componentEntries.set('reaction-region', {
      id: 'reaction-region',
      group: stripGroup,
      meshes: [reactionRegionMesh],
      focusOffset: new THREE.Vector3(-5.53, 0.18, 0),
      focusDistance: 3.1,
    });
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      this.pointerDownPos.set(e.clientX, e.clientY);
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y
      );
      if (dist > 5) return; // Ignore camera orbit drags

      const hit = this.raycastComponent(e);
      this.callbacks.onSelectComponent(hit);
    };

    const onPointerMove = (e: PointerEvent) => {
      const hit = this.raycastComponent(e);
      if (hit !== this.hoveredId) {
        this.hoveredId = hit;
        dom.style.cursor = hit ? 'pointer' : 'grab';
        this.callbacks.onHoverComponent?.(hit);
      }
    };

    const onResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || 1280;
      const h = this.container.clientHeight || 720;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointermove', onPointerMove);
    window.addEventListener('resize', onResize);

    // Store cleanup on instance
    this.cleanupEvents = () => {
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
    };
  }

  private cleanupEvents: () => void = () => {};

  private raycastComponent(e: PointerEvent): ComponentId | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    const intersects = this.raycaster.intersectObjects(this.rootGroup.children, true);
    for (const hit of intersects) {
      if (!hit.object.visible || hit.object.userData.ignoreRaycast) continue;
      // Walk up parents if hidden due to isolation
      let visible = true;
      let curr: THREE.Object3D | null = hit.object;
      while (curr) {
        if (!curr.visible) {
          visible = false;
          break;
        }
        curr = curr.parent;
      }
      if (!visible) continue;

      const compId = hit.object.userData.componentId as ComponentId | undefined;
      if (compId) return compId;
    }
    return null;
  }

  public setSelectedComponent(id: ComponentId | null): void {
    this.selectedId = id;
    this.updateSelectionHighlights();
  }

  public setIsolatedComponent(id: ComponentId | null): void {
    this.isolatedId = id;

    // Show/hide groups cleanly for focused engineering inspection
    for (const [entryId, entry] of this.componentEntries.entries()) {
      if (entryId === 'sample-region' || entryId === 'reaction-region') continue;

      if (!id) {
        entry.group.visible = entryId === 'disposable-strip' ? this.stripSlideFactor > 0.02 : true;
      } else {
        const isStripSub = id === 'sample-region' || id === 'reaction-region';
        if (isStripSub) {
          entry.group.visible = entryId === 'disposable-strip';
        } else {
          entry.group.visible = entryId === id;
        }
      }
    }

    if (id) {
      const entry = this.componentEntries.get(id);
      if (entry) {
        const explodeOffset =
          this.isExploded && id !== 'sample-region' && id !== 'reaction-region'
            ? this.getExplodeOffsetFor(id)
            : new THREE.Vector3();
        const target = entry.focusOffset.clone().add(explodeOffset);
        const dir = new THREE.Vector3(-0.45, 0.62, 0.85).normalize();
        this.animateCameraTo(
          target.clone().add(dir.multiplyScalar(entry.focusDistance)),
          target
        );
      }
    } else {
      this.resetView();
    }
  }

  private getExplodeOffsetFor(id: ComponentId): THREE.Vector3 {
    const entry = this.componentEntries.get(id);
    if (!entry) return new THREE.Vector3();
    const target = this.explodeTargets.find((t) => t.group === entry.group);
    if (!target) return new THREE.Vector3();
    return target.explodedPos.clone().sub(target.assembledPos);
  }

  public setExploded(exploded: boolean): void {
    this.isExploded = exploded;
    if (!this.isolatedId) {
      if (exploded) {
        this.animateCameraTo(new THREE.Vector3(-4.8, 5.6, 12.2), new THREE.Vector3(-0.7, 0.35, 0));
      } else {
        this.animateCameraTo(DEFAULT_CAM_POS, DEFAULT_TARGET);
      }
    }
  }

  public setAutoRotate(enabled: boolean): void {
    this.controls.autoRotate = enabled;
    this.controls.autoRotateSpeed = 1.6;
  }

  public zoom(factor: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const newLen = THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(newLen);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  public resetView(): void {
    this.animateCameraTo(
      this.isExploded ? new THREE.Vector3(-4.8, 5.6, 12.2) : DEFAULT_CAM_POS,
      this.isExploded ? new THREE.Vector3(-0.7, 0.35, 0) : DEFAULT_TARGET
    );
  }

  public setStripInserted(inserted: boolean): void {
    this.stripInserted = inserted;
    this.refreshOledTexture();
  }

  public updateSimulation(simActive: boolean, snapshot: SimulationSnapshot): void {
    this.simActive = simActive;
    this.snapshot = snapshot;
    this.refreshOledTexture();
    this.refreshStripTexture();
    this.updateSimulationVisuals();
  }

  private refreshOledTexture(): void {
    drawOledCanvas(this.oledTex.ctx, {
      stripInserted: this.stripInserted,
      simActive: this.simActive,
      snapshot: this.snapshot,
    });
    this.oledTex.texture.needsUpdate = true;
  }

  private refreshStripTexture(): void {
    const samplePresent = this.simActive && this.snapshot.dropletProgress > 0.15;
    drawStripCanvas(
      this.stripTex.ctx,
      this.simActive ? this.snapshot.wickProgress : 0,
      this.simActive ? this.snapshot.heatIntensity : 0,
      samplePresent
    );
    this.stripTex.texture.needsUpdate = true;
  }

  private updateSimulationVisuals(): void {
    const snap = this.snapshot;
    const active = this.simActive && snap.stage > 0;

    // Stage 1: Blood droplet appearance & settling on distal sample application region
    if (active && snap.dropletProgress > 0.02) {
      this.bloodDropMesh.visible = true;
      const s = THREE.MathUtils.lerp(0.2, 1.0, Math.min(1, snap.dropletProgress * 1.3));
      this.bloodDropMesh.scale.set(s, s * (1 - snap.wickProgress * 0.18), s);
      const dropY = THREE.MathUtils.lerp(0.55, 0.105, Math.min(1, snap.dropletProgress * 1.4));
      this.bloodDropMesh.position.y = dropY;
      (this.sampleRingGlowMesh.material as THREE.MeshBasicMaterial).opacity =
        snap.stage === 1 ? 0.55 + Math.sin(performance.now() * 0.008) * 0.2 : 0.15;
    } else {
      this.bloodDropMesh.visible = false;
      (this.sampleRingGlowMesh.material as THREE.MeshBasicMaterial).opacity = 0;
    }

    // Stage 2: Subtle orange/red thermal heat map glow at enzymatic reaction region
    (this.reactionGlowMesh.material as THREE.MeshBasicMaterial).opacity = active
      ? snap.heatIntensity * 0.36
      : 0;

    // Stage 3: Temperature Sensor highlight pulse
    (this.lm35GlowMesh.material as THREE.MeshBasicMaterial).opacity =
      active && snap.stage >= 3 ? (snap.stage === 3 ? 0.72 : 0.32) : 0;

    // Stage 4: Microcontroller processing highlight
    (this.c3GlowMesh.material as THREE.MeshBasicMaterial).opacity =
      active && snap.stage === 4 ? 0.28 : 0;

    // Signal flow pulses (Temperature Sensor -> Microcontroller -> OLED)
    if (active && snap.stage >= 3) {
      this.pulseLm35ToC3.visible = true;
      const p1 = this.traceLm35Curve.getPointAt(snap.dataPulsePhase);
      this.pulseLm35ToC3.position.copy(p1);

      if (snap.stage >= 4) {
        this.pulseC3ToOled.visible = true;
        const p2 = this.traceOledCurve.getPointAt((snap.dataPulsePhase + 0.35) % 1);
        this.pulseC3ToOled.position.copy(p2);
      } else {
        this.pulseC3ToOled.visible = false;
      }
    } else {
      this.pulseLm35ToC3.visible = false;
      this.pulseC3ToOled.visible = false;
    }
  }

  private updateSelectionHighlights(): void {
    // Restore original materials first
    for (const [mesh, orig] of this.originalMaterials.entries()) {
      mesh.material = orig;
    }

    // Apply clean navy selection highlight to selected component (and stage highlights if none selected)
    const activeTarget = this.selectedId;
    if (!activeTarget) return;

    const entry = this.componentEntries.get(activeTarget);
    if (!entry) return;

    for (const mesh of entry.meshes) {
      if (mesh.userData.ignoreRaycast) continue;
      const orig = this.originalMaterials.get(mesh);
      if (orig instanceof THREE.MeshStandardMaterial || orig instanceof THREE.MeshPhysicalMaterial) {
        const cloned = orig.clone();
        cloned.emissive = new THREE.Color('#1D4ED8');
        cloned.emissiveIntensity = 0.38;
        mesh.material = cloned;
      }
    }
  }

  private animateCameraTo(pos: THREE.Vector3, look: THREE.Vector3): void {
    this.camTargetPos.copy(pos);
    this.camTargetLook.copy(look);
    this.camAnimActive = true;
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    // Smooth Exploded View interpolation
    const targetExplode = this.isExploded ? 1 : 0;
    this.explodeFactor += (targetExplode - this.explodeFactor) * 0.1;

    // Smooth Strip insertion / removal interpolation
    const targetStrip = this.stripInserted ? 1 : 0;
    this.stripSlideFactor += (targetStrip - this.stripSlideFactor) * 0.12;

    const stripEntry = this.componentEntries.get('disposable-strip');
    for (const item of this.explodeTargets) {
      const pos = item.assembledPos.clone().lerp(item.explodedPos, this.explodeFactor);
      if (stripEntry && item.group === stripEntry.group) {
        // Slide strip out along -X when removed
        const ejectOffset = (1 - this.stripSlideFactor) * -3.6;
        pos.x += ejectOffset;
        if (!this.isolatedId) {
          item.group.visible = this.stripSlideFactor > 0.05;
        }
      }
      item.group.position.copy(pos);
    }

    if (this.simActive) {
      this.updateSimulationVisuals();
    }

    // Smooth camera transition
    if (this.camAnimActive) {
      this.camera.position.lerp(this.camTargetPos, 0.1);
      this.controls.target.lerp(this.camTargetLook, 0.1);
      if (
        this.camera.position.distanceTo(this.camTargetPos) < 0.03 &&
        this.controls.target.distanceTo(this.camTargetLook) < 0.03
      ) {
        this.camAnimActive = false;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.cleanupEvents();
    this.controls.dispose();
    this.envRT.dispose();
    this.pmremGenerator.dispose();
    this.oledTex.texture.dispose();
    this.stripTex.texture.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

/**
 * Creates a rounded capsule / stadium extrusion along Z (which rotates to Y).
 */
function createCapsuleExtrude(
  halfStraightLen: number,
  radius: number,
  depth: number,
  bevelSize: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-halfStraightLen, -radius);
  shape.lineTo(halfStraightLen, -radius);
  shape.absarc(halfStraightLen, 0, radius, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-halfStraightLen, radius);
  shape.absarc(-halfStraightLen, 0, radius, Math.PI / 2, (Math.PI * 3) / 2, false);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 5,
    curveSegments: 32,
  });
  geo.center();
  return geo;
}

/**
 * Creates the upper capsule shell with a clean rectangular OLED aperture cutout.
 */
function createTopShellWithCutout(
  halfStraightLen: number,
  radius: number,
  depth: number,
  bevelSize: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-halfStraightLen, -radius);
  shape.lineTo(halfStraightLen, -radius);
  shape.absarc(halfStraightLen, 0, radius, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-halfStraightLen, radius);
  shape.absarc(-halfStraightLen, 0, radius, Math.PI / 2, (Math.PI * 3) / 2, false);

  // Rectangular OLED window hole centered around x = +0.42
  const hole = new THREE.Path();
  const hx0 = -1.12;
  const hx1 = 1.96;
  const hy0 = -0.72;
  const hy1 = 0.72;
  hole.moveTo(hx0, hy0);
  hole.lineTo(hx0, hy1);
  hole.lineTo(hx1, hy1);
  hole.lineTo(hx1, hy0);
  hole.closePath();
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 5,
    curveSegments: 32,
  });
  // Center Z only via manual offset so X alignment stays exact with OLED at +0.42
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/**
 * Creates the deep-navy lower capsule shell with a front-left strip insertion U-slot.
 */
function createBottomShellWithSlot(
  halfStraightLen: number,
  radius: number,
  depth: number,
  bevelSize: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const slotHalfW = 0.66;
  const slotBackX = -3.4;

  // Trace outer capsule starting just below the front-left strip port
  shape.moveTo(-halfStraightLen - radius * 0.92, -slotHalfW);
  shape.lineTo(slotBackX, -slotHalfW);
  shape.lineTo(slotBackX, slotHalfW);
  shape.lineTo(-halfStraightLen - radius * 0.92, slotHalfW);

  // Continue along the top-left arc -> straight top -> right semicircle -> straight bottom -> bottom-left arc
  const startAngle = Math.PI - Math.asin(slotHalfW / radius);
  shape.absarc(-halfStraightLen, 0, radius, startAngle, Math.PI / 2, true);
  shape.lineTo(halfStraightLen, radius);
  shape.absarc(halfStraightLen, 0, radius, Math.PI / 2, -Math.PI / 2, true);
  shape.lineTo(-halfStraightLen, -radius);
  const endAngle = Math.PI + Math.asin(slotHalfW / radius);
  shape.absarc(-halfStraightLen, 0, radius, (Math.PI * 3) / 2, endAngle, true);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 4,
    curveSegments: 32,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}
