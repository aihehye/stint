import * as THREE from 'three';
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
    at: (offset = 0, height = 0) =>
      new THREE.Vector3(point.x + rightX * offset, point.y + height, point.z + rightZ * offset),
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

export function disposeSceneGroup(group: THREE.Object3D) {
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

function asphaltTexture(mode: 'road' | 'pit' | 'rough' = 'road') {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  if (!ctx) return texture;

  const pixels = ctx.createImageData(canvas.width, canvas.height);
  let seed = 721;
  for (let y = 0; y < canvas.height; y++) {
    const racingLine = 512 + 45 * Math.cos((y * Math.PI * 2) / canvas.height);
    for (let x = 0; x < canvas.width; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = (seed >>> 24) / 255;
      const rubber = Math.exp(-((x - racingLine) ** 2) / 18700);
      const white = mode === 'road' && ((x >= 16 && x <= 27) || (x >= 995 && x <= 1006));
      const ribs = Math.sin(x * 0.97) * Math.sin(x * 0.051) * 3;
      const level =
        mode === 'rough'
          ? 194 + grain * 60 - rubber * 43
          : white
            ? 208 + grain * 31
            : (mode === 'pit' ? 39 : 30) + grain * 32 - rubber * 15 + ribs;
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

export function texture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

export function venue(c: CircuitDefinition, stand: THREE.Group, pits: THREE.Group) {
  const world = new THREE.Group();
  let seed = 382;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const { minX, maxX, minZ, maxZ } = c.bounds;
  const cx = (minX + maxX) / 2,
    cz = (minZ + maxZ) / 2,
    L = c.lengthMeters;
  const radius = Math.hypot(maxX - minX, maxZ - minZ) * 0.52;
  const standard = (color: string, map: THREE.Texture | null = null) =>
    new THREE.MeshStandardMaterial({ color, map, side: THREE.DoubleSide });
  const solid = (color: string) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
  function add(g: THREE.BufferGeometry, m: THREE.Material) {
    const o = new THREE.Mesh(g, m);
    o.receiveShadow = true;
    world.add(o);
    return o;
  }
  const grass = texture(512, 512, (g) => {
    g.fillStyle = '#67743e';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 72000; i++) {
      g.fillStyle = rand() > 0.5 ? '#c7ad6a30' : '#23382835';
      g.fillRect(rand() * 512, rand() * 512, 2, 4);
    }
    g.fillStyle = '#fff6a412';
    g.fillRect(0, 0, 256, 512);
  });
  grass.repeat.set(220, 220);
  const field = new THREE.PlaneGeometry(9200, 9200, 170, 170).rotateX(-Math.PI / 2);
  const pos = field.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    pos.setY(
      i,
      -0.105 +
        Math.max(0, Math.min(1, (Math.hypot(x, z) - radius) / 520)) *
          (87 + 55 * Math.sin(x * 0.009) * Math.cos(z * 0.011) + 31 * Math.sin(z * 0.014)),
    );
  }
  field.computeVertexNormals();
  add(field, standard('#ffffff', grass)).position.set(cx, 0, cz);
  const N = Math.ceil(L / 2.8);
  const frames = Array.from({ length: N + 1 }, (_, i) => trackFrame(c, i / N));
  function strip(
    a: number,
    b: number,
    h: number,
    m: THREE.Material,
    repeat = 12,
    start = 0,
    end = N,
    top = h,
  ) {
    const rows = Array.from({ length: end - start + 1 }, (_, i) => frames[(i + start + N) % N]);
    const g = ribbonGeometry(
      rows.map((f) => [f.at(a, h), f.at(b, top)]),
      rows.map((_, i) => (i * L) / N / repeat),
    );

    if (a === b) {
      const uv = g.attributes.uv;
      for (let j = 0; j < uv.count; j++) uv.setXY(j, -Math.sign(a) * uv.getY(j), uv.getX(j));
    }
    add(g, m);
  }
  const asphalt = asphaltTexture();
  const rough = asphaltTexture('rough');
  rough.colorSpace = THREE.NoColorSpace;
  const paving = (map: THREE.Texture) =>
    new THREE.MeshStandardMaterial({
      map,
      roughnessMap: rough,
      roughness: 0.96,
      bumpMap: map,
      bumpScale: 0.018,
      envMapIntensity: 0.14,
      side: THREE.DoubleSide,
    });
  strip(-7.6, 7.6, 0, paving(asphalt), 17);
  const kerb = texture(32, 128, (g) => {
    g.fillStyle = '#fbf6e5';
    g.fillRect(0, 0, 32, 128);
    g.fillStyle = '#d61623';
    g.fillRect(0, 0, 32, 64);
  });
  const sponsor = texture(1024, 128, (g) => {
    g.fillStyle = '#074331';
    g.fillRect(0, 0, 1024, 128);
    g.fillStyle = '#ffcf63';
    g.font = 'bold 92px Georgia';
    g.textAlign = 'center';
    g.fillText('♛ ROLEX    ♛ ROLEX', 512, 96);
  });
  const net = texture(128, 128, (g) => {
    g.strokeStyle = '#363638';
    g.lineWidth = 2;
    for (let j = -128; j <= 256; j += 16) {
      g.beginPath();
      g.moveTo(j, 0);
      g.lineTo(j + 128, 128);
      g.moveTo(j, 0);
      g.lineTo(j - 128, 128);
      g.stroke();
    }
  });
  const fence = standard('#ffffff', net);
  fence.transparent = true;
  fence.depthWrite = false;
  fence.opacity = 0.6;
  const grey = standard('#a2a4a2'),
    white = standard('#fff9ea'),
    dark = standard('#262832'),
    red = standard('#cf1525');
  const light = solid('#fff9ce');
  light.toneMapped = false;
  const apron = paving(asphaltTexture('pit')),
    gravel = standard('#ba986a'),
    wall = standard('#ffffff', sponsor);
  const batches = new Map<THREE.Material, THREE.Matrix4[]>();
  const temp = new THREE.Object3D();
  function box(
    m: THREE.Material,
    f: ReturnType<typeof trackFrame>,
    offset: number,
    y: number,
    w: number,
    h: number,
    d: number,
  ) {
    temp.position.copy(f.at(offset, y));
    temp.rotation.set(0, f.heading, 0);
    temp.scale.set(w, h, d);
    temp.updateMatrix();
    if (!batches.has(m)) batches.set(m, []);
    batches.get(m)!.push(temp.matrix.clone());
  }
  const instances = (
    g: THREE.BufferGeometry,
    m: THREE.Material,
    matrices: THREE.Matrix4[],
    shadow = false,
  ) => {
    if (!matrices.length) return;
    if (matrices.length > 500) {
      const cells = new Map<string, THREE.Matrix4[]>();
      for (const matrix of matrices) {
        const key = Math.floor(matrix.elements[12] / 170) + ',' + Math.floor(matrix.elements[14] / 170);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key)!.push(matrix);
      }
      if (cells.size > 1) {
        cells.forEach((arr) => instances(g, m, arr, shadow));
        return;
      }
    }
    const mesh = new THREE.InstancedMesh(g, m, matrices.length);
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    world.add(mesh);
  };
  const clear = (v: THREE.Vector3, r: number) =>
    !c.points.some((p) => (p.x - v.x) ** 2 + (p.z - v.z) ** 2 < r * r);
  const stands: THREE.Matrix4[] = [],
    garages: THREE.Matrix4[] = [],
    trees: THREE.Matrix4[] = [];
  const pit = Math.min(154, L * 0.029);
  const pitN = Math.floor((pit * N) / L);
  for (const s of [-1, 1]) {
    strip(7.53 * s, 8.67 * s, 0.009, standard('#ffffff', kerb), 5.4);
    strip(8.67 * s, 9.35 * s, -0.008, standard('#247f73'));
    strip(9.35 * s, 12 * s, -0.027, apron);
    const cut = s === 1 ? pitN + 36 : 0;
    strip(s * 15, s * 15, -0.12, wall, 11, cut, N - cut, 1.18);
    strip(s * 15, s * 15, 1.18, fence, 2.5, cut, N - cut, 3.68);
    strip(s * 14.8, s * 15.2, 1.18, grey, 10, cut, N - cut);
    for (let i = cut; i < N - cut; i += 2) box(grey, frames[i], s * 15, 1.87, 0.094, 3.84, 0.094);
    for (let i = 0; i < N; i += 9) {
      const f = frames[i],
        distance = (Math.min(i, N - i) * L) / N;
      if (s === 1 && distance < pit + 110) continue;
      if ((distance < pit || Math.floor(i / 81) % 5 === 1) && clear(f.at(s * 29), 23)) {
        stands.push(
          new THREE.Matrix4().makeRotationY(f.heading + (s * Math.PI) / 2).setPosition(f.at(s * 24, -0.1)),
        );
      }
      if (i % 45 === 0) {
        box(grey, f, s * 18, 10, 0.31, 20, 0.31);
        box(dark, f, s * 18, 20, 0.38, 2.7, 5);
        for (let k = 0; k < 3; k++) box(light, f, s * 17.77, 19.2 + 0.8 * k, 0.14, 0.59, 4.75);
      }
      if (i % 117 === 0) {
        box(white, f, s * 17, 1.3, 2.3, 2.8, 3);
        box(dark, f, s * 17, 2.33, 2.43, 1, 3.1);
        box(red, f, s * 17, 3.02, 2.8, 0.34, 3.5);
      }
      for (let j = 0; j < 12; j++) {
        const v = frames[(i + Math.floor(rand() * 9)) % N].at(s * (45 + rand() * 195), -0.24);
        if (!clear(v, 40)) continue;
        const size = 7 + rand() * 13;
        for (const a of [0, Math.PI / 2])
          trees.push(
            new THREE.Matrix4()
              .makeRotationY(a + rand() * 0.5)
              .scale(new THREE.Vector3(size, size, 1))
              .setPosition(v),
          );
      }
    }
  }
  function building(asset: THREE.Group, matrices: THREE.Matrix4[]) {
    asset.traverse((o) => {
      if (o instanceof THREE.Mesh)
        instances(o.geometry, o.material, matrices, ['White', 'Steel', 'Ash'].includes(o.material.name));
    });
  }
  building(stand, stands);
  strip(9.2, 27, -0.015, apron, 10, -pitN - 36, pitN + 36);
  strip(26, 26, 0, wall, 11, -pitN - 36, -pitN, 1.18);
  strip(26, 26, 0, wall, 11, pitN, pitN + 36, 1.18);
  for (const x of [13, 19, 24]) strip(x, x + 0.17, 0.007, white, 10, -pitN, pitN);
  strip(12, 12, 0, grey, 10, -pitN + 4, pitN - 4, 1.2);
  strip(11.8, 12.2, 1.21, white, 10, -pitN + 4, pitN - 4);
  for (let d = -pit + 12; d < pit - 8; d += 20) {
    const f = trackFrame(c, d / L);
    if (clear(f.at(30), 21))
      garages.push(new THREE.Matrix4().makeRotationY(f.heading + Math.PI / 2).setPosition(f.at(25, -0.1)));
  }
  building(pits, garages);
  const teams = [
    'ORACLE RED BULL',
    'WILLIAMS',
    'VISA RB',
    'McLAREN',
    'ALPINE',
    'ASTON MARTIN',
    'FERRARI',
    'HAAS',
    'KICK SAUBER',
    'MERCEDES',
  ];
  garages.forEach((matrix, i) => {
    const name = teams[Math.round((i * 9) / Math.max(1, garages.length - 1))];
    const sign = texture(1024, 64, (g) => {
      g.fillStyle = '#151922';
      g.fillRect(0, 0, 1024, 64);
      g.font = 'italic 900 45px Arial';
      g.textAlign = 'center';
      g.fillStyle = '#ffffff';
      for (const x of [256, 768]) g.fillText(name, x, 48, 462);
    });
    const board = add(new THREE.PlaneGeometry(19.95, 0.76), new THREE.MeshBasicMaterial({ map: sign }));
    board.position.set(0, 4.22, 0.46).applyMatrix4(matrix);
    board.quaternion.setFromRotationMatrix(matrix);
  });
  for (const z of c.brakingZones) {
    const start = Math.floor(z.startS * N),
      end = Math.floor(z.endS * N);
    const s = Math.sin(frames[end % N].heading - frames[start].heading) > 0 ? 1 : -1;
    if (s === 1 && (start < pitN + 36 || end > N - pitN - 42)) continue;
    strip(s * 10, s * 14.86, -0.02, gravel, 12, start, end + 6);
    for (let j = start; j < end + 5; j++)
      box(j % 2 ? white : red, frames[j % N], s * 13.35, 0.46, 1.05, 1.08, L / N + 0.06);
    for (const x of [-0.8, 0.8]) strip(x, x + 0.23, 0.007, standard('#26262a'), 5, start, end);
  }
  const tree = texture(256, 256, (g) => {
    g.fillStyle = '#473527';
    g.fillRect(121, 112, 14, 144);
    for (let i = 0; i < 3800; i++) {
      const a = rand() * Math.PI * 2,
        r = Math.sqrt(rand()),
        x = Math.cos(a) * r,
        y = Math.sin(a) * r;
      g.fillStyle = ['#223522', '#304529', '#40562b', '#58662d', '#7e803d'][
        Math.min(4, Math.floor((1 - y) * 1.6 + rand() * 1.6))
      ];
      g.beginPath();
      g.arc(128 + x * 94 + Math.sin(y * 11) * 9, 105 + y * 91 + Math.cos(x * 14) * 9, 2 + rand() * 9, 0, 7);
      g.fill();
    }
  });
  const leaf = standard('#ffffff', tree);
  leaf.alphaTest = 0.52;
  instances(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), leaf, trees);
  const start = frames[0];
  for (const s of [-1, 1]) box(grey, start, s * 10, 3.8, 0.52, 7.8, 0.72);
  box(dark, start, 0, 7.26, 20.5, 2.1, 0.93);
  box(red, start, 0, 6.25, 20.5, 0.16, 1);
  const sign = texture(1024, 128, (g) => {
    g.fillStyle = '#11131c';
    g.fillRect(0, 0, 1024, 128);
    g.fillStyle = 'white';
    g.font = 'italic 900 80px Arial';
    g.textAlign = 'center';
    g.fillText(c.name.toUpperCase(), 512, 93, 990);
  });
  const banner = add(new THREE.PlaneGeometry(16, 1.99), standard('#ffffff', sign));
  banner.position
    .copy(start.at(0, 7.28))
    .addScaledVector(new THREE.Vector3(Math.sin(start.heading), 0, Math.cos(start.heading)), -0.49);
  banner.rotation.y = start.heading + Math.PI;
  const lamps = [];
  for (let j = -2; j <= 2; j++) {
    box(dark, start, j * 0.85, 5.64, 0.79, 1.19, 0.4);
    const m = solid('#380504');
    const lamp = add(new THREE.SphereGeometry(0.29, 16, 10), m);
    lamp.position.copy(start.at(j * 0.85, 5.59));
    lamps.push(m);
  }
  for (let j = -15; j < 15; j++) box(j % 2 ? white : dark, start, j * 0.5, 0.016, 0.5, 0.025, 0.54);
  for (let i = 1; i <= 20; i++) {
    const f = trackFrame(c, (-i * 8) / L),
      x = (i % 2 ? 1 : -1) * 3;
    box(white, f, x, 0.013, 2.62, 0.02, 0.117);
    for (const side of [-1, 1]) box(white, f, x + side * 1.25, 0.013, 0.108, 0.02, 1.28);
  }
  batches.forEach((ms, m) => instances(new THREE.BoxGeometry(), m, ms));
  const mapLayer = new THREE.Group();
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(9400, 9400).rotateX(-Math.PI / 2), solid('#172333'));
  surface.position.set(cx, -1, cz);
  mapLayer.add(surface);
  const road = new THREE.Mesh(ribbonGeometry(frames.map((f) => [f.at(-13), f.at(13)])), solid('#8396a8'));
  mapLayer.add(road);
  const grid = new THREE.GridHelper(6000, 75, 0x2d4155, 0x2d4155);
  grid.position.set(cx, -0.5, cz);
  mapLayer.add(grid);
  return { world, lamps, mapLayer };
}
