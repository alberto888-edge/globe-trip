import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";

// The country borders are drawn with three's instanced fat lines, whose width is in
// drawing-buffer pixels and therefore depends on `resolution` being right. Getting it
// wrong doesn't throw and doesn't fail the build: it just draws the borders hundreds of
// times too thick, which is what shipped on 2026-10-01.

test("LineMaterial copia el vector de resolución: mutarlo después no llega al uniform", () => {
  const shared = new THREE.Vector2(1, 1);
  const m = new LineMaterial({ resolution: shared });
  shared.set(780, 1688); // lo que hacía el código roto
  assert.equal(m.resolution.x, 1, "si esto cambia, three ya guarda la referencia");
  assert.equal(m.resolution.y, 1);
  m.dispose();
});

test("escribir sobre el uniform vivo sí cambia el ancho efectivo", () => {
  const m = new LineMaterial({ linewidth: 1.8 });
  m.resolution.set(780, 1688);
  assert.equal(m.resolution.x, 780);
  assert.equal(m.resolution.y, 1688);
  // El shader divide el desplazamiento por resolution.y, así que dejarlo en 1 multiplica
  // el grosor por la altura del lienzo entera.
  assert.ok(m.resolution.y > 100, "una resolución sin fijar dibuja líneas gigantes");
  m.dispose();
});

test("fronteras y rutas: finas, y con el color y el desvanecido injertados", async () => {
  const { makeBorders, makeLeg, disposeLeg, BORDER_WIDTH } = await import("../components/globeLook");
  assert.ok(BORDER_WIDTH <= 1, "las fronteras no pasan de 1 px");
  const b = makeBorders([100, 0, 0, 0, 100, 0]);
  assert.ok(b.mat.fragmentShader.includes("vFace )"), "three ha cambiado LineMaterial: el injerto no entra");
  assert.ok(b.mat.vertexShader.includes("vFace = dot"));
  const unit = (lat: number, lng: number) => { const f = Math.PI / 180; return { x: Math.cos(lat * f) * Math.sin(lng * f), y: Math.sin(lat * f), z: Math.cos(lat * f) * Math.cos(lng * f) }; };
  const leg = makeLeg({ key: "k", from: { lat: 34.7, lng: 135.5 }, to: { lat: 35.7, lng: 139.7 }, color: "#f0b54e", width: 2 }, unit, 0);
  for (const m of leg.mats) assert.ok(m.fragmentShader.includes("uDraw ) discard"));
  const pos = (leg.group.children[0] as THREE.Mesh).geometry.getAttribute("instanceStart");
  for (let i = 0; i < pos.count; i++) assert.ok(Number.isFinite(pos.getX(i)));
  disposeLeg(leg);
});
