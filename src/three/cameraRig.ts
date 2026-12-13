import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { sampleCircuitAtS } from '../data/silverstoneCircuit';
import type { CameraMode, CircuitDefinition, DriverRaceState } from '../types/f1';

export interface CameraRigController {
  setMode(mode: CameraMode): void;
  setCorner(cornerNumber: number): void;
  getMode(): CameraMode;
  update(dt: number, targetDriver: DriverRaceState | null): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

const overheadAngle = 0.002;

export function createCameraRig(
  camera: THREE.PerspectiveCamera,
  domElement: HTMLElement,
  circuit: CircuitDefinition,
): CameraRigController {
  const { minX, maxX, minZ, maxZ, radius } = circuit.bounds;
  const center = new THREE.Vector3((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  const desiredPosition = new THREE.Vector3();
  const desiredTarget = new THREE.Vector3();
  const lookTarget = new THREE.Vector3();
  const driverPosition = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const transitionOffset = new THREE.Vector3();
  const transitionSphere = new THREE.Spherical();
  const overviewSphere = new THREE.Spherical();
  let mode: CameraMode = 'ORBIT';
  let corner = circuit.corners[0];
  let transitioning = false;
  let followTransitionSeconds = 0;
  let followedDriver: number | undefined;
  let chaseHeading = 0;

  function overheadDistance() {
    const verticalTangent = Math.tan(THREE.MathUtils.degToRad(camera.getEffectiveFOV() / 2));
    const paddedHalfWidth = (maxX - minX) / 2 + 46;
    const paddedHalfHeight = (maxZ - minZ) / 2 + 46;
    return Math.max(paddedHalfHeight, paddedHalfWidth / Math.max(camera.aspect, 0.01)) / verticalTangent + 20;
  }

  function overviewPose(overhead: boolean) {
    desiredTarget.copy(center);
    if (overhead) {
      overviewSphere.set(overheadDistance(), overheadAngle, 0);
    } else {
      overviewSphere.set(overheadDistance() * 1.03, 0.68, -0.49);
    }
    desiredPosition.setFromSpherical(overviewSphere).add(desiredTarget);
  }

  overviewPose(false);
  camera.position.copy(desiredPosition);
  lookTarget.copy(desiredTarget);
  const originalTouchAction = domElement.style.touchAction;
  const controls = new OrbitControls(camera, domElement);
  controls.target.copy(center);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.zoomSpeed = 0.82;
  controls.panSpeed = 0.85;

  function configureControls() {
    const overhead = mode === 'TOP_DOWN';
    controls.enableRotate = !overhead;
    controls.minPolarAngle = overhead ? overheadAngle : 0.09;
    controls.maxPolarAngle = overhead ? overheadAngle : Math.PI / 2 - 0.12;
    controls.minDistance = overhead ? 36 : 18;
    controls.maxDistance = Math.max(overheadDistance() * 2.5, radius * 4);
    controls.mouseButtons.LEFT = overhead ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    controls.touches.ONE = overhead ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    camera.far = Math.max(camera.far, controls.maxDistance + radius * 2 + 100);
    camera.updateProjectionMatrix();
  }

  configureControls();
  controls.update();

  let pointer: { id: number; x: number; y: number } | undefined;
  let dragged = false;
  function pointerDown(event: PointerEvent) {
    if (!event.isPrimary) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    dragged = false;
  }
  function pointerMove(event: PointerEvent) {
    if (pointer?.id === event.pointerId && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 5) {
      dragged = true;
    }
  }
  function pointerEnd(event: PointerEvent) {
    pointerMove(event);
    if (pointer?.id === event.pointerId) pointer = undefined;
  }
  function click(event: MouseEvent) {
    if (event.detail > 0 && dragged) {
      event.stopImmediatePropagation();
      dragged = false;
    }
  }
  domElement.addEventListener('pointerdown', pointerDown, true);
  domElement.addEventListener('pointermove', pointerMove, true);
  domElement.addEventListener('pointerup', pointerEnd, true);
  domElement.addEventListener('pointercancel', pointerEnd, true);
  domElement.addEventListener('click', click, true);

  function update(dt: number, driver: DriverRaceState | null) {
    const seconds = THREE.MathUtils.clamp(dt, 0, 0.15);
    const overview = mode === 'TOP_DOWN' || mode === 'ORBIT';
    if (overview && !transitioning) {
      controls.update();
      lookTarget.copy(controls.target);
      return;
    }

    let damping = 5;
    if (overview) {
      overviewPose(mode === 'TOP_DOWN');
    } else if (mode === 'FOLLOW_CAR' && driver) {
      const { worldPos, headingRad, lateralOffset, trackProgress, telemetry } = driver;
      driverPosition.fromArray(worldPos);
      if (followedDriver !== driver.driverNumber) {
        followedDriver = driver.driverNumber;
        chaseHeading = headingRad;
        followTransitionSeconds = 0;
        transitioning = true;
      }
      followTransitionSeconds += seconds;
      const lookAhead = THREE.MathUtils.lerp(0.004, 0.012, THREE.MathUtils.clamp(telemetry.speedKph / 335, 0, 1));
      const ahead = driver.inPit ? null : sampleCircuitAtS(circuit, trackProgress + lookAhead, lateralOffset * 0.65);
      const headingAhead = ahead ? Math.atan2(ahead.x - worldPos[0], ahead.z - worldPos[2]) : headingRad;
      const lead = Math.atan2(Math.sin(headingAhead - headingRad), Math.cos(headingAhead - headingRad));
      const delta = headingRad + lead * 0.24 - chaseHeading;
      chaseHeading += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-8 * seconds));
      forward.set(Math.sin(chaseHeading), 0, Math.cos(chaseHeading));
      desiredPosition.copy(driverPosition).addScaledVector(forward, -9.5);
      desiredPosition.y += 4.6;
      desiredTarget.copy(driverPosition).addScaledVector(forward, 7.5);
      desiredTarget.y += 1.15;
      if (ahead) {
        driverPosition.set(ahead.x, ahead.y + 1.15, ahead.z);
        desiredTarget.lerp(driverPosition, 0.48);
      }
      damping = transitioning ? 6 : 15;
    } else if (mode === 'CORNER_CAM' && corner) {
      desiredPosition.fromArray(corner.camPos);
      desiredTarget.fromArray(corner.camLookAt);
      if (driver) {
        driverPosition.fromArray(driver.worldPos);
        driverPosition.y += 1.1;
        const proximity = 1 - THREE.MathUtils.smoothstep(driverPosition.distanceTo(desiredTarget), 56, 108);
        desiredTarget.lerp(driverPosition, proximity * 0.94);
      }
      damping = transitioning ? 5 : 9;
    } else {
      followedDriver = undefined;
      overviewPose(false);
    }

    const blend = 1 - Math.exp(-damping * seconds);
    if (overview) {
      // Rotate around the interpolated target so an overhead transition stays above the circuit.
      transitionSphere.setFromVector3(transitionOffset.copy(camera.position).sub(lookTarget));
      const angle = overviewSphere.theta - transitionSphere.theta;
      transitionSphere.theta += Math.atan2(Math.sin(angle), Math.cos(angle)) * blend;
      transitionSphere.phi = THREE.MathUtils.lerp(transitionSphere.phi, overviewSphere.phi, blend);
      transitionSphere.radius = THREE.MathUtils.lerp(transitionSphere.radius, overviewSphere.radius, blend);
      lookTarget.lerp(desiredTarget, blend);
      camera.position.setFromSpherical(transitionSphere).add(lookTarget);
    } else {
      camera.position.lerp(desiredPosition, blend);
      lookTarget.lerp(desiredTarget, blend);
    }
    camera.lookAt(lookTarget);

    const positionTolerance = overview ? 0.3 : mode === 'FOLLOW_CAR' ? 3.5 : 0.3;
    const targetTolerance = mode === 'FOLLOW_CAR' ? 5.5 : 0.8;
    const targetSettled = mode === 'CORNER_CAM' || lookTarget.distanceToSquared(desiredTarget) < targetTolerance ** 2;
    const poseSettled = camera.position.distanceToSquared(desiredPosition) < positionTolerance ** 2 && targetSettled;
    const movingChaseSettled = mode === 'FOLLOW_CAR' && driver && followTransitionSeconds >= 1.6;
    if (transitioning && (poseSettled || movingChaseSettled)) {
      transitioning = false;
      if (overview) {
        controls.target.copy(desiredTarget);
        camera.position.copy(desiredPosition);
        lookTarget.copy(desiredTarget);
        controls.enabled = true;
        controls.update();
      }
    }
  }

  return {
    setMode(nextMode) {
      if (mode === nextMode) return;
      if (controls.enabled) {
        // Flush the last drag's damping without carrying it into the new mode.
        const currentPosition = camera.position.clone();
        const currentTarget = controls.target.clone();
        controls.enableDamping = false;
        controls.update();
        controls.enableDamping = true;
        controls.target.copy(currentTarget);
        camera.position.copy(currentPosition);
        lookTarget.copy(currentTarget);
        camera.lookAt(lookTarget);
      }
      mode = nextMode;
      controls.enabled = false;
      transitioning = true;
      followedDriver = undefined;
      configureControls();
    },
    setCorner(cornerNumber) {
      const selected = circuit.corners.find((candidate) => candidate.number === cornerNumber);
      if (!selected || selected === corner) return;
      corner = selected;
      if (mode === 'CORNER_CAM') transitioning = true;
    },
    getMode: () => mode,
    update,
    resize(width, height) {
      if (width <= 0 || height <= 0) return;
      const previousDistance = overheadDistance();
      camera.aspect = width / height;
      configureControls();
      if (!transitioning && (mode === 'TOP_DOWN' || mode === 'ORBIT')) {
        // Keep the current pan, orbit angle and zoom relative to the framed circuit.
        transitionOffset.copy(camera.position).sub(controls.target);
        transitionOffset.multiplyScalar(overheadDistance() / previousDistance);
        camera.position.copy(controls.target).add(transitionOffset);
        controls.update();
      }
    },
    dispose() {
      controls.dispose();
      domElement.style.touchAction = originalTouchAction;
      domElement.removeEventListener('pointerdown', pointerDown, true);
      domElement.removeEventListener('pointermove', pointerMove, true);
      domElement.removeEventListener('pointerup', pointerEnd, true);
      domElement.removeEventListener('pointercancel', pointerEnd, true);
      domElement.removeEventListener('click', click, true);
    },
  };
}
