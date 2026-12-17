import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
export function lighting(renderer: T.WebGLRenderer, scene: T.Scene) {
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.91;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const pm = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment();
  const env = pm.fromScene(room, 0.035);
  pm.dispose();
  room.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.32;
  const sun = new T.DirectionalLight(0xffc18c, 3.1);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 27, bottom: -27, near: 0.5, far: 180 });
  sun.shadow.mapSize.setScalar(2048);
  sun.shadow.normalBias = 0.019;
  sun.shadow.bias = -0.00008;
  const fill = new T.HemisphereLight(0xe4edff, 0xbf9674, 1.38);
  scene.add(sun, sun.target, fill);
  const fog = new T.FogExp2(0xffd7ac, 0.00142);
  scene.fog = fog;
  const uniforms = { dusk: { value: 0 } };
  const sky = new T.Mesh(
    new T.SphereGeometry(5900, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 ray;uniform float dusk;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){vec2 q=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(q),hash(q+vec2(1,0)),f.x),mix(hash(q+vec2(0,1)),hash(q+1.),f.x),f.y);}
    void main(){
      vec3 r=normalize(ray);float h=max(0.,r.y);
      vec3 s=normalize(vec3(-.78,.18-.2*dusk,.6));float d=max(dot(s,r),0.);
      vec3 col=mix(mix(vec3(1.,.46,.21),vec3(.78,.32,.31),dusk),mix(vec3(.082,.28,.59),vec3(.046,.063,.18),dusk),1.-exp(-h*5.));
      vec2 p=r.xz/(h+.055)*vec2(1.7,4.);
      float f=noise(p)*.52+noise(p*2.3)*.24+noise(p*5.)*.14+noise(p*12.)*.1;
      col=mix(col,mix(vec3(1.,.79,.61),vec3(.38,.23,.32),dusk),smoothstep(.48,.72,f)*smoothstep(.02,.16,h)*.79);
      col+=vec3(1.,.51,.17)*(pow(d,12.)*.77+pow(d,240.)*1.2+smoothstep(.99982,.9999,d)*8.);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
    }),
  );
  scene.add(sky);
  return {
    update(cam: T.Camera, v: T.Vector3, dusk: number, map: boolean) {
      sky.position.copy(cam.position);
      uniforms.dusk.value = dusk;
      sun.target.position.copy(v);
      sun.position.copy(v).add(new T.Vector3(-64, 38 - dusk * 14, 49));
      sun.intensity = 4.15 - 3.15 * dusk;
      fill.intensity = 1.09 - 0.41 * dusk;
      fog.color.set(0xffd7ac).lerp(new T.Color(0x9386ac), dusk);
      fog.density = map ? 0 : 0.00198;
    },
    dispose() {
      env.dispose();
      sun.dispose();
    },
  };
}
