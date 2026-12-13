import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type {
  AnalysisOverlays,
  CameraMode,
  CircuitDefinition,
  DriverComparisonData,
  DriverInfo,
  DriverRaceState,
} from '../types/f1';
import { createSceneLighting } from '../three/carMaterials';
import {
  createDriverLabelSprite,
  createF1CarMesh,
  type F1CarInstance,
} from '../three/createF1Car';
import { createCircuitScene } from '../three/createCircuitScene';
import { createAnalysisOverlays } from '../three/analysisOverlays';
import { createCameraRig, type CameraRigController } from '../three/cameraRig';

export interface F1Viewport3DProps {
  circuit: CircuitDefinition;
  drivers: DriverInfo[];
  driversMap: Map<number, DriverInfo>;
  /** Ref containing the latest 60fps DriverRaceState[] updated by the animation loop */
  raceStatesRef: React.MutableRefObject<DriverRaceState[]>;
  cameraMode: CameraMode;
  selectedCornerNumber: number;
  selectedDriverNumber: number | null;
  overlays: AnalysisOverlays;
  comparison: DriverComparisonData | null;
  onSelectDriver: (driverNumber: number) => void;
}

export const F1Viewport3D: React.FC<F1Viewport3DProps> = ({
  circuit,
  drivers,
  driversMap,
  raceStatesRef,
  cameraMode,
  selectedCornerNumber,
  selectedDriverNumber,
  overlays,
  comparison,
  onSelectDriver,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cameraRigRef = useRef<CameraRigController | null>(null);
  const overlaysCtrlRef = useRef<ReturnType<typeof createAnalysisOverlays> | null>(null);
  const selectedDriverRef = useRef<number | null>(selectedDriverNumber);
  const cameraModeRef = useRef<CameraMode>(cameraMode);
  const onSelectDriverRef = useRef(onSelectDriver);

  selectedDriverRef.current = selectedDriverNumber;
  cameraModeRef.current = cameraMode;
  onSelectDriverRef.current = onSelectDriver;

  // Sync camera mode
  useEffect(() => {
    cameraRigRef.current?.setMode(cameraMode);
  }, [cameraMode]);

  // Sync corner selection
  useEffect(() => {
    cameraRigRef.current?.setCorner(selectedCornerNumber);
  }, [selectedCornerNumber]);

  // Sync analysis overlays & 2-driver racing line comparison
  useEffect(() => {
    overlaysCtrlRef.current?.update(overlays, comparison, driversMap);
  }, [overlays, comparison, driversMap]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 4200);

    const lighting = createSceneLighting(scene, renderer);
    const circuitScene = createCircuitScene(circuit);
    scene.add(circuitScene.group);

    const overlaysCtrl = createAnalysisOverlays(circuit);
    overlaysCtrlRef.current = overlaysCtrl;
    scene.add(overlaysCtrl.group);
    overlaysCtrl.update(overlays, comparison, driversMap);

    const cameraRig = createCameraRig(camera, renderer.domElement, circuit);
    cameraRigRef.current = cameraRig;
    cameraRig.setMode(cameraModeRef.current);
    cameraRig.setCorner(selectedCornerNumber);

    // Create all 20 3D F1 cars + driver floating sprites
    const carsGroup = new THREE.Group();
    scene.add(carsGroup);

    const carInstances = new Map<number, F1CarInstance>();
    const labelSprites = new Map<number, ReturnType<typeof createDriverLabelSprite>>();

    drivers.forEach((driver, idx) => {
      const car = createF1CarMesh(driver, 'MEDIUM');
      carsGroup.add(car.group);
      carInstances.set(driver.driverNumber, car);

      const label = createDriverLabelSprite(driver, idx + 1);
      label.sprite.userData.driverNumber = driver.driverNumber;
      carsGroup.add(label.sprite);
      labelSprites.set(driver.driverNumber, label);
    });

    // Raycasting for clicking & hovering cars or driver labels
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let hoveredDriver: number | null = null;
    let pointerDownPos: { x: number; y: number } | null = null;

    const findDriverUnderPointer = (clientX: number, clientY: number): number | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(carsGroup.children, true);
      for (const hit of hits) {
        let obj: THREE.Object3D | null = hit.object;
        while (obj) {
          if (typeof obj.userData?.driverNumber === 'number') {
            return obj.userData.driverNumber as number;
          }
          obj = obj.parent;
        }
      }
      return null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerMove = (e: PointerEvent) => {
      const hit = findDriverUnderPointer(e.clientX, e.clientY);
      hoveredDriver = hit;
      renderer.domElement.style.cursor = hit !== null ? 'pointer' : 'grab';
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (!pointerDownPos || e.button !== 0) return;
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      pointerDownPos = null;
      if (dist <= 6) {
        const hit = findDriverUnderPointer(e.clientX, e.clientY);
        if (hit !== null) {
          onSelectDriverRef.current(hit);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    // Resize observer
    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      renderer.setSize(w, h);
      cameraRig.resize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    window.addEventListener('resize', handleResize);

    // 60fps render loop
    let rafId = 0;
    let lastTs = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const states = raceStatesRef.current;
      const selectedNum = selectedDriverRef.current;
      const isTopDown = cameraModeRef.current === 'TOP_DOWN';
      let targetState: DriverRaceState | null = null;

      for (let i = 0; i < states.length; i++) {
        const st = states[i];
        const isSelected = st.driverNumber === selectedNum;
        const isHovered = st.driverNumber === hoveredDriver;
        if (isSelected) targetState = st;

        const car = carInstances.get(st.driverNumber);
        if (car) {
          car.update(st, dt, isSelected, isHovered);
        }

        const label = labelSprites.get(st.driverNumber);
        if (label) {
          label.update(st.position, isSelected, isTopDown);
          const heightOffset = isTopDown ? 14 : 6.2;
          label.sprite.position.set(
            st.worldPos[0],
            st.worldPos[1] + heightOffset,
            st.worldPos[2]
          );
        }
      }

      if (!targetState && states.length > 0) {
        targetState = states[0];
      }

      lighting.update(dt);
      cameraRig.update(dt, targetState);
      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);

      carInstances.forEach((car) => car.dispose());
      labelSprites.forEach((lbl) => lbl.dispose());
      cameraRig.dispose();
      overlaysCtrl.dispose();
      circuitScene.dispose();
      lighting.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      cameraRigRef.current = null;
      overlaysCtrlRef.current = null;
    };
  }, [circuit, drivers]);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        zIndex: 0,
      }}
    />
  );
};
