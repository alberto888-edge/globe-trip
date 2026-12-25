// The look of the planet: sunlight, atmosphere, clouds, stars, and the thin lines drawn
// on top of it. GlobeCanvas owns the behaviour (camera, tiles, markers); this file only
// decides how things are painted.
//
// Everything is lit by one sun that travels with the camera, up and to the left, so the
// place you are looking at is always in daylight and the far edge falls into shade. That
// falloff is what makes the globe read as a ball instead of a flat, evenly lit sticker.
import * as THREE from "three";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

export type Sky = "day" | "night"; // the page behind the globe: white chart or deep space

export interface LookUniforms {
  uSun: { value: THREE.Vector3 };
  uShade: { value: number };  // 0 = flat light (close up), 1 = full day/shade falloff
  uNight: { value: number };  // 0 = white page, 1 = space
  uClouds: { value: number }; // cloud opacity, fades out as you zoom in
  uCloudShift: { value: number }; // slow drift, in turns of longitude
  uCloudMap: { value: THREE.Texture };
  uNightMap: { value: THREE.Texture };
}

/** Declared next to the ocean's own uniforms, before main(). */
export const LIGHT_UNIFORMS = `
uniform vec3 uSun;
uniform float uShade;
uniform float uNight;
uniform float uClouds;
uniform float uCloudShift;
uniform sampler2D uCloudMap;
uniform sampler2D uNightMap;
varying vec3 vWorldGlobe;
`;

/**
 * Replaces three's lighting result. Expects `gWater` and `gUv`, set by the ocean block.
 * All in linear light; three converts to sRGB right after.
 */
export const LIGHT_FRAGMENT = `
{
  vec3 n = normalize(vWorldGlobe);
  vec3 v = normalize(cameraPosition - vWorldGlobe);
  float sun = dot(n, uSun);
  float facing = clamp(dot(n, v), 0.0, 1.0);

  // Satellite photos are dark and a little grey: lift them and give back some colour.
  vec3 base = diffuseColor.rgb;
  float g = dot(base, vec3(0.2126, 0.7152, 0.0722));
  base = max(mix(vec3(g), base, mix(1.0, mix(0.90, 1.0, gWater), uShade)), vec3(0.0)) * mix(mix(1.14, 1.30, uShade), 0.95, gWater);
  base *= mix(vec3(1.0), vec3(1.07, 0.98, 0.93), uShade * (1.0 - gWater)); // warm, earthy land, as in NASA's Blue Marble

  base /= 1.0 + 0.55 * smoothstep(0.55, 1.2, g * 1.3); // snow keeps its texture instead of burning out

  // Soft terminator. On the white page the shade stays gentle; in space it goes dark.
  float day = smoothstep(-0.12, 0.66, sun);
  float floorLight = mix(0.42, 0.035, uNight);
  float light = mix(1.0, mix(floorLight, 1.12, day), uShade);
  vec3 tint = mix(vec3(1.0), mix(vec3(1.06, 0.80, 0.80), vec3(1.0), smoothstep(0.05, 0.5, sun)), uShade);

  // Clouds cast a faint shadow, sampled slightly towards the sun.
  vec2 cuv = vec2(gUv.x + uCloudShift, gUv.y);
  float shadow = texture2D(uCloudMap, cuv + vec2(0.0022, -0.0022)).r * uClouds;
  base *= 1.0 - 0.38 * shadow;

  vec3 col = base * light * tint;

  // Sunlight on water: a broad sheen with a tighter core.
  vec3 h = normalize(uSun + v);
  float nh = max(dot(n, h), 0.0);
  float glint = (pow(nh, 30.0) * 0.03 + pow(nh, 160.0) * 0.10) * gWater * uShade * day;
  col += vec3(1.0, 0.95, 0.86) * glint;

  // City lights in the shade, only in space.
  vec3 city = texture2D(uNightMap, gUv).rgb;
  float lamp = smoothstep(0.02, 0.16, city.r);
  col += vec3(1.0, 0.80, 0.56) * lamp * 1.9 * (1.0 - smoothstep(0.08, 0.50, sun)) * uShade * uNight;

  float cloud = texture2D(uCloudMap, cuv).r * uClouds;
  col = mix(col, vec3(0.96, 0.98, 1.0) * mix(0.06, 1.0, light) , cloud * 0.92);

  // Air: the thicker the slice of atmosphere you look through, the bluer it gets.
  float rim = pow(1.0 - facing, 4.4);
  vec3 air = mix(vec3(0.36, 0.56, 0.98), vec3(0.34, 0.46, 0.98), uNight);
  col = mix(col, air * mix(1.0, light, mix(0.35, 1.0, uNight)), rim * 0.58 * uShade);

  gl_FragColor.rgb = col;
}
`;

export function makeLook(): LookUniforms {
  const loader = new THREE.TextureLoader();
  const tex = (url: string, srgb: boolean) => {
    const t = loader.load(url);
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return {
    uSun: { value: new THREE.Vector3(-0.5, 0.5, 0.7).normalize() },
    uShade: { value: 1 },
    uNight: { value: 0 },
    uClouds: { value: 0.9 },
    uCloudShift: { value: 0 },
    uCloudMap: { value: tex("/textures/earth-clouds.jpg", false) },
    uNightMap: { value: tex("/textures/earth-night.jpg", true) },
  };
}

const R = 100;

// ---------------------------------------------------------------- atmosphere
// A thin shell of light. For each pixel we take how close its line of sight passes to the
// surface, and let the glow fall off exponentially from there, as real air does.
const AIR_VERTEX = `
varying vec3 vPos;
void main() {
  vPos = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`;
export const AIR_FRAGMENT = `
precision highp float;
uniform vec3 uSun;
uniform float uNight;
uniform float uAir;
varying vec3 vPos;
void main() {
  vec3 d = normalize(vPos - cameraPosition);
  vec3 p = cameraPosition - d * dot(cameraPosition, d);
  float h = max(length(p) - ${R}.0, 0.0) / ${R}.0;
  float lit = smoothstep(-0.75, 0.75, dot(normalize(p), uSun));
  float thin = exp(-h * 95.0), wide = exp(-h * 17.0) * (1.0 - smoothstep(0.12, 0.2, h));
  float a = (thin * 0.75 + wide * mix(0.24, 0.30, uNight)) * mix(mix(0.55, 0.05, uNight), 1.0, lit) * uAir;
  vec3 col = mix(vec3(0.28, 0.44, 1.0), vec3(0.60, 0.72, 1.0), thin);
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- stars
const STAR_VERTEX = `
attribute float aSize;
attribute vec3 aColor;
uniform float uDpr;
varying vec3 vColor;
void main() {
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uDpr;
}`;
const STAR_FRAGMENT = `
precision highp float;
uniform float uNight;
varying vec3 vColor;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(vColor, (1.0 - smoothstep(0.25, 1.0, r)) * uNight);
}`;

function makeStars(look: LookUniforms, dpr: number) {
  const N = 2600, pos: number[] = [], size: number[] = [], col: number[] = [];
  let seed = 7; // fixed, so the sky is the same every time
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const pole = new THREE.Vector3(0.45, 0.75, -0.3).normalize(), v = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    v.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
    if (v.lengthSq() > 1 || v.lengthSq() < 0.01) { i--; continue; }
    v.normalize();
    const band = i % 5 < 2; // two in five gather along the Milky Way
    if (band) v.addScaledVector(pole, -v.dot(pole) * (0.75 + rnd() * 0.25)).normalize();
    const m = Math.pow(rnd(), band ? 9 : 5);
    pos.push(v.x * 6000, v.y * 6000, v.z * 6000);
    size.push(1.1 + m * 2.4);
    const b = 0.28 + m * 0.72, warm = rnd();
    col.push(b * (warm > 0.8 ? 1 : 0.88), b * 0.92, b * (warm > 0.8 ? 0.82 : 1));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aSize", new THREE.Float32BufferAttribute(size, 1));
  geo.setAttribute("aColor", new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    vertexShader: STAR_VERTEX, fragmentShader: STAR_FRAGMENT, transparent: true, depthWrite: false,
    uniforms: { uNight: look.uNight, uDpr: { value: dpr } },
  });
  const stars = new THREE.Points(geo, mat);
  stars.frustumCulled = false;
  stars.renderOrder = -10;
  return stars;
}

/** Air and stars. Returns the function that takes them away again. */
export function addSky(scene: THREE.Object3D, look: LookUniforms, dpr: number): () => void {
  const air = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.22, 96, 64),
    new THREE.ShaderMaterial({
      vertexShader: AIR_VERTEX, fragmentShader: AIR_FRAGMENT, side: THREE.BackSide, transparent: true, depthWrite: false,
      uniforms: { uSun: look.uSun, uNight: look.uNight, uAir: look.uShade },
    }),
  );
  air.renderOrder = -5;
  air.raycast = () => {}; // taps go through to the globe
  const stars = makeStars(look, dpr);
  stars.raycast = () => {};
  scene.add(stars, air);
  return () => {
    scene.remove(stars, air);
    for (const o of [stars, air]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
  };
}

const right = new THREE.Vector3(), up = new THREE.Vector3(), out = new THREE.Vector3();
/** Keeps the sun over the viewer's left shoulder. Called once per frame. */
export function followCamera(look: LookUniforms, cam: THREE.Camera, seconds: number) {
  out.copy(cam.position).normalize();
  right.setFromMatrixColumn(cam.matrixWorld, 0);
  up.setFromMatrixColumn(cam.matrixWorld, 1);
  look.uSun.value.copy(out).multiplyScalar(0.64).addScaledVector(right, -0.72).addScaledVector(up, 0.34).normalize();
  look.uCloudShift.value = (seconds * 0.00006) % 1;
}

/** How much shading and cloud belong at this altitude (in globe radii). */
export function lookAt(look: LookUniforms, altitude: number) {
  const s = (a: number, b: number) => THREE.MathUtils.smoothstep(altitude, a, b);
  look.uShade.value = s(0.25, 1.3);
  look.uClouds.value = 0.72 * s(0.9, 2.0);
}

// ---------------------------------------------------------------- lines
// Widths here are in CSS pixels: multiplied by the pixel ratio, they look the same on any
// screen and at any zoom. (globe.gl's own arcs are tubes measured in degrees of the Earth,
// which is why routes turned into thick ropes as the camera came closer.)

/** Fades a line out as it turns away from the viewer, so the edge of the globe stays clean. */
function patchLine(mat: LineMaterial, fragment: string) {
  mat.vertexShader = mat.vertexShader
    .replace("void main() {", "varying float vFace;\nvoid main() {\n vec3 wp = ( position.y < 0.5 ) ? instanceStart : instanceEnd;\n vFace = dot( normalize( wp ), normalize( cameraPosition - wp ) );\n");
  mat.fragmentShader = mat.fragmentShader
    .replace("void main() {", "varying float vFace;\nuniform float uTime;\nuniform float uDraw;\nuniform float uSpark;\nvoid main() {")
    .replace("gl_FragColor = vec4( diffuseColor.rgb, alpha );", fragment);
  Object.assign(mat.uniforms, { uTime: { value: 0 }, uDraw: { value: 1 }, uSpark: { value: 0 } });
}

export const BORDER_WIDTH = 0.85; // CSS px
export function makeBorders(positions: number[]) {
  const geo = new LineSegmentsGeometry();
  geo.setPositions(positions);
  const mat = new LineMaterial({ color: 0xffffff, linewidth: BORDER_WIDTH, transparent: true, opacity: 0.5, depthWrite: false });
  patchLine(mat, "gl_FragColor = vec4( diffuseColor.rgb, alpha * smoothstep( 0.05, 0.45, vFace ) );");
  const mesh = new LineSegments2(geo, mat);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false; // one mesh wrapping the whole globe
  mesh.raycast = () => {};
  return { mesh, mat };
}
/** Whisper-thin from far away, clearer once a country fills the screen. */
export const borderOpacity = (altitude: number) => 0.62 - 0.36 * THREE.MathUtils.smoothstep(altitude, 0.5, 2.2);

export interface Leg { key: string; from: { lat: number; lng: number }; to: { lat: number; lng: number }; color: string; width: number; low?: boolean }
export interface LegMesh { group: THREE.Group; mats: LineMaterial[]; born: number }

type Coords = (lat: number, lng: number, alt: number) => { x: number; y: number; z: number };

/** One leg of a route: a soft glow, a fine bright line, and a light that runs along it. */
export function makeLeg(leg: Leg, coords: Coords, now: number): LegMesh {
  const vec = (p: { lat: number; lng: number }) => { const c = coords(p.lat, p.lng, 0); return new THREE.Vector3(c.x, c.y, c.z).normalize(); };
  const a = vec(leg.from), b = vec(leg.to);
  const angle = Math.max(1e-5, a.angleTo(b));
  const height = Math.min(0.32, angle * (leg.low ? 0.1 : 0.17));
  const N = Math.max(48, Math.ceil(angle * 90));
  const sin = Math.sin(angle);
  const pts: number[] = [], cols: number[] = [];
  let prev: number[] | null = null;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = a.clone().multiplyScalar(Math.sin((1 - t) * angle) / sin).addScaledVector(b, Math.sin(t * angle) / sin)
      .normalize().multiplyScalar(R * (1.0015 + height * 4 * t * (1 - t)));
    const cur = [p.x, p.y, p.z, t];
    if (prev) { pts.push(prev[0], prev[1], prev[2], p.x, p.y, p.z); cols.push(prev[3], 0, 0, t, 0, 0); }
    prev = cur;
  }
  const geo = new LineSegmentsGeometry();
  geo.setPositions(pts);
  geo.setColors(cols); // not a colour: x carries how far along the leg we are
  const group = new THREE.Group();
  const mats: LineMaterial[] = [];
  const rgb = new THREE.Color(leg.color);
  const layers = [{ w: leg.width * 4.2, a: 0.16, order: 3 }, { w: leg.width, a: 1, order: 4 }];
  for (const l of layers) {
    // vColor.x is the position along the leg; the line reveals itself up to uDraw
    const mat = new LineMaterial({ color: 0xffffff, linewidth: l.w, transparent: true, opacity: l.a, depthWrite: false, vertexColors: true });
    patchLine(mat, `
      float along = vColor.x;
      if ( along > uDraw ) discard;
      vec3 ink = vec3( ${rgb.r.toFixed(4)}, ${rgb.g.toFixed(4)}, ${rgb.b.toFixed(4)} );
      float head = fract( uTime ) * 1.5 - 0.1;
      float spark = exp( -pow( ( along - head ) * 11.0, 2.0 ) ) * uSpark;
      gl_FragColor = vec4( mix( ink, vec3( 1.0 ), spark * 0.85 ), alpha * ( 1.0 + spark ) );`);
    const mesh = new LineSegments2(geo, mat);
    mesh.renderOrder = l.order;
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    mats.push(mat);
    group.add(mesh);
  }
  return { group, mats, born: now };
}

export function tickLeg(leg: LegMesh, seconds: number, still: boolean) {
  const age = seconds - leg.born;
  const k = still ? 1 : Math.min(1, age / 1.1);
  for (const m of leg.mats) {
    m.uniforms.uDraw.value = k >= 1 ? 1.01 : 1 - Math.pow(1 - k, 3);
    m.uniforms.uTime.value = Math.max(0, age - 1.1) / 3.6;
    m.uniforms.uSpark.value = still || k < 1 ? 0 : 1;
  }
}

export function disposeLeg(leg: LegMesh) {
  leg.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  for (const m of leg.mats) m.dispose();
}
