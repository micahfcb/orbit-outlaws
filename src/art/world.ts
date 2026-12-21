import * as T from "three";
import { THEMES } from "./themes";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Arena } from "../game";
function canvasTexture(
  w: number,
  h: number,
  paint: (c: CanvasRenderingContext2D) => void,
) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
function random(seed = 123) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export function createSky() {
  const root = new T.Group();
  const rand = random(1287);
  const nebula = canvasTexture(1536, 768, (c) => {
    c.fillStyle = "#05091b";
    c.fillRect(0, 0, 1536, 768);
    for (let i = 0; i < 45; i++) {
      const x = 780 + rand() * 600,
        y = 90 + rand() * 480,
        r = 70 + rand() * 220,
        g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, i % 2 ? "rgba(61,48,136,.24)" : "rgba(18,117,153,.18)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 1500; i++) {
      const x = rand() * 1536,
        y = rand() * 768;
      c.fillStyle = `rgba(196,225,255,${0.1 + rand() * 0.8})`;
      const s = rand() < 0.02 ? 2 : 0.65;
      c.fillRect(x, y, s, s);
    }
  });
  const sky = new T.Mesh(
    new T.SphereGeometry(480, 40, 24),
    new T.MeshBasicMaterial({
      map: nebula,
      side: T.BackSide,
      depthWrite: false,
    }),
  );
  root.add(sky);
  const starPositions = new Float32Array(360 * 3);
  const starColors = new Float32Array(360 * 3);
  for (let i = 0; i < 360; i++) {
    const azimuth = rand() * Math.PI * 2;
    const elevation = (rand() - 0.32) * 0.8;
    starPositions.set(
      [Math.sin(azimuth) * 380, elevation * 380, Math.cos(azimuth) * 380],
      i * 3,
    );
    const color = new T.Color(
      i % 8 === 0 ? 0x67d6ff : i % 7 === 0 ? 0xffc79e : 0xdbe6ff,
    );
    starColors.set([color.r, color.g, color.b], i * 3);
  }
  const starGeometry = new T.BufferGeometry();
  starGeometry.setAttribute(
    "position",
    new T.BufferAttribute(starPositions, 3),
  );
  starGeometry.setAttribute("color", new T.BufferAttribute(starColors, 3));
  const stars = new T.Points(
    starGeometry,
    new T.PointsMaterial({
      size: 1.8,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    }),
  );
  root.add(stars);
  const planetTex = canvasTexture(1024, 512, (c) => {
    const image = c.createImageData(1024, 512);
    for (let y = 0; y < 512; y++)
      for (let x = 0; x < 1024; x++) {
        const wave =
          Math.sin(y * 0.095 + Math.sin(x * 0.015 + y * 0.013) * 1.5) +
          0.4 * Math.sin(y * 0.39 + Math.cos(x * 0.009) * 2) +
          0.2 * Math.sin(y * 0.9 + x * 0.025);
        const t = (wave + 1.6) / 3.2;
        const k = (y * 1024 + x) * 4;
        image.data[k] = 53 + t * 72;
        image.data[k + 1] = 63 + t * 52;
        image.data[k + 2] = 106 + t * 76;
        image.data[k + 3] = 255;
      }
    c.putImageData(image, 0, 0);
  });
  const planet = new T.Group();
  planet.position.set(-37, 49, -137);
  planet.rotation.z = -0.28;
  root.add(planet);
  const globe = new T.Mesh(
    new T.SphereGeometry(33, 64, 40),
    new T.MeshStandardMaterial({
      map: planetTex,
      roughness: 1,
      metalness: 0.03,
    }),
  );
  planet.add(globe);
  const atmosphere = new T.Mesh(
    new T.SphereGeometry(33.6, 48, 32),
    new T.ShaderMaterial({
      uniforms: {
        color: {
          value: new T.Color(0x6f91ff),
        },
      },
      vertexShader:
        "varying vec3 n;varying vec3 v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}",
      fragmentShader:
        "varying vec3 n;varying vec3 v;uniform vec3 color;void main(){float a=pow(1.-abs(dot(n,v)),4.);gl_FragColor=vec4(color,a*.52);}",
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  planet.add(atmosphere);
  const ringsTex = canvasTexture(512, 16, (c) => {
    for (let x = 0; x < 512; x++) {
      const t = x / 512,
        b = 0.28 + 0.55 * rand(),
        a = t < 0.07 || t > 0.95 ? 0.08 : t > 0.51 && t < 0.56 ? 0 : b;
      c.fillStyle = `rgba(165,189,227,${a})`;
      c.fillRect(x, 0, 1, 16);
    }
  });
  const ringGeo = new T.RingGeometry(40, 55, 160, 1);
  const uv = ringGeo.attributes.uv;
  const pos = ringGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    uv.setXY(i, (r - 40) / 15, 0.5);
  }
  uv.needsUpdate = true;
  const rings = new T.Mesh(
    ringGeo,
    new T.MeshBasicMaterial({
      map: ringsTex,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      opacity: 0.66,
    }),
  );
  rings.rotation.x = 0.75;
  planet.add(rings);
  const moon = new T.Mesh(
    new T.SphereGeometry(6, 24, 16),
    new T.MeshStandardMaterial({
      color: 0x8295bc,
      roughness: 1,
    }),
  );
  moon.position.set(76, 36, -125);
  root.add(moon);
  // Distant broken orbital highways, deliberately sparse so the driving line stays readable.
  for (let i = 0; i < 3; i++) {
    const arc = new T.Mesh(
      new T.TorusGeometry(105 + i * 12, 0.14, 4, 120, Math.PI * 0.75),
      new T.MeshBasicMaterial({
        color: 0x2b4263,
        transparent: true,
        opacity: 0.38,
      }),
    );
    arc.position.set(0, -35, -90);
    arc.rotation.set(0.2 + i * 0.18, 0.25, -0.25);
    root.add(arc);
  }
  return {
    root,
    planet,
  };
}
export function createLaunchPad() {
  const root = new T.Group();
  const metal = new T.MeshStandardMaterial({
    color: 0x142338,
    metalness: 0.7,
    roughness: 0.38,
  });
  const base = new T.Mesh(new T.CylinderGeometry(3.6, 3.2, 0.35, 80), metal);
  base.position.y = -0.19;
  root.add(base);
  const top = new T.Mesh(
    new T.CylinderGeometry(3.35, 3.35, 0.035, 80),
    new T.MeshStandardMaterial({
      color: 0x20314a,
      metalness: 0.68,
      roughness: 0.33,
    }),
  );
  top.position.y = 0.005;
  root.add(top);
  for (const [r, c, t] of [
    [3.43, 0x46faff, 0.038],
    [3.57, 0x24496c, 0.045],
    [2.92, 0x557285, 0.012],
  ] as const) {
    const tor = new T.Mesh(
      new T.TorusGeometry(r, t, 8, 96),
      new T.MeshBasicMaterial({
        color: c,
      }),
    );
    tor.rotation.x = Math.PI / 2;
    tor.position.y = 0.03;
    root.add(tor);
  }
  const marks = new T.InstancedMesh(
    new T.BoxGeometry(0.055, 0.014, 0.28),
    new T.MeshBasicMaterial({
      color: 0x9cc5d2,
    }),
    60,
  );
  const dummy = new T.Object3D();
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    dummy.position.set(Math.sin(a) * 3.17, 0.035, Math.cos(a) * 3.17);
    dummy.rotation.y = a;
    dummy.updateMatrix();
    marks.setMatrixAt(i, dummy.matrix);
  }
  root.add(marks);
  for (let i = 0; i < 3; i++) {
    const line = new T.Mesh(
      new T.BoxGeometry(0.07, 0.015, 3.8),
      new T.MeshBasicMaterial({
        color: 0x345572,
      }),
    );
    line.position.set((i - 1) * 0.35, 0.03, 0);
    root.add(line);
  }
  return root;
}
function floorTexture(arena: Arena) {
  const theme = THEMES[arena];
  const icy = theme.kind === "ice";
  return canvasTexture(1024, 1024, (c) => {
    const rand = random(42);
    c.fillStyle = theme.floor;
    c.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 28000; i++) {
      const n = Math.floor(rand() * 50);
      c.fillStyle = `rgba(${110 + n},${140 + n},${160 + n},${rand() * 0.055})`;
      c.fillRect(rand() * 1024, rand() * 1024, 1 + rand() * 6, 1 + rand() * 3);
    }
    c.strokeStyle = icy ? "rgba(220,255,255,.2)" : "rgba(4,9,19,.7)";
    c.lineWidth = 4;
    for (let i = 0; i < 16; i++) {
      c.beginPath();
      c.moveTo(i * 64, 0);
      c.lineTo(i * 64, 1024);
      c.stroke();
      c.beginPath();
      c.moveTo(0, i * 64);
      c.lineTo(1024, i * 64);
      c.stroke();
    }
    c.lineWidth = 1;
    c.strokeStyle = "rgba(143,187,207,.18)";
    for (let i = 0; i < 16; i++) {
      c.beginPath();
      c.moveTo(i * 64 + 4, 0);
      c.lineTo(i * 64 + 4, 1024);
      c.stroke();
    }
    if (arena === "meteor") {
      for (let i = 0; i < 45; i++) {
        const x = rand() * 1024,
          y = rand() * 1024,
          r = rand() * 21 + 8;
        c.strokeStyle = "rgba(18,10,14,.4)";
        c.lineWidth = 3;
        c.beginPath();
        c.ellipse(x, y, r, r * 0.7, rand(), 0, Math.PI * 2);
        c.stroke();
      }
    }
    if (arena === "comet" || arena === "eclipse") {
      c.strokeStyle =
        arena === "comet" ? "rgba(255,130,223,.3)" : "rgba(186,119,255,.25)";
      c.lineWidth = 8;
      for (let i = 0; i < 12; i++) {
        c.beginPath();
        c.moveTo(i * 92, 0);
        c.lineTo(i * 92 + 300, 1024);
        c.stroke();
      }
    }
    if (arena === "reactor" || arena === "core" || arena === "void") {
      c.strokeStyle =
        arena === "reactor"
          ? "rgba(175,255,67,.27)"
          : arena === "core"
            ? "rgba(255,153,211,.28)"
            : "rgba(255,59,90,.28)";
      c.lineWidth = 2;
      for (let i = 0; i < 80; i++) {
        const x = rand() * 1024,
          y = rand() * 1024;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + 40, y);
        c.lineTo(x + 65, y + 25);
        c.lineTo(x + 110, y + 25);
        c.stroke();
      }
    }
    if (icy) {
      c.strokeStyle = "rgba(223,251,255,.24)";
      c.lineWidth = 1;
      for (let i = 0; i < 25; i++) {
        let x = rand() * 1024,
          y = rand() * 1024;
        c.beginPath();
        c.moveTo(x, y);
        for (let j = 0; j < 5; j++) {
          x += rand() * 90 - 45;
          y += rand() * 60;
          c.lineTo(x, y);
        }
        c.stroke();
      }
    }
  });
}
export function createArena(
  arena: Arena,
  walls: boolean,
  outer: number,
  inner: number,
) {
  const root = new T.Group();
  const theme = THEMES[arena],
    icy = theme.kind === "ice";
  const tex = floorTexture(arena);
  tex.anisotropy = 8;
  const g = new T.RingGeometry(inner, outer, 160, 1);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position,
    uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++)
    uv.setXY(
      i,
      pos.getX(i) / (outer * 2) + 0.5,
      pos.getZ(i) / (outer * 2) + 0.5,
    );
  const floor = new T.Mesh(
    g,
    new T.MeshBasicMaterial({
      map: tex,
      color: icy ? 0xe2f7ff : 0xcbd7ee,
    }),
  );
  floor.receiveShadow = true;
  root.add(floor);
  const edgeMat = new T.MeshStandardMaterial({
    color: 0x142032,
    roughness: 0.78,
    metalness: 0.4,
  });
  for (const r of [outer, ...(inner ? [inner] : [])]) {
    const side = new T.Mesh(
      new T.CylinderGeometry(r, r, 0.85, 160, 1, true),
      edgeMat,
    );
    side.position.y = -0.43;
    root.add(side);
    for (const y of [0.035, -0.6]) {
      const ring = new T.Mesh(
        new T.TorusGeometry(r, y === 0.035 ? 0.08 : 0.045, 5, 160),
        new T.MeshBasicMaterial({
          color: theme.rim,
        }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = y;
      root.add(ring);
    }
    const count = Math.floor(r * 1.8);
    const markers = new T.InstancedMesh(
      new T.BoxGeometry(0.64, 0.025, 0.25),
      new T.MeshBasicMaterial({
        color: theme.bright,
      }),
      count,
    );
    const d = new T.Object3D();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      d.position.set(
        Math.sin(a) * (r + (r === outer ? -0.55 : 0.55)),
        0.035,
        Math.cos(a) * (r + (r === outer ? -0.55 : 0.55)),
      );
      d.rotation.y = a + 0.45;
      d.updateMatrix();
      markers.setMatrixAt(i, d.matrix);
    }
    root.add(markers);
    if (walls) {
      const rail = new T.Mesh(
        new T.CylinderGeometry(r, r, 1.1, 160, 1, true),
        new T.MeshStandardMaterial({
          color: 0x264158,
          transparent: true,
          opacity: 0.75,
          side: T.DoubleSide,
          metalness: 0.6,
          roughness: 0.4,
        }),
      );
      rail.position.y = 0.55;
      root.add(rail);
      const railTop = new T.Mesh(
        new T.TorusGeometry(r, 0.1, 6, 160),
        new T.MeshBasicMaterial({
          color: theme.rim,
        }),
      );
      railTop.rotation.x = Math.PI / 2;
      railTop.position.y = 1.1;
      root.add(railTop);
      const posts = new T.InstancedMesh(
        new T.BoxGeometry(0.18, 1.2, 0.18),
        edgeMat,
        count,
      );
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        d.position.set(Math.sin(a) * r, 0.6, Math.cos(a) * r);
        d.rotation.y = a;
        d.updateMatrix();
        posts.setMatrixAt(i, d.matrix);
      }
      root.add(posts);
    }
  }
  // Lane orbits and directional chevrons create scale without obscuring the cars.
  const laneMat = new T.MeshBasicMaterial({
    color: theme.rim,
    transparent: true,
    opacity: 0.23,
    side: T.DoubleSide,
  });
  for (const r of [inner + 5, (inner + outer) / 2, outer - 5]) {
    const ring = new T.Mesh(
      new T.RingGeometry(r - 0.035, r + 0.035, 160),
      laneMat,
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.013;
    root.add(ring);
  }
  const arrowShape = new T.Shape();
  arrowShape.moveTo(-0.7, -0.6);
  arrowShape.lineTo(0, 0.1);
  arrowShape.lineTo(0.7, -0.6);
  arrowShape.lineTo(0.7, 0);
  arrowShape.lineTo(0, 0.7);
  arrowShape.lineTo(-0.7, 0);
  arrowShape.closePath();
  const arrowGeo = new T.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(-Math.PI / 2);
  const arrows = new T.InstancedMesh(
    arrowGeo,
    new T.MeshBasicMaterial({
      color: theme.bright,
      transparent: true,
      opacity: 0.43,
      side: T.DoubleSide,
    }),
    24,
  );
  const d = new T.Object3D();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    d.position.set(
      (Math.sin(a) * (inner + outer)) / 2,
      0.022,
      (Math.cos(a) * (inner + outer)) / 2,
    );
    d.rotation.y = a + Math.PI / 2;
    d.updateMatrix();
    arrows.setMatrixAt(i, d.matrix);
  }
  root.add(arrows);
  // Suspended rock islands below the circuit anchor it in the space setting.
  const rocks = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshStandardMaterial({
      color: theme.rock,
      roughness: 0.9,
    }),
    32,
  );
  const rand = random(72);
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2,
      r = outer + 5 + rand() * 20;
    d.position.set(Math.sin(a) * r, -6 - rand() * 15, Math.cos(a) * r);
    d.scale.set(1 + rand() * 4, 1 + rand() * 6, 1 + rand() * 4);
    d.rotation.set(rand(), rand(), rand());
    d.updateMatrix();
    rocks.setMatrixAt(i, d.matrix);
  }
  root.add(rocks);
  root.add(createPerimeter(arena, outer));
  let lava: T.Mesh | null = null;
  if (inner > 0) {
    const m = new T.ShaderMaterial({
      uniforms: {
        time: {
          value: 0,
        },
        dark: { value: new T.Color(theme.pit) },
        bright: { value: new T.Color(theme.bright) },
      },
      vertexShader:
        "varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec2 p;uniform float time;uniform vec3 dark;uniform vec3 bright;void main(){vec2 q=p*.24;float n=sin(q.x*2.+sin(q.y*2.+time*.2))+sin(q.y*3.+sin(q.x*3.-time*.14));float veins=pow(max(0.,1.-abs(n)),9.);vec3 c=mix(dark*.55,bright,veins);c+=dark*.25*(sin(q.x+q.y)+1.);gl_FragColor=vec4(c,1.);}",
      side: T.DoubleSide,
    });
    lava = new T.Mesh(new T.CircleGeometry(inner - 0.08, 96), m);
    lava.rotation.x = -Math.PI / 2;
    lava.position.y = -2;
    root.add(lava);
    const glow = new T.Mesh(
      new T.CircleGeometry(inner + 0.1, 80),
      new T.MeshBasicMaterial({
        color: theme.rim,
        transparent: true,
        opacity: 0.12,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = -0.9;
    root.add(glow);
  }
  return {
    root,
    lava,
  };
}

/** Crack geometry covers the complete ring scheduled to fall next. */
export function createWarningStrip() {
  const geometry = new T.RingGeometry(0, 1, 160, 1);
  geometry.rotateX(-Math.PI / 2);
  const material = new T.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      inner: { value: 0.9 },
      radius: { value: 38 },
    },
    vertexShader: `varying vec2 p;
      void main() { p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 p;
      uniform float time; uniform float inner; uniform float radius;
      void main() {
        float r = length(p);
        if (r < inner) discard;
        vec2 q = p * radius * .52;
        float vertical = abs(fract(q.x + sin(q.y * 8.) * .075) - .5);
        float horizontal = abs(fract(q.y + sin(q.x * 6.) * .09) - .5);
        float diagonal = abs(fract(q.x * .7 + q.y + sin(q.x * 5.) * .05) - .5);
        float fracture = 1. - smoothstep(.008, .035, min(min(vertical, horizontal), diagonal));
        float pulse = .65 + sin(time * 9.) * .25;
        float edge = 1. - smoothstep(0., .012, r - inner);
        vec3 color = mix(vec3(1., .19, .025), vec3(1., .8, .22), fracture);
        gl_FragColor = vec4(color, (.09 + fracture * .8 + edge * .55) * pulse);
      }`,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.position.y = 0.065;
  return mesh;
}

/** Perimeter sculpture stays outside the drive line and uses one draw call. */
function createPerimeter(arena: Arena, outer: number) {
  const root = new T.Group();
  const theme = THEMES[arena],
    icy = theme.kind === "ice";
  const rand = random(982 + Object.keys(THEMES).indexOf(arena) * 763);
  const dummy = new T.Object3D();
  const count = icy ? 78 : 36;
  let geometry = icy
    ? mergeGeometries([
        new T.CylinderGeometry(0.5, 0.85, 0.75, 5, 1).translate(0, 0.375, 0),
        new T.ConeGeometry(0.5, 0.32, 5, 1).translate(0, 0.91, 0),
      ])!
    : new T.DodecahedronGeometry(1, 0).scale(1, 0.7, 1).translate(0, 0.7, 0);
  if (theme.kind === "industrial")
    geometry = new T.CylinderGeometry(0.68, 1, 1, 6, 1).translate(0, 0.5, 0);
  if (theme.kind === "arches")
    geometry = new T.TorusGeometry(1, 0.045, 5, 24, Math.PI);
  if (arena === "glacier") {
    geometry.dispose();
    geometry = new T.CylinderGeometry(0.75, 1, 1, 6).translate(0, 0.5, 0);
  }
  if (arena === "frost") {
    geometry.scale(0.7, 1.3, 0.7);
  }
  if (arena === "reactor") {
    geometry.dispose();
    geometry = mergeGeometries([
      new T.CylinderGeometry(0.6, 0.8, 1, 8).translate(0, 0.5, 0),
      new T.TorusGeometry(0.72, 0.11, 5, 16)
        .rotateX(Math.PI / 2)
        .translate(0, 0.8, 0),
      new T.TorusGeometry(0.72, 0.11, 5, 16)
        .rotateX(Math.PI / 2)
        .translate(0, 0.25, 0),
    ])!;
  }
  if (arena === "core") {
    geometry.dispose();
    geometry = mergeGeometries([
      new T.CylinderGeometry(0.17, 0.45, 0.7, 8)
        .toNonIndexed()
        .translate(0, 0.35, 0),
      new T.IcosahedronGeometry(0.5, 1).translate(0, 1, 0),
    ])!;
  }
  if (arena === "void") {
    geometry.dispose();
    geometry = mergeGeometries([
      new T.BoxGeometry(0.12, 1, 0.12).translate(-0.5, 0.5, 0),
      new T.BoxGeometry(0.12, 1, 0.12).translate(0.5, 0.5, 0),
      new T.BoxGeometry(1.1, 0.12, 0.12).translate(0, 1, 0),
    ])!;
  }
  const fissures = canvasTexture(256, 512, (c) => {
    c.fillStyle = "#000";
    c.fillRect(0, 0, 256, 512);
    c.lineCap = "round";
    for (let line = 0; line < 9; line++) {
      let x = rand() * 256;
      c.beginPath();
      c.moveTo(x, 0);
      for (let y = 0; y < 550; y += 38) {
        x += (rand() - 0.5) * 42;
        c.lineTo(x, y);
        if (line % 3 === 0) {
          c.lineTo(x + 13, y + 8);
          c.moveTo(x, y);
        }
      }
      c.strokeStyle = icy ? "#408bba" : new T.Color(theme.rim).getStyle();
      c.lineWidth = icy ? 1.5 : 4;
      c.stroke();
      c.strokeStyle = new T.Color(theme.bright).getStyle();
      c.lineWidth = 1;
      c.stroke();
    }
  });
  const material = new T.MeshStandardMaterial({
    color: theme.rock,
    emissive: theme.rim,
    emissiveMap: fissures,
    emissiveIntensity: icy ? 0.6 : 1.4,
    roughness: icy ? 0.22 : 0.8,
    metalness: icy ? 0.38 : 0.15,
    flatShading: true,
  });
  // A subtle distance fade prevents an exterior sculpture from blocking a chase camera.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying float decorDistance;\n" + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <project_vertex>",
      `
      #include <project_vertex>
      decorDistance = -mvPosition.z;
    `,
    );
    shader.fragmentShader =
      "varying float decorDistance;\n" + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <clipping_planes_fragment>",
      `
      #include <clipping_planes_fragment>
      if (decorDistance < 11.) discard;
    `,
    );
  };
  const sculptures = new T.InstancedMesh(geometry, material, count);
  for (let i = 0; i < count; i++) {
    const cluster = Math.floor(i / 3),
      a =
        (cluster / Math.ceil(count / 3)) * Math.PI * 2 + ((i % 3) - 1) * 0.025;
    const r = outer + 9 + rand() * 15;
    const height = icy
      ? 4 + rand() * 11
      : theme.kind === "asteroid"
        ? 2 + rand() * 4
        : 4 + rand() * 9;
    const width = icy ? 0.7 + rand() * 1.3 : 1.2 + rand() * 2.5;
    dummy.position.set(Math.sin(a) * r, -2.5, Math.cos(a) * r);
    dummy.scale.set(
      width * (arena === "glacier" ? 2 : 1),
      height * (arena === "glacier" ? 0.45 : 1),
      width * (arena === "glacier" ? 1.8 : 0.72),
    );
    dummy.rotation.set((rand() - 0.5) * 0.42, a, (rand() - 0.5) * 0.45);
    if (theme.kind === "arches") {
      dummy.scale.set(4.5, 5.5, 4.5);
      dummy.rotation.set(0, a, 0);
      dummy.position.y = -1;
    }
    if (theme.kind === "asteroid") {
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.position.y = -2 + rand() * 7;
    }
    dummy.updateMatrix();
    sculptures.setMatrixAt(i, dummy.matrix);
    sculptures.setColorAt(
      i,
      new T.Color(icy ? [0xbef6ff, 0x84c9e6, 0xe8e5ff][i % 3] : theme.bright),
    );
  }
  root.add(sculptures);
  return root;
}
