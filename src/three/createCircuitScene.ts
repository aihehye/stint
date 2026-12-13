import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sampleCircuitAtS } from '../data/silverstoneCircuit';
import type { CircuitDefinition } from '../types/f1';

export function trackFrame(circuit: CircuitDefinition, s: number) {
  const point = sampleCircuitAtS(circuit, s);
  const before = sampleCircuitAtS(circuit, s - 0.0005);
  const after = sampleCircuitAtS(circuit, s + 0.0005);
  const dx = after.x - before.x;
  const dz = after.z - before.z;
  const length = Math.hypot(dx, dz) || 1;
  const rightX = -dz / length;
  const rightZ = dx / length;
  const heading = Math.atan2(dx, dz);
  return {
    heading,
    halfWidth: (before.point.width + after.point.width) / 4,
    at: (offset = 0, height = 0) => new THREE.Vector3(
      point.x + rightX * offset, point.y + height, point.z + rightZ * offset,
    ),
  };
}

type RibbonRow = readonly [THREE.Vector3, THREE.Vector3];

export function ribbonGeometry(rows: readonly RibbonRow[], longitudinalUvs?: readonly number[]) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  rows.forEach(([left, right], index) => {
    positions.push(...left.toArray(), ...right.toArray());
    const v = longitudinalUvs?.[index] ?? index / Math.max(1, rows.length - 1);
    uvs.push(0, v, 1, v);
    const a = index * 2;
    if (index + 1 < rows.length) indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function disposeSceneGroup(group: THREE.Group) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  group.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line) geometries.add(object.geometry);
    if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite) {
      (Array.isArray(object.material) ? object.material : [object.material]).forEach((material) => {
        materials.add(material);
        if ('map' in material && material.map instanceof THREE.Texture) textures.add(material.map);
      });
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
  group.clear();
}

function asphaltTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  if (!ctx) return texture;

  const pixels = ctx.createImageData(canvas.width, canvas.height);
  let seed = 721;
  for (let y = 0; y < canvas.height; y++) {
    const racingLine = 132 + 11 * Math.cos(y * Math.PI * 2 / canvas.height);
    for (let x = 0; x < canvas.width; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = (seed >>> 24) / 255;
      const rubber = 12 * Math.exp(-((x - racingLine) ** 2) / 500);
      const white = (x >= 4 && x <= 7) || (x >= 248 && x <= 251);
      const level = white ? 218 + grain * 23 : 46 + grain * 19 - rubber;
      const i = (y * canvas.width + x) * 4;
      pixels.data[i] = level;
      pixels.data[i + 1] = level + 3;
      pixels.data[i + 2] = level + 8;
      pixels.data[i + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return texture;
}

export function createCircuitScene(circuit: CircuitDefinition): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  group.name = 'Silverstone circuit';
  const { minX, maxX, minZ, maxZ, radius } = circuit.bounds;
  const groundY = Math.min(...circuit.points.map((point) => point.y)) - 3;
  const groundSize = radius * 4;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(groundSize, groundSize),
    new THREE.MeshBasicMaterial({ color: '#101824' }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set((minX + maxX) / 2, groundY, (minZ + maxZ) / 2);
  group.add(ground);
  const grid = new THREE.GridHelper(groundSize, 64, '#344359', '#263244');
  grid.position.copy(ground.position).y += 0.03;
  group.add(grid);

  const lap = [...circuit.points.map(({ s }) => s), 1];
  const frames = lap.map((s) => trackFrame(circuit, s));
  const asphalt = new THREE.MeshBasicMaterial({ map: asphaltTexture() });
  const shoulder = new THREE.MeshBasicMaterial({ color: '#4f4c47' });
  const roadWall = new THREE.MeshBasicMaterial({ color: '#202631', side: THREE.DoubleSide });
  const strip = (rows: RibbonRow[], material: THREE.Material, uvs?: number[]) => {
    group.add(new THREE.Mesh(ribbonGeometry(rows, uvs), material));
  };
  strip(frames.map((f) => [f.at(-f.halfWidth), f.at(f.halfWidth)]), asphalt, lap.map((s) => s * 80));
  for (const side of [-1, 1]) {
    strip(frames.map((f) => {
      const inner = f.at(side * f.halfWidth, -0.05);
      const outer = f.at(side * (f.halfWidth + 3), -0.16);
      return side < 0 ? [outer, inner] : [inner, outer];
    }), shoulder);
    strip(frames.map((f) => [
      f.at(side * (f.halfWidth + 3), -0.16), f.at(side * (f.halfWidth + 3), -1.08),
    ]), roadWall);
  }

  const kerbs: [THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], []];
  for (const corner of circuit.corners) {
    const { apexS, exitS } = corner;
    const entryHeading = trackFrame(circuit, apexS - 0.006).heading;
    const exitHeading = trackFrame(circuit, apexS + 0.006).heading;
    const inside = Math.sin(entryHeading - exitHeading) >= 0 ? 1 : -1;
    const exit = exitS < apexS ? exitS + 1 : exitS;
    const apexEnd = apexS + (exit - apexS) * 0.24;
    const exitStart = apexS + (exit - apexS) * 0.53;
    for (const [start, end, side] of [[apexS - 0.008, apexEnd, inside], [exitStart, exit, -inside]]) {
      const count = Math.max(2, Math.ceil((end - start) * 900));
      for (let index = 0; index < count; index++) {
        const kerbFrames = [index, index + 0.5, index + 1].map((i) => trackFrame(circuit, start + (end - start) * i / count));
        const edges = (f: (typeof frames)[number], innerY: number, outerY: number) => {
          const inner = f.at(side * (f.halfWidth - 0.08), innerY);
          const outer = f.at(side * (f.halfWidth + 1.35), outerY);
          return side < 0 ? [outer, inner] as const : [inner, outer] as const;
        };
        const batch = kerbs[index % 2];
        batch.push(ribbonGeometry(kerbFrames.map((f) => edges(f, 0.06, 0.23))));
        batch.push(ribbonGeometry(kerbFrames.map((f) => [
          f.at(side * (f.halfWidth + 1.35), 0.23), f.at(side * (f.halfWidth + 1.35), -0.09),
        ])));
      }
    }
  }
  kerbs.forEach((parts, i) => {
    if (parts.length === 0) return;
    const geometry = mergeGeometries(parts);
    parts.forEach((part) => part.dispose());
    if (geometry) group.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      color: i ? '#f4f0ea' : '#cc2639', side: THREE.DoubleSide,
    })));
  });

  if (circuit.pitLanePoints.length >= 2) {
    const pitCurve = new THREE.CatmullRomCurve3(circuit.pitLanePoints.map(({ x, y, z }) => new THREE.Vector3(x, y, z)));
    const pit = Array.from({ length: 129 }, (_, index) => {
      const t = index / 128;
      const center = pitCurve.getPointAt(t);
      const tangent = pitCurve.getTangentAt(t);
      const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
      return (offset: number, height = 0) => center.clone().addScaledVector(right, offset).add(new THREE.Vector3(0, height, 0));
    });
    strip(pit.map((at) => [at(-4.4), at(4.4)]), asphalt, pit.map((_, i) => i / 8));
    // Leave both ends open for pit entry and exit.
    const wall = pit.slice(9, -9);
    const concrete = new THREE.MeshBasicMaterial({ color: '#667381', side: THREE.DoubleSide });
    const wallCap = new THREE.MeshBasicMaterial({ color: '#a6b3be' });
    strip(wall.map((at) => [at(5.1, -0.12), at(5.1, 1.36)]), concrete);
    strip(wall.map((at) => [at(5.58, 1.36), at(5.58, -0.12)]), concrete);
    strip(wall.map((at) => [at(5.1, 1.36), at(5.58, 1.36)]), wallCap);
  }

  const start = trackFrame(circuit, circuit.startFinishS);
  const gantry = new THREE.Group();
  gantry.name = 'Start / finish gantry';
  gantry.position.copy(start.at());
  gantry.rotation.y = start.heading;
  group.add(gantry);
  const steel = new THREE.MeshStandardMaterial({ color: '#414f63', emissive: '#273346', emissiveIntensity: 0.65 });
  const luminous = new THREE.MeshBasicMaterial({ color: '#acdfff', toneMapped: false });
  const white = new THREE.MeshBasicMaterial({ color: '#f4f7fb' });
  const black = new THREE.MeshBasicMaterial({ color: '#11141a' });
  const bulb = new THREE.MeshBasicMaterial({ color: '#ff183e', toneMapped: false });
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 64;
  const glowContext = glowCanvas.getContext('2d');
  if (glowContext) {
    const gradient = glowContext.createRadialGradient(32, 32, 4, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(255, 54, 74, .75)');
    gradient.addColorStop(0.4, 'rgba(255, 34, 42, .28)');
    gradient.addColorStop(1, 'rgba(255, 25, 38, 0)');
    glowContext.fillStyle = gradient;
    glowContext.fillRect(0, 0, 64, 64);
  }
  const glowTexture = new THREE.CanvasTexture(glowCanvas);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  const redGlow = new THREE.SpriteMaterial({ map: glowTexture, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  function box(width: number, height: number, depth: number, x: number, y: number, z: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    gantry.add(mesh);
  }
  const postOffset = start.halfWidth + 2.8;
  for (const side of [-1, 1]) {
    box(0.95, 7, 0.95, side * postOffset, 3.5, 0, steel);
    box(0.12, 6, 0.08, side * postOffset, 3.65, -0.5, luminous);
  }
  box(postOffset * 2 + 1, 1.2, 1.3, 0, 7.05, 0, steel);
  box(postOffset * 2, 0.1, 0.04, 0, 7.54, -0.68, luminous);
  box(7.75, 0.95, 0.5, 0, 6.43, -0.57, black);
  const lensGeometry = new THREE.SphereGeometry(0.27, 12, 8);
  for (let pod = -2; pod <= 2; pod++) {
    const light = new THREE.Mesh(lensGeometry, bulb);
    light.scale.z = 0.55;
    light.position.set(pod * 1.38, 6.43, -0.86);
    const halo = new THREE.Sprite(redGlow);
    halo.position.copy(light.position).z -= 0.19;
    halo.scale.set(1.7, 1.7, 1);
    gantry.add(light, halo);
  }
  const tileWidth = start.halfWidth * 2 / 16;
  for (let row = 0; row < 2; row++) {
    for (let column = 0; column < 16; column++) {
      box(tileWidth, 0.045, 0.65, -start.halfWidth + (column + 0.5) * tileWidth, 0.035,
        (row - 0.5) * 0.65, (row + column) % 2 ? white : black);
    }
  }

  return { group, dispose: () => disposeSceneGroup(group) };
}
