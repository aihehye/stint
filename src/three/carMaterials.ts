import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { DriverInfo } from '../types/f1';

function makeMaterials(driver: DriverInfo) {
  const lacquer = (color: string) => new THREE.MeshPhysicalMaterial({
    color, metalness: 0.32, roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.18,
  });
  return {
    paint: lacquer(driver.teamColor), accent: lacquer(driver.accentColor), secondary: lacquer(driver.secondaryColor),
    carbon: new THREE.MeshStandardMaterial({ color: 0x20242b, metalness: 0.28, roughness: 0.68 }),
    titanium: new THREE.MeshStandardMaterial({ color: 0x929aaa, metalness: 0.87, roughness: 0.33 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x24252a, roughness: 0.93 }),
    visor: new THREE.MeshPhysicalMaterial({ color: 0x172132, metalness: 0.8, roughness: 0.13, clearcoat: 1 }),
    rain: new THREE.MeshStandardMaterial({ color: 0xbc1222, emissive: 0xff1022, emissiveIntensity: 2 }),
  };
}

type MaterialSet = ReturnType<typeof makeMaterials>;
const cache = new Map<string, { materials: MaterialSet; references: number }>();
const key = (d: DriverInfo) => [d.teamId, d.teamColor, d.secondaryColor, d.accentColor].join('|');

export function getTeamMaterialSet(driver: DriverInfo): MaterialSet {
  const id = key(driver);
  let entry = cache.get(id);
  if (!entry) {
    entry = { materials: makeMaterials(driver), references: 0 };
    cache.set(id, entry);
  }
  entry.references++;
  return entry.materials;
}

export function releaseTeamMaterials(driver: DriverInfo) {
  const id = key(driver);
  const entry = cache.get(id);
  if (entry && --entry.references === 0) {
    Object.values(entry.materials).forEach(material => material.dispose());
    cache.delete(id);
  }
}

export function createSceneLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const prior = {
    fog: scene.fog, background: scene.background, env: scene.environment, intensity: scene.environmentIntensity,
    tone: renderer.toneMapping, exposure: renderer.toneMappingExposure,
    shadows: renderer.shadowMap.enabled, type: renderer.shadowMap.type,
  };
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.background = new THREE.Color(0x0d1829);
  scene.fog = new THREE.FogExp2(0x17263b, 0.00023);

  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const reflection = pmrem.fromScene(room, 0.06);
  room.dispose();
  pmrem.dispose();
  scene.environment = reflection.texture;
  scene.environmentIntensity = 0.48;

  const keyLight = new THREE.DirectionalLight(0xffeed9, 2.65);
  keyLight.position.set(115, 180, 85);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  Object.assign(keyLight.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 1, far: 550 });
  keyLight.shadow.camera.updateProjectionMatrix();
  keyLight.shadow.normalBias = 0.035;
  const rim = new THREE.DirectionalLight(0x66caff, 1.65);
  rim.position.set(-70, 45, -120);
  const fill = new THREE.DirectionalLight(0xffb37d, 0.58);
  fill.position.set(-90, 32, 60);
  const bounce = new THREE.HemisphereLight(0xbad9ff, 0x473c34, 1.05);
  scene.add(keyLight, keyLight.target, rim, fill, bounce);

  // Keep the high-resolution shadow footprint around the selected car on long circuits.
  const world = new THREE.Vector3();
  let focus: THREE.Object3D | undefined;
  return {
    update(_dt: number) {
      if (!focus?.parent || !focus.userData.f1Selected) {
        focus = undefined;
        scene.traverseVisible(object => { if (object.userData.f1Selected) focus = object; });
      }
      if (focus) {
        focus.getWorldPosition(world);
        keyLight.target.position.copy(world);
        keyLight.position.copy(world).add(keyOffset);
      }
    },
    dispose() {
      scene.remove(keyLight, keyLight.target, rim, fill, bounce);
      keyLight.dispose();
      reflection.dispose();
      scene.environment = prior.env;
      scene.environmentIntensity = prior.intensity;
      scene.background = prior.background;
      scene.fog = prior.fog;
      renderer.toneMapping = prior.tone;
      renderer.toneMappingExposure = prior.exposure;
      renderer.shadowMap.enabled = prior.shadows;
      renderer.shadowMap.type = prior.type;
    },
  };
}

const keyOffset = new THREE.Vector3(115, 180, 85);
