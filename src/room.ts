import {
  BoxGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, DirectionalLight,
  Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera,
  PlaneGeometry, PointLight, RepeatWrapping, Scene, SRGBColorSpace, TubeGeometry,
  Vector3, WebGLRenderer, type Material, type Object3D, type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { evidence } from './story.ts';
import './room.css';

type Prop = 'phone' | 'proof' | 'waiver' | 'routing' | 'assignment' | 'test' | 'ledger' | 'seal';

type RoomState = {
  revision: number;
  test: 'Run' | 'Cancel';
  assignment: 'Chamber' | 'Annex';
  headline: string;
  connected: boolean;
  ending: 'Hold' | 'Release' | null;
};

const stageWidth = 10.2;
const stageHeight = stageWidth / 1.72;
const initial: RoomState = {
  revision: 0, test: 'Run', assignment: 'Chamber', headline: 'Chamber incident',
  connected: false, ending: null,
};

const stations: Record<Prop, { label: string; anchor: [number, number, number]; span: number; depth: number }> = {
  phone: { label: 'Telephone', anchor: [-3.15, .42, .09], span: 1.58, depth: 1.09 },
  proof: { label: 'Tomorrow’s proof', anchor: [1.94, .5, .45], span: 1.73, depth: .88 },
  waiver: { label: 'Signed waiver', anchor: [-1.89, .17, -.94], span: 1.09, depth: .66 },
  routing: { label: 'Routing diagram', anchor: [-.62, .15, -1.01], span: 1.01, depth: .63 },
  assignment: { label: 'Daniel’s assignment', anchor: [-.04, .29, .95], span: 1.38, depth: .66 },
  test: { label: 'Test authorisation', anchor: [-1.58, .29, .87], span: 1.38, depth: .67 },
  ledger: { label: 'Comparison ledger', anchor: [3.43, .11, -.05], span: 1.04, depth: .83 },
  seal: { label: 'Seal the shift', anchor: [3.49, .22, 1.42], span: 1.0, depth: .6 },
};

function surface(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const drawing = canvas.getContext('2d');
  if (!drawing) throw new Error('Canvas drawing is unavailable');
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return { canvas, drawing, texture };
}

function ink(context: CanvasRenderingContext2D, text: string, x: number, y: number, size: number,
  color = '#24251e', weight = 600, mono = false) {
  context.font = `${weight} ${size}px ${mono ? 'Consolas, monospace' : 'Arial, sans-serif'}`;
  context.fillStyle = color;
  context.fillText(text, x, y);
}

function wornMaterial(kind: 'wall' | 'laminate') {
  const { drawing, texture } = surface(512, 512);
  const wall = kind === 'wall';
  let seed = wall ? 719 : 223;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  drawing.fillStyle = wall ? '#6a6d64' : '#86745e';
  drawing.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12500; i++) {
    const shade = random() > .54 ? '13,14,11' : '250,235,209';
    drawing.fillStyle = `rgba(${shade},${random() * (wall ? .17 : .11)})`;
    drawing.fillRect(random() * 512, random() * 512, wall ? 1.4 : 6 + random() * 28, .6 + random());
  }
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(wall ? 2 : 1.5, wall ? 1.5 : 1);
  return texture;
}

function createRoom(scene: Scene) {
  const scenery = new Group();
  scene.add(scenery);
  const standard = (color: string, roughness = .68, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
  const material = {
    desk: new MeshStandardMaterial({ map: wornMaterial('laminate'), roughness: .75 }),
    edge: standard('#3a2c21', .65),
    wall: new MeshStandardMaterial({ map: wornMaterial('wall'), roughness: .94 }),
    dark: standard('#242926', .62),
    rubber: standard('#171c1a', .72),
    iron: standard('#505349', .48, .19),
    brushed: standard('#84867a', .45, .24),
    olive: standard('#6b7156', .62),
    cream: standard('#bdae87', .6),
    paper: standard('#e7d8af', .92),
    rust: standard('#954839', .59),
    contact: new MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: .58 }),
  };

  const { drawing: shade, texture: shadowTexture } = surface(96, 96);
  const falloff = shade.createRadialGradient(48, 48, 8, 48, 48, 48);
  falloff.addColorStop(0, '#0b0e0a');
  falloff.addColorStop(1, 'rgba(11,14,10,0)');
  shade.fillStyle = falloff;
  shade.fillRect(0, 0, 96, 96);
  material.contact.map = shadowTexture;

  function box(w: number, h: number, d: number, x: number, y: number, z: number, mat: Material,
    parent: Object3D = scenery, radius = 0) {
    const geometry = radius ? new RoundedBoxGeometry(w, h, d, 2, radius) : new BoxGeometry(w, h, d);
    const mesh = new Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  function disk(radius: number, depth: number, x: number, y: number, z: number, mat: Material,
    parent: Object3D = scenery, top = radius) {
    const mesh = new Mesh(new CylinderGeometry(top, radius, depth, 20), mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  function plane(w: number, h: number, x: number, y: number, z: number, mat: Material,
    parent: Object3D = scenery, tilt = 0) {
    const mesh = new Mesh(new PlaneGeometry(w, h), mat);
    mesh.rotation.x = tilt;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }

  function prop(x: number, y: number, z: number, angle = 0, parent: Object3D = scenery) {
    const group = new Group();
    group.position.set(x, y, z);
    group.rotation.y = angle;
    parent.add(group);
    return group;
  }

  function plate(w: number, h: number, x: number, y: number, z: number, title: string,
    parent: Object3D = scenery, tilt = -Math.PI / 2, light = false) {
    const { drawing, texture } = surface(512, 112);
    drawing.fillStyle = light ? '#c0b495' : '#373c33';
    drawing.fillRect(0, 0, 512, 112);
    drawing.strokeStyle = light ? '#595644' : '#85846b';
    drawing.lineWidth = 2;
    drawing.strokeRect(6, 6, 500, 100);
    drawing.font = '700 52px Arial, sans-serif';
    drawing.textAlign = 'center';
    drawing.textBaseline = 'middle';
    drawing.fillStyle = light ? '#2e3027' : '#ddd4b6';
    drawing.fillText(title, 256, 58, 466);
    return plane(w, h, x, y, z,
      new MeshBasicMaterial({ map: texture, color: light ? '#ded4b9' : '#c7c2a9' }), parent, tilt);
  }

  const floor = standard('#282b25', .88);
  box(18, .20, 18, 0, -1.68, 1, floor);
  box(15, 6.5, .18, 0, 1.7, -2.93, material.wall);
  box(.17, 6.5, 7.9, -5.30, 1.7, .96, material.wall);
  box(15, .13, .13, 0, -.61, -2.80, material.iron);
  box(15, .055, .047, 0, 1.23, -2.79, material.dark);
  for (const x of [-4.17, .13, 4.61]) {
    box(.02, 4.9, .045, x, 1.5, -2.79, material.iron);
    for (const y of [.78, 1.67, 2.62]) disk(.027, .025, x + .075, y, -2.74, material.dark).rotation.x = Math.PI / 2;
  }

  const sign = prop(-.03, 1.88, -2.785);
  box(2.22, .51, .028, 0, 0, 0, material.dark, sign);
  plate(2.13, .43, 0, 0, .019, 'BRACKEN RELAY', sign, 0);

  const clock = prop(2.18, 2.08, -2.70);
  disk(.418, .16, 0, 0, 0, material.dark, clock).rotation.x = Math.PI / 2;
  disk(.376, .17, 0, 0, .037, material.iron, clock).rotation.x = Math.PI / 2;
  const { drawing: clockFace, texture: clockTexture } = surface(256, 256);
  clockFace.fillStyle = '#c8bf9e';
  clockFace.beginPath(); clockFace.arc(128, 128, 124, 0, Math.PI * 2); clockFace.fill();
  clockFace.strokeStyle = '#30322a';
  for (let point = 0; point < 60; point++) {
    const angle = point * Math.PI / 30;
    const inside = point % 5 === 0 ? 95 : 107;
    clockFace.lineWidth = point % 5 === 0 ? 3 : 1;
    clockFace.beginPath();
    clockFace.moveTo(128 + Math.sin(angle) * inside, 128 - Math.cos(angle) * inside);
    clockFace.lineTo(128 + Math.sin(angle) * 116, 128 - Math.cos(angle) * 116);
    clockFace.stroke();
  }
  for (const [length, angle, width] of [[85, Math.PI / 3, 4], [61, 55 * Math.PI / 36, 7]]) {
    clockFace.lineWidth = width;
    clockFace.beginPath(); clockFace.moveTo(128, 128);
    clockFace.lineTo(128 + Math.sin(angle) * length, 128 - Math.cos(angle) * length);
    clockFace.stroke();
  }
  clockFace.fillStyle = '#3e4035';
  clockFace.beginPath(); clockFace.arc(128, 128, 5, 0, Math.PI * 2); clockFace.fill();
  plane(.72, .72, 0, 0, .126, new MeshBasicMaterial({ map: clockTexture, alphaTest: .5 }), clock);

  const wallRack = prop(-2.64, 1.1, -2.65);
  box(1.7, .86, .23, 0, 0, 0, material.dark, wallRack, .04);
  box(1.56, .74, .035, 0, 0, .13, material.iron, wallRack);
  plate(.51, .12, -.47, .23, .155, 'LINE CHECK', wallRack, 0);
  for (let vent = 0; vent < 5; vent++) box(.54, .028, .012, .39, .21 - vent * .083, .151, material.rubber, wallRack);
  for (const x of [-.52, -.27, -.02]) {
    disk(.073, .055, x, -.12, .165, material.dark, wallRack).rotation.x = Math.PI / 2;
    disk(.027, .028, x, -.12, .207, material.brushed, wallRack).rotation.x = Math.PI / 2;
  }

  box(8.95, .23, 3.88, 0, -.132, -.05, material.edge, scenery, .055);
  box(8.91, .076, 3.84, 0, -.035, -.05, material.desk, scenery, .028);
  box(8.9, .19, .16, 0, -.175, 1.85, material.edge, scenery, .028);
  for (const x of [-3.96, 3.94]) {
    box(.23, 1.4, 2.63, x, -.87, -.31, material.iron);
    box(.42, .064, 3.14, x, -1.56, -.31, material.rubber, scenery, .03);
  }
  box(5.35, .68, .17, 0, -.62, .53, material.dark);
  for (const [x, z, w, d] of [
    [-3.15, .28, 2.32, 1.87], [-1.58, .88, 1.66, 1.26], [-.04, .95, 1.66, 1.26],
    [2.13, .11, 2.18, 2.5], [3.48, .37, 1.42, 1.17], [-4.02, -.96, 1.35, 1.28],
  ]) plane(w, d, x, .016, z, material.contact, scenery, -Math.PI / 2);

  const lamp = prop(-4.02, .03, -1.15);
  disk(.34, .09, 0, .04, 0, material.dark, lamp);
  disk(.06, 1.43, 0, .75, 0, material.iron, lamp);
  const lampArm = box(.72, .074, .08, .32, 1.42, .09, material.iron, lamp, .02);
  lampArm.rotation.z = -.2;
  const shadePivot = prop(.72, 1.28, .10, 0, lamp);
  shadePivot.rotation.z = .32;
  disk(.31, .25, 0, 0, 0, material.dark, shadePivot, .13);
  disk(.251, .02, 0, -.133, 0,
    new MeshBasicMaterial({ color: '#ffdaa0' }), shadePivot);
  const deskLight = new PointLight('#ffcb8e', 19, 8, 2);
  deskLight.position.set(-3.28, 1.29, -.92);
  scene.add(deskLight);

  const phone = prop(-3.14, .025, .15, .18);
  box(1.64, .253, 1.29, 0, .16, 0, material.rubber, phone, .093);
  box(1.56, .14, 1.18, 0, .30, -.04, material.dark, phone, .068);
  box(1.31, .22, .31, 0, .48, -.36, material.rubber, phone, .095);
  for (const x of [-.53, .53]) {
    box(.35, .22, .43, x, .48, -.30, material.dark, phone, .079);
    box(.25, .077, .34, x, .56, -.30, material.rubber, phone, .035);
  }
  plate(.5, .16, .37, .383, .40, 'LINE', phone);
  const lineMaterial = new MeshBasicMaterial({ color: '#493a2a' });
  disk(.065, .027, .36, .386, .22, material.rubber, phone);
  const line = disk(.047, .037, .36, .404, .22, lineMaterial, phone);
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      box(.125, .047, .109, -.46 + column * .178, .387, .02 + row * .142, material.cream, phone, .014);
    }
  }
  const coilPoints = Array.from({ length: 101 }, (_, index) => {
    const t = index / 100;
    const angle = t * Math.PI * 18;
    return new Vector3(-3.83 - Math.sin(t * Math.PI) * .47 + Math.cos(angle) * .041,
      .075 + Math.sin(angle) * .042 + (1 - t) ** 9 * .18, -.08 + t * 1.02);
  });
  const cord = new Mesh(new TubeGeometry(new CatmullRomCurve3(coilPoints), 140, .017, 6, false), material.rubber);
  scenery.add(cord);

  for (const [i, title] of ['SIGNED WAIVER', 'PULSE ROUTING'].entries()) {
    const clipboard = prop(-1.9 + i * 1.27, .03, -.96 - i * .09, i ? -.12 : .12);
    box(1.0, .055, 1.16, 0, 0, 0, i ? material.dark : material.edge, clipboard, .026);
    box(.89, .014, 1.01, .014, .035, .02, material.paper, clipboard);
    box(.43, .067, .15, 0, .061, -.46, material.brushed, clipboard, .019);
    const { drawing, texture } = surface(420, 482);
    drawing.fillStyle = i ? '#afad92' : '#ded2b0';
    drawing.fillRect(0, 0, 420, 482);
    ink(drawing, title, 28, 100, 30);
    if (i) {
      drawing.strokeStyle = '#484a3e';
      drawing.lineWidth = 4;
      drawing.strokeRect(28, 171, 134, 101);
      drawing.strokeRect(234, 168, 152, 59);
      drawing.strokeRect(234, 264, 152, 59);
      drawing.beginPath(); drawing.moveTo(163, 207); drawing.lineTo(234, 207); drawing.stroke();
      ink(drawing, 'TEST', 48, 231, 24);
      ink(drawing, 'CHAMBER', 242, 206, 23);
      ink(drawing, 'ANNEX', 248, 301, 23);
    } else {
      drawing.fillStyle = '#857a64';
      for (let line = 0; line < 8; line++) drawing.fillRect(28, 137 + line * 27, line % 3 === 2 ? 265 : 340, 3);
      drawing.strokeStyle = '#4e5547';
      drawing.lineWidth = 5;
      drawing.beginPath(); drawing.moveTo(34, 402);
      drawing.bezierCurveTo(92, 330, 117, 445, 144, 375);
      drawing.bezierCurveTo(162, 334, 163, 410, 228, 381); drawing.stroke();
    }
    plane(.875, .988, .014, .044, .02, new MeshBasicMaterial({ map: texture, color: '#d3c6a9' }), clipboard, -Math.PI / 2);
  }

  function selector(x: number, z: number, title: string) {
    const housing = prop(x, .027, z);
    box(1.40, .21, 1.02, 0, .13, 0, material.dark, housing, .045);
    box(1.33, .072, .95, 0, .236, -.006, material.iron, housing, .027);
    plate(1.18, .174, 0, .274, -.338, title, housing);
    for (const side of [-1, 1]) {
      for (const front of [-1, 1]) disk(.032, .016, side * .597, .277, front * .39, material.brushed, housing);
      box(.112, .109, .47, side * .236, .316, .015, material.dark, housing, .035);
    }
    box(.38, .022, .32, 0, .281, .02, material.rubber, housing, .027);
    const lever = prop(0, .327, .015, 0, scene);
    lever.position.set(x, .355, z + .015);
    box(.079, .26, .081, 0, .126, 0, material.brushed, lever, .018);
    box(.21, .1, .18, 0, .265, 0, material.cream, lever, .043);
    const readout = surface(408, 104);
    plane(.94, .206, 0, .278, .317,
      new MeshBasicMaterial({ map: readout.texture }), housing, -Math.PI / 2);
    return { lever, ...readout };
  }

  const test = selector(-1.58, .86, 'TEST AUTHORISATION');
  const assignment = selector(-.04, .95, 'DANIEL · DUTY POST');

  const printer = prop(1.95, .035, -.34, -.06);
  box(1.94, .32, 1.26, 0, .175, 0, material.dark, printer, .056);
  box(1.84, .26, 1.07, 0, .405, -.11, material.olive, printer, .064);
  box(1.94, .09, .26, 0, .387, .51, material.rubber, printer, .027);
  plate(1.15, .24, -.13, .542, -.18, 'TOMORROW’S PROOF', printer, -Math.PI / 2, true);
  for (let groove = 0; groove < 4; groove++) {
    box(.20, .014, .027, .697, .54, -.29 + groove * .083, material.rubber, printer);
  }
  box(1.84, .075, 1.11, 0, .246, 1.039, material.iron, printer, .025);
  for (const x of [-.882, .882]) box(.064, .126, 1.12, x, .303, 1.041, material.dark, printer, .021);
  const slip = surface(768, 530);
  const slipPivot = prop(1.95, .414, .615, -.06, scene);
  const slipAngle = -Math.PI / 2 + .15;
  plane(1.70, 1.11, 0, .012, 0, material.paper, slipPivot, slipAngle);
  plane(1.68, 1.095, 0, .016, .001,
    new MeshBasicMaterial({ map: slip.texture, color: '#f0e4ca' }), slipPivot, slipAngle);

  const ledger = prop(3.53, .036, -.05, -.24);
  box(.93, .085, 1.16, 0, .041, 0, material.paper, ledger, .013);
  box(.97, .042, 1.20, -.015, .099, .015, material.olive, ledger, .02);
  box(.123, .126, 1.216, -.451, .056, .015, material.edge, ledger, .02);
  plate(.67, .22, .036, .124, -.205, 'PROOF LEDGER', ledger, -Math.PI / 2, true);
  for (let line = 0; line < 3; line++) {
    box(.69, .006, .009, .027, .119, .056 + line * .095, material.iron, ledger);
  }

  const seal = prop(3.46, .035, 1.365, -.1);
  box(.99, .23, .72, 0, .126, 0, material.dark, seal, .033);
  box(.91, .06, .63, 0, .236, 0, material.rust, seal, .029);
  plate(.74, .138, 0, .269, .188, 'SEAL SHIFT', seal);
  for (const x of [-.297, .297]) box(.084, .177, .39, x, .326, -.065, material.rubber, seal, .018);
  const sealKey = prop(3.46, .335, 1.313, -.1, scene);
  box(.38, .085, .24, 0, 0, 0, material.brushed, sealKey, .04);

  // Bake the stationary room by material so engraving and props don't each cost a draw call.
  scenery.updateMatrixWorld(true);
  const batches = new Map<Material, Mesh[]>();
  scenery.traverse((object) => {
    if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
    const batch = batches.get(object.material) ?? [];
    batch.push(object);
    batches.set(object.material, batch);
  });
  for (const [mat, batch] of batches) {
    if (batch.length < 2 || mat.transparent || batch.includes(line)) continue;
    const parts = batch.map((mesh) => {
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      return geometry.applyMatrix4(mesh.matrixWorld);
    });
    const merged = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    if (!merged) continue;
    scenery.add(new Mesh(merged, mat));
    for (const mesh of batch) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
  }

  function paintReadout(target: ReturnType<typeof selector>, value: string) {
    target.drawing.fillStyle = '#202922';
    target.drawing.fillRect(0, 0, 408, 104);
    target.drawing.strokeStyle = '#566452';
    target.drawing.strokeRect(5, 5, 398, 94);
    ink(target.drawing, value.toLocaleUpperCase('en-GB'), 24, 73, 54, '#c9d0ad', 600, true);
    target.texture.needsUpdate = true;
  }

  function repaint(state: RoomState) {
    const context = slip.drawing;
    context.fillStyle = '#e6daba';
    context.fillRect(0, 0, 768, 530);
    context.fillStyle = '#c5b998';
    context.fillRect(0, 518, 768, 12);
    context.fillRect(36, 123, 696, 3);
    if (state.headline) {
      ink(context, state.ending === 'Release' ? 'INDEPENDENT INQUIRY' : 'BRACKEN RELAY · TOMORROW',
        40, 100, 35, '#525546', 600, true);
      ink(context, state.ending === 'Release' ? 'Proof received' : state.headline, 37, 232, 78);
      ink(context, state.ending === 'Release' ? 'Future line cut' : `Duty post: ${state.assignment}`,
        43, 318, 45);
      ink(context, `${evidence.projectionDate} · REV ${String(state.revision).padStart(2, '0')}`, 43, 439,
        35, '#525546', 600, true);
    }
    slip.texture.needsUpdate = true;
    paintReadout(test, state.test);
    paintReadout(assignment, state.assignment);
    test.lever.rotation.z = state.test === 'Run' ? .33 : -.33;
    assignment.lever.rotation.z = state.assignment === 'Chamber' ? .33 : -.33;
    lineMaterial.color.set(state.connected ? '#d3b276' : '#493a2a');
    sealKey.position.y = state.ending ? .296 : .335;
  }

  return { repaint, slipPivot };
}

export function mountRoom(container: HTMLElement, onInspect: (id: Prop) => void) {
  const visual = document.createElement('div');
  visual.className = 'relay-room';
  visual.setAttribute('aria-hidden', 'true');
  const still = document.createElement('div');
  still.className = 'relay-room__still';
  const paper = document.createElement('div');
  paper.className = 'relay-room__flat-paper';
  const flatDate = document.createElement('span');
  const flatHeadline = document.createElement('strong');
  const flatRevision = document.createElement('span');
  flatDate.textContent = evidence.projectionDate;
  paper.append(flatDate, flatHeadline, flatRevision);
  const flatTest = document.createElement('span');
  const flatAssignment = document.createElement('span');
  const flatLine = document.createElement('i');
  flatTest.className = 'relay-room__flat-status';
  flatAssignment.className = 'relay-room__flat-status';
  flatLine.className = 'relay-room__flat-line';
  visual.append(still, paper, flatTest, flatAssignment, flatLine);
  container.append(visual);

  const targets = new Map<Prop, HTMLElement>();
  for (const prop of Object.keys(stations) as Prop[]) {
    const target = document.createElement('div');
    target.className = 'relay-room__target';
    target.dataset.station = prop;
    const hint = document.createElement('span');
    hint.textContent = stations[prop].label;
    target.append(hint);
    target.addEventListener('click', () => onInspect(prop));
    visual.append(target);
    targets.set(prop, target);
  }

  const scene = new Scene();
  const camera = new OrthographicCamera();
  camera.position.set(2.28, 6.18, 10.6);
  camera.lookAt(0, .53, -.32);
  camera.near = .1;
  camera.far = 60;
  camera.updateMatrixWorld();
  const sky = new HemisphereLight('#b6c3b6', '#76715c', 1.39);
  const key = new DirectionalLight('#fbe2b2', 1.39);
  key.position.set(-3.8, 5.8, 2.6);
  const fill = new DirectionalLight('#b6cbb8', .63);
  fill.position.set(4.5, 2.5, -1.75);
  scene.add(sky, key, fill);

  let state = initial;
  let renderer: WebGLRenderer | undefined;
  let model: ReturnType<typeof createRoom> | undefined;
  let unableToRender = false;
  let requestedFlat = false;
  let frame = 0;
  let changedAt = 0;
  let revised = false;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  function setFlatPresentation() {
    const flat = requestedFlat || unableToRender;
    visual.classList.toggle('relay-room--flat', flat);
    if (renderer) renderer.domElement.hidden = flat;
    if (flat) {
      cancelAnimationFrame(frame);
      frame = 0;
      changedAt = 0;
    }
    return flat;
  }

  function project(anchor: [number, number, number]) {
    const ndc = new Vector3(...anchor).project(camera);
    return [(ndc.x + 1) * 50, (1 - ndc.y) * 50] as const;
  }

  function place(element: HTMLElement, anchor: [number, number, number]) {
    const [left, top] = project(anchor);
    element.style.left = `${left}%`;
    element.style.top = `${top}%`;
  }

  function draw(now = performance.now()) {
    frame = 0;
    if (!renderer || !model || requestedFlat || unableToRender) return;
    const age = reduced.matches || !changedAt ? 1 : Math.min(1, (now - changedAt) / 360);
    model.slipPivot.position.z = .615 - .39 * (1 - age) ** 3;
    model.slipPivot.position.y = .414 + .034 * Math.sin(Math.PI * age);
    renderer.render(scene, camera);
    if (age < 1) frame = requestAnimationFrame(draw);
    else changedAt = 0;
  }

  function resize() {
    const width = visual.clientWidth;
    const height = visual.clientHeight;
    if (!width || !height) return;
    const ratio = width / height;
    const viewWidth = Math.max(stageWidth, stageHeight * ratio);
    const viewHeight = viewWidth / ratio;
    camera.left = -viewWidth / 2;
    camera.right = viewWidth / 2;
    camera.top = viewHeight / 2;
    camera.bottom = -viewHeight / 2;
    camera.updateProjectionMatrix();
    for (const [id, target] of targets) {
      const station = stations[id];
      place(target, station.anchor);
      target.style.width = `${Math.max(32, station.span * width / viewWidth)}px`;
      target.style.height = `${Math.max(27, station.depth * height / viewHeight)}px`;
    }
    place(paper, [1.94, .436, .62]);
    paper.style.width = `${1.56 * width / viewWidth}px`;
    paper.style.height = `${.79 * height / viewHeight}px`;
    place(flatTest, [-1.58, .30, 1.185]);
    place(flatAssignment, [-.04, .30, 1.269]);
    place(flatLine, [-2.748, .46, .302]);
    still.style.width = `${stageWidth / viewWidth * 100}%`;
    still.style.height = `${stageHeight / viewHeight * 100}%`;
    renderer?.setSize(width, height, false);
    if (frame === 0) draw();
  }

  function refresh() {
    model?.repaint(state);
    flatHeadline.textContent = state.ending === 'Release' ? 'Proof received' : state.headline;
    flatRevision.textContent = state.ending === 'Release'
      ? 'Future line cut' : `Rev ${String(state.revision).padStart(2, '0')} · ${state.assignment}`;
    flatTest.textContent = state.test;
    flatAssignment.textContent = state.assignment;
    flatLine.classList.toggle('relay-room__flat-line--active', state.connected);
    if (frame === 0) draw();
  }

  function contextLost(event: Event) {
    event.preventDefault();
    unableToRender = true;
    setFlatPresentation();
  }

  function contextRestored() {
    unableToRender = false;
    setFlatPresentation();
    refresh();
  }

  function mirrorFocus(event: FocusEvent) {
    const focused = (event.target instanceof HTMLElement) ? event.target.closest<HTMLElement>('[data-room-focus]') : null;
    for (const [id, target] of targets) target.classList.toggle('relay-room__target--focused', id === focused?.dataset.roomFocus);
  }

  try {
    renderer = new WebGLRenderer({ alpha: false, antialias: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    renderer.setClearColor('#1a201a');
    renderer.domElement.className = 'relay-room__canvas';
    renderer.domElement.addEventListener('webglcontextlost', contextLost);
    renderer.domElement.addEventListener('webglcontextrestored', contextRestored);
    visual.prepend(renderer.domElement);
    model = createRoom(scene);
  } catch {
    unableToRender = true;
  }

  const sizeWatcher = new ResizeObserver(resize);
  sizeWatcher.observe(visual);
  document.addEventListener('focusin', mirrorFocus);
  setFlatPresentation();
  refresh();
  resize();

  return {
    update(next: RoomState) {
      if (revised && next.revision === state.revision && next.test === state.test &&
        next.assignment === state.assignment && next.headline === state.headline &&
        next.ending === state.ending && next.connected === state.connected) return;
      if (revised && next.revision === state.revision + 1 && next.headline && !reduced.matches) {
        if (requestedFlat || unableToRender) {
          paper.classList.remove('relay-room__flat-paper--fresh');
          void paper.offsetWidth;
          paper.classList.add('relay-room__flat-paper--fresh');
        } else {
          changedAt = performance.now();
        }
      }
      revised = true;
      state = next;
      refresh();
    },
    setFlat(flat: boolean) {
      requestedFlat = flat;
      paper.classList.remove('relay-room__flat-paper--fresh');
      if (!setFlatPresentation()) draw();
    },
    dispose() {
      sizeWatcher.disconnect();
      document.removeEventListener('focusin', mirrorFocus);
      cancelAnimationFrame(frame);
      const materials = new Set<Material>();
      const textures = new Set<Texture>();
      scene.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        for (const mat of (Array.isArray(object.material) ? object.material : [object.material]) as Material[]) {
          materials.add(mat);
          if ('map' in mat && mat.map) textures.add(mat.map as Texture);
        }
      });
      for (const texture of textures) texture.dispose();
      for (const mat of materials) mat.dispose();
      renderer?.domElement.removeEventListener('webglcontextlost', contextLost);
      renderer?.domElement.removeEventListener('webglcontextrestored', contextRestored);
      renderer?.dispose();
      visual.remove();
    },
  };
}
