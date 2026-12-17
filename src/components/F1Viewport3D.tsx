import { useEffect, useRef } from 'react';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { venue, disposeSceneGroup } from '../three/createCircuitScene';
import { lighting } from '../three/carMaterials';
import { car } from '../three/createF1Car';
import { raceOps } from '../three/raceOps';
import { rig } from '../three/cameraRig';
import { createAnalysisOverlays } from '../three/analysisOverlays';
import type { Race } from '../services/openF1Service';
import type { AnalysisOverlays, CameraMode, DriverComparisonData, RaceSnapshot } from '../types/f1';

import type { raceSound } from '../services/raceSound';
interface Props {
  sound?: ReturnType<typeof raceSound>;
  audible: boolean;
  race: Race;
  frame: React.MutableRefObject<RaceSnapshot>;
  mode: CameraMode;
  selected: number;
  overlays: AnalysisOverlays;
  comparison: DriverComparisonData | null;
  twilight: boolean;
  select: (n: number) => void;
  error: (s: string) => void;
}
export function F1Viewport3D(props: Props) {
  const ref = useRef<HTMLDivElement>(null),
    latest = useRef(props);
  latest.current = props;
  useEffect(() => {
    const node = ref.current!,
      race = props.race;
    let disposed = false,
      cleanup = () => {};
    const loader = new GLTFLoader();
    Promise.all(
      ['apex', 'stand', 'pits', 'safety', 'crew'].map((n) => loader.loadAsync('/models/' + n + '.glb')),
    )
      .then(([model, stand, pits, safety, crew]) => {
        if (disposed) return;
        const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
        node.append(renderer.domElement);
        const scene = new T.Scene(),
          camera = new T.PerspectiveCamera(45, 1, 0.1, 9000);
        const lights = lighting(renderer, scene),
          cameraRig = rig(camera, race.circuit);
        const { world, lamps, mapLayer } = venue(race.circuit, stand.scene, pits.scene);
        const analysis = createAnalysisOverlays(race.circuit);
        const ops = raceOps(race.circuit, safety.scene, crew.scene);
        scene.add(world, analysis.group, mapLayer, ops.root);
        const drivers = new Map(race.drivers.map((d) => [d.driverNumber, d]));
        const cars = new Map(
          race.drivers.map((d) => {
            const vehicle = car(model.scene, d);
            const dot = new T.Mesh(
              new T.SphereGeometry(12, 12, 8),
              new T.MeshBasicMaterial({ color: d.teamColor, toneMapped: false }),
            );
            vehicle.group.userData.driver = dot.userData.driver = d.driverNumber;
            scene.add(vehicle.group, dot);
            return [d.driverNumber, { ...vehicle, dot }];
          }),
        );
        const resize = () => {
          camera.aspect = node.clientWidth / node.clientHeight;
          camera.updateProjectionMatrix();
          renderer.setPixelRatio(Math.min(devicePixelRatio, 1));
          renderer.setSize(node.clientWidth, node.clientHeight);
        };
        resize();
        const pick = (e: MouseEvent) => {
          const ray = new T.Raycaster();
          ray.setFromCamera(
            new T.Vector2((e.clientX / node.clientWidth) * 2 - 1, 1 - (e.clientY / node.clientHeight) * 2),
            camera,
          );
          const roots = Array.from(cars.values())
            .flatMap((v) => [v.group as T.Object3D, v.dot])
            .filter((o) => o.visible);
          let o: T.Object3D | null = ray.intersectObjects(roots)[0]?.object;
          while (o && !o.userData.driver) o = o.parent;
          if (o) latest.current.select(o.userData.driver);
        };
        node.addEventListener('click', pick);
        window.addEventListener('resize', resize);
        let last = -1,
          dusk = 0,
          old: AnalysisOverlays | undefined,
          comp: DriverComparisonData | null = null;
        function draw(input = latest.current, shot?: string, phase = 0) {
          const { mode, selected, frame, overlays, comparison, twilight } = input;
          const snap = frame.current,
            t = snap.sessionTimeSec,
            map = mode === 'TOP_DOWN';
          const focus = snap.drivers.find((d) => d.driverNumber === selected) || snap.drivers[0];
          if (!focus) {
            renderer.clear();
            return;
          }
          world.visible = !map;
          mapLayer.visible = map;
          const dt = Math.min(0.1, Math.abs(t - last));
          last = t;
          for (const v of cars.values()) v.dot.visible = v.group.visible = false;
          for (const d of snap.drivers) {
            const v = cars.get(d.driverNumber)!;
            v.group.visible = !map;
            v.dot.visible = map;
            v.dot.position.fromArray(d.worldPos);
            v.dot.position.y = 19;
            v.dot.scale.setScalar(d === focus ? 1.65 : 1);
            v.update(d, t, dt);
          }
          if (old !== overlays || comparison !== comp) {
            analysis.update(overlays, comparison, drivers);
            old = overlays;
            comp = comparison;
          }
          ops.update(snap, focus, map, drivers.get(focus.driverNumber)!.teamColor);
          const distance = cameraRig(mode, focus, t, dt || 0.016, shot, phase);
          input.sound?.update(focus, input.audible, mode, distance);
          dusk = T.MathUtils.damp(dusk, twilight ? 1 : 0, 2, dt || 0.016);
          lights.update(camera, new T.Vector3(...focus.worldPos), dusk, map);
          lamps.forEach((m, i) =>
            m.color.set(
              !race.miami && race.meta.session_name === 'Race' && t < 5 && i <= t ? 0xff1200 : 0x390707,
            ),
          );
          renderer.render(scene, camera);
          return {
            canvas: renderer.domElement,
            focus,
            states: snap.drivers,
            sc: safety.scene.visible ? safety.scene.position.toArray() : null,
          };
        }
        renderer.setAnimationLoop(() => draw());
        if (location.hostname === 'localhost' && location.search.includes('capture')) {
          Object.assign(window, {
            renderDemo: (
              t: number,
              selected: number,
              mode: CameraMode,
              twilight: boolean,
              shot?: string,
              phase = 0,
            ) => {
              renderer.setAnimationLoop(null);
              return draw(
                {
                  ...latest.current,
                  selected,
                  mode,
                  twilight,
                  frame: { current: race.snapshot(t) },
                },
                shot,
                phase,
              );
            },
          });
        }
        cleanup = () => {
          renderer.setAnimationLoop(null);
          Reflect.deleteProperty(window, 'renderDemo');
          window.removeEventListener('resize', resize);
          node.removeEventListener('click', pick);
          lights.dispose();
          analysis.dispose();
          disposeSceneGroup(scene);
          renderer.dispose();
          renderer.domElement.remove();
        };
      })
      .catch((e) => props.error(e.message));
    return () => {
      disposed = true;
      cleanup();
    };
  }, [props.race]);
  return <div style={{ position: 'absolute', inset: 0 }} ref={ref} />;
}
