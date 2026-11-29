import * as THREE from 'three';

// Authored source: commit 81772452, research/shanhai-ruins-v01/src/geometry.js.
// Only shanhai.settlement.ruin / abandoned is wired to live archived villages.

// Authored silhouettes, Y-up, ground pivot. Every component is flattened into
// one non-indexed, flat-normal geometry; UVs are semantic 8×8 cell centers.
class Sculpt {
  constructor() { this.p = []; this.uv = []; }
  tri(a, b, c, slot) {
    this.p.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) this.uv.push(((slot % 8) + .5) / 8, (Math.floor(slot / 8) + .5) / 8);
  }
  prism(points, depth, slot = 7, center = [0, 0, 0], rotation = 0) {
    let poly = points.map(p => new THREE.Vector2(...p));
    if (THREE.ShapeUtils.isClockWise(poly)) poly.reverse();
    const c = Math.cos(rotation), s = Math.sin(rotation);
    const at = (i, z) => [center[0] + poly[i].x * c + z * s, center[1] + poly[i].y, center[2] - poly[i].x * s + z * c];
    for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(poly, [])) {
      this.tri(at(a, depth / 2), at(b, depth / 2), at(d, depth / 2), slot);
      this.tri(at(d, -depth / 2), at(b, -depth / 2), at(a, -depth / 2), slot);
    }
    for (let i = 0; i < poly.length; i++) {
      const j = (i + 1) % poly.length;
      this.tri(at(i, -depth / 2), at(j, -depth / 2), at(j, depth / 2), slot);
      this.tri(at(i, -depth / 2), at(j, depth / 2), at(i, depth / 2), slot);
    }
  }
  box(x, y, z, w, h, d, slot = 7, rotation = 0) {
    this.prism([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]], d, slot, [x, y, z], rotation);
  }
  shard(x, y, z, w, h, d, slot = 7, rotation = 0) {
    this.prism([[-w / 2, 0], [w / 2, 0], [w * .21, h]], d, slot, [x, y, z], rotation);
  }
  finish(name) {
    const g = new THREE.BufferGeometry(); g.name = name;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals(); g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

function ruin(g, lod) {
  if (lod === 2) {
    g.prism([[-1.4, 0], [1.4, 0], [1.4, .33], [.2, .48], [-.4, .72], [-1.4, .96]], .16, 7, [0, 0, -.65]);
    return;
  }
  g.box(0, 0, 0, 3.25, .15, 2.3, 8);
  g.prism([[-1.4, 0], [-.35, 0], [-.35, .45], [-.66, 1.16], [-.9, 1.9], [-1.4, 1.78]], .16, 0, [0, .15, -.8]);
  g.prism([[-.75, 0], [.75, 0], [.75, .64], [.3, .8], [-.12, 1.3], [-.75, 1.62]], .18, 7, [-1.34, .15, -.05], Math.PI / 2);
  g.box(.55, .15, -.8, .18, .65, .2, 10);
  g.shard(.5, .15, .35, 1.25, .35, .65, 18, -.5);
  if (lod === 1) return;
  g.box(.15, .16, .81, 2.55, .18, .18, 8);
  g.box(-1.29, 1.25, -.15, .1, .48, .11, 10);
  g.box(-.57, .16, .3, .13, .13, 1.8, 10, -.62);
  g.shard(.85, .15, -.2, .61, .38, .5, 7, .7);
  g.shard(1.2, .15, .6, .48, .24, .38, 8, -.3);
  g.shard(-.3, .15, 1, .54, .18, .28, 7, .25);
  g.box(-1.22, 1, -.035, .04, .32, .5, 9);
  g.box(-.9, .15, -.63, .12, .7, .12, 10);
  g.shard(.4, .15, -.55, .3, .35, .25, 11);
}

export function buildHistoricalRuinGeometry(lod) {
  const geometry = new Sculpt();
  ruin(geometry, lod);
  return geometry.finish(`shanhai.settlement.ruin:abandoned:lod${lod}`);
}
