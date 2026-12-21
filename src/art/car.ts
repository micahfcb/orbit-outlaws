import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
const CYAN = 0x46faff;
const PALETTE = [
  0x46faff, 0xff466e, 0xffda37, 0xa78bff, 0x65ffad, 0xff9446, 0xf178ee,
  0xe5f6ff,
];
const NAMES = [
  "NOVA",
  "COMET",
  "TITAN",
  "ORBIT",
  "VIPER",
  "VOLT",
  "PHANTOM",
  "BLAZE",
];
const PAINT = [
  0xeef8ff, 0xffcc41, 0xe77d3d, 0xb195fb, 0x7bd769, 0x4dc6d5, 0x484d70,
  0xff5a66,
];
function decalTexture(id: number, color: string, model: number) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const x = c.getContext("2d")!;
  x.clearRect(0, 0, 512, 512);
  x.fillStyle = "#07152c";
  x.beginPath();
  x.moveTo(75, 30);
  x.lineTo(450, 30);
  x.lineTo(410, 460);
  x.lineTo(45, 460);
  x.closePath();
  x.fill();
  x.strokeStyle = color;
  x.lineWidth = 15;
  x.stroke();
  x.fillStyle = "#f5faff";
  x.font = "italic 900 225px Arial";
  x.textAlign = "center";
  x.fillText(String(id + 1).padStart(2, "0"), 252, 290);
  x.fillStyle = color;
  x.fillRect(110, 335, 280, 13);
  x.font = "bold 42px Arial";
  x.fillText(NAMES[model], 250, 408);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function panelShape(points: number[][], depth: number) {
  const s = new T.Shape();
  s.moveTo(points[0][0], -points[0][1]);
  for (const p of points.slice(1)) s.lineTo(p[0], -p[1]);
  s.closePath();
  const g = new T.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.09,
    bevelSegments: 2,
    steps: 1,
  });
  g.rotateX(-Math.PI / 2);
  return g;
}
export type Racer = {
  root: T.Group;
  flames: T.Mesh[];
  shield: T.Mesh;
  halo: T.Mesh;
  engine: T.MeshStandardMaterial;
  materials: (T.MeshStandardMaterial | T.MeshBasicMaterial)[];
  wreck: T.Group;
  fin: T.Mesh;
};
export function buildCar(
  id: number,
  team: number,
  teams: boolean,
  hero = false,
  model = id % 8,
): Racer {
  const root = new T.Group();
  const buckets = new Map<T.Material, T.BufferGeometry[]>();
  const accent = teams
    ? team === 0
      ? CYAN
      : 0xff466e
    : PALETTE[team % PALETTE.length];
  const paint = new T.MeshStandardMaterial({
    color: PAINT[model],
    metalness: 0.46,
    roughness: 0.27,
  });
  const trim = new T.MeshStandardMaterial({
    color: accent,
    metalness: 0.52,
    roughness: 0.25,
  });
  const dark = new T.MeshStandardMaterial({
    color: 0x101a2b,
    metalness: 0.6,
    roughness: 0.37,
  });
  const rubber = new T.MeshStandardMaterial({
    color: 0x080e1b,
    roughness: 0.88,
    metalness: 0.1,
  });
  const steel = new T.MeshStandardMaterial({
    color: 0x9cb3c4,
    metalness: 0.82,
    roughness: 0.26,
  });
  const glass = new T.MeshStandardMaterial({
    color: 0x092e4c,
    emissive: 0x0a516c,
    emissiveIntensity: 0.34,
    roughness: 0.12,
    metalness: 0.8,
  });
  const engine = new T.MeshStandardMaterial({
    color: accent,
    emissive: accent,
    emissiveIntensity: 3,
    roughness: 0.23,
    metalness: 0.35,
  });
  const light = new T.MeshStandardMaterial({
    color: 0xe1ffff,
    emissive: 0x9cffff,
    emissiveIntensity: 4,
  });
  function add(
    g: T.BufferGeometry,
    m: T.Material,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    g.rotateX(rx);
    g.rotateY(ry);
    g.rotateZ(rz);
    g.translate(x, y, z);
    const a = buckets.get(m) || [];
    a.push(g.index ? g.toNonIndexed() : g);
    buckets.set(m, a);
  }
  const box = (
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rz = 0,
  ) => add(new T.BoxGeometry(w, h, d), m, x, y, z, 0, 0, rz);
  const cyl = (
    m: T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
    l: number,
    axis: "x" | "z" | "y" = "z",
    r2 = r,
  ) =>
    add(
      new T.CylinderGeometry(r2, r, l, hero ? 32 : 16),
      m,
      x,
      y,
      z,
      axis === "z" ? Math.PI / 2 : 0,
      0,
      axis === "x" ? Math.PI / 2 : 0,
    );
  const tor = (
    m: T.Material,
    x: number,
    y: number,
    z: number,
    r: number,
    t: number,
    axis: "x" | "y" | "z" = "z",
  ) =>
    add(
      new T.TorusGeometry(r, t, hero ? 8 : 5, hero ? 40 : 24),
      m,
      x,
      y,
      z,
      axis === "y" ? Math.PI / 2 : 0,
      axis === "x" ? Math.PI / 2 : 0,
    );
  if (model === 0) {
    // A real wraparound rubber bumper surrounds the sculpted composite chassis.
    const hull = [
      [-0.99, -1.77],
      [0.99, -1.77],
      [1.35, -1.1],
      [1.34, 1.15],
      [0.97, 1.65],
      [-0.97, 1.65],
      [-1.34, 1.15],
      [-1.35, -1.1],
    ];
    add(panelShape(hull, 0.32), rubber, 0, 0.3, 0);
    add(
      panelShape(
        hull.map(([x, z]) => [x * 0.96, z * 0.96]),
        0.085,
      ),
      steel,
      0,
      0.63,
      0,
    );
    add(
      panelShape(
        hull.map(([x, z]) => [x * 0.94, z * 0.94]),
        0.12,
      ),
      dark,
      0,
      0.71,
      0,
    );
    add(
      panelShape(
        [
          [-0.85, -1.62],
          [0.85, -1.62],
          [1.12, -0.8],
          [0.89, 0.5],
          [-0.89, 0.5],
          [-1.12, -0.8],
        ],
        0.31,
      ),
      paint,
      0,
      0.8,
      0,
    );
    box(trim, 0, 1.225, -1.02, 0.27, 0.02, 1.2);
    box(dark, 0, 1.24, -1.03, 0.075, 0.012, 1.15);
    // Recessed front armor, framed by twin headlights.
    box(dark, 0, 0.91, -1.73, 1.23, 0.47, 0.22);

    for (const side of [-1, 1]) {
      box(light, side * 0.86, 1.02, -1.72, 0.37, 0.1, 0.065);
      box(trim, side * 1.09, 0.64, -1.14, 0.13, 0.045, 0.52);
      // Four visible tires, alloy hubs and inset neon center caps.
      for (const z of [-0.94, 1.04]) {
        cyl(rubber, side * 1.23, 0.51, z, 0.44, 0.4, "x");
        cyl(steel, side * 1.45, 0.51, z, 0.285, 0.045, "x");
        cyl(dark, side * 1.48, 0.51, z, 0.215, 0.055, "x");
        cyl(trim, side * 1.515, 0.51, z, 0.09, 0.055, "x");
        for (let j = 0; j < 5; j++) {
          const a = (j * Math.PI * 2) / 5;
          box(
            steel,
            side * 1.52,
            0.51 + Math.cos(a) * 0.135,
            z + Math.sin(a) * 0.135,
            0.025,
            0.065,
            0.09,
            a,
          );
        }
      }
      // Rear-mounted rocket turbines have concentric rings, nozzle vanes and hot cores.
      cyl(dark, side * 0.83, 1.08, 1.1, 0.42, 1.35);
      cyl(paint, side * 0.83, 1.08, 0.94, 0.43, 0.74);
      cyl(steel, side * 0.83, 1.08, 1.62, 0.37, 0.24);
      tor(engine, side * 0.83, 1.08, 1.77, 0.29, 0.057);
      cyl(dark, side * 0.83, 1.08, 1.78, 0.235, 0.03);
      cyl(engine, side * 0.83, 1.08, 1.8, 0.12, 0.035);
      for (let j = 0; j < 8; j++) {
        const a = (j * Math.PI) / 4;
        box(
          steel,
          side * 0.83 + Math.sin(a) * 0.34,
          1.08 + Math.cos(a) * 0.34,
          1.68,
          0.045,
          0.05,
          0.22,
          a,
        );
      }
      // Sidepods and cooling gills.
      box(paint, side * 1.05, 1.05, 0.1, 0.38, 0.34, 0.84);
      for (let j = 0; j < 4; j++)
        box(dark, side * 1.258, 1.12, -0.18 + j * 0.14, 0.035, 0.12, 0.075);
      box(trim, side * 1.1, 1.29, 0.24, 0.22, 0.055, 0.72);
      // Rear aero struts and split wings.
      box(steel, side * 0.91, 1.55, 1.04, 0.06, 0.55, 0.12);
      box(trim, side * 0.85, 1.85, 1.08, 0.81, 0.1, 0.47);
      box(dark, side * 1.25, 1.87, 1.08, 0.045, 0.26, 0.5);
    }
    // Recessed open cockpit, seat and silver roll hoop.
    box(dark, 0, 1.19, 0.15, 1.12, 0.3, 1.18);
    box(rubber, 0, 1.36, 0.52, 0.57, 0.43, 0.21);
    box(trim, 0, 1.57, 0.51, 0.55, 0.13, 0.2);
    const wind = new T.SphereGeometry(
      1,
      hero ? 32 : 18,
      12,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.53,
    );
    wind.scale(0.6, 0.45, 0.66);
    add(wind, glass, 0, 1.18, -0.16);
    tor(steel, 0, 1.3, 0.51, 0.51, 0.045);
    box(dark, 0, 1.01, 1.34, 0.54, 0.24, 0.43);
    // Pilot helmet visible through the cockpit, original comet crest.
    add(new T.SphereGeometry(0.22, 16, 12), trim, 0, 1.58, 0.19);
    box(glass, 0, 1.58, -0.015, 0.29, 0.1, 0.08);
    box(light, 0, 1.79, 0.19, 0.055, 0.02, 0.18);
    // Armor seams, fasteners, bumper segmentation, and titanium tow hooks.
    for (const x of [-0.74, 0.74])
      for (const z of [-1.36, -0.7]) cyl(steel, x, 1.23, z, 0.029, 0.015, "y");
    for (let j = 0; j < 7; j++)
      box(trim, -0.9 + j * 0.3, 0.5, -1.875, 0.16, 0.075, 0.018);

    box(dark, 0, 0.84, 1.7, 0.47, 0.16, 0.14);
  } else {
    const truck = model === 2,
      saucer = model === 3,
      buggy = model === 5,
      hotrod = model === 7;
    const low = model === 4 || model === 6;
    const width = truck ? 1.3 : saucer ? 1.45 : low ? 1.32 : 1.05;
    const bodyTop = truck ? 1.42 : low ? 0.77 : 1.03;
    const hull = low
      ? [
          [-0.7, -1.85],
          [0.7, -1.85],
          [1.35, 0.4],
          [1.25, 1.6],
          [-1.25, 1.6],
          [-1.35, 0.4],
        ]
      : [
          [-width, -1.65],
          [width, -1.65],
          [width, 1.5],
          [-width, 1.5],
        ];
    add(panelShape(hull, 0.23), rubber, 0, 0.3, 0);
    add(
      panelShape(
        hull.map(([x, z]) => [x * 0.98, z * 0.98]),
        0.06,
      ),
      trim,
      0,
      0.56,
      0,
    );
    if (saucer) {
      const disc = new T.SphereGeometry(1, hero ? 40 : 24, 12);
      disc.scale(1.47, 0.37, 1.65);
      add(disc, paint, 0, 0.88, 0);
      tor(engine, 0, 0.82, 0, 1.42, 0.045, "y");
      const dome = new T.SphereGeometry(1, 24, 12);
      dome.scale(0.65, 0.6, 0.75);
      add(dome, glass, 0, 1.12, 0);
      for (let j = 0; j < 12; j++) {
        const a = (j * Math.PI) / 6;
        cyl(trim, Math.sin(a) * 1.3, 1.04, Math.cos(a) * 1.45, 0.06, 0.04, "y");
      }
    } else if (truck) {
      box(paint, 0, 1.2, -0.65, 2.28, 1.25, 1.6);
      box(glass, 0, 1.63, -1.47, 1.87, 0.54, 0.035);
      box(paint, 0, 1.15, 1, 2.3, 0.75, 1.25);
      box(dark, 0, 1.56, 1, 1.85, 0.1, 0.95);
      box(trim, 0, 1.92, -0.55, 2.45, 0.15, 1.65);
      for (const side of [-1, 1]) {
        box(glass, side * 1.16, 1.58, -0.55, 0.025, 0.5, 0.9);
        cyl(steel, side * 0.9, 1.7, 0.4, 0.1, 0.7, "y");
        box(light, side * 0.72, 2.04, -1.3, 0.28, 0.09, 0.08);
      }
      box(dark, 0, 0.93, 1.64, 2.15, 0.4, 0.12);
    } else if (buggy) {
      box(dark, 0, 0.79, 0, 1.45, 0.35, 2.55);
      box(paint, 0, 1.04, 1.03, 1.48, 0.59, 0.8);
      box(rubber, 0, 1.08, 0.12, 0.56, 0.48, 0.6);
      for (const side of [-1, 1]) {
        cyl(steel, side * 0.66, 1.29, 0.2, 0.045, 1.7, "z");
        box(trim, side * 0.66, 1.42, 0.1, 0.09, 0.95, 0.09);
        box(steel, side * 0.66, 1.83, 0.15, 0.07, 0.07, 1.45);
        box(paint, side * 0.65, 0.87, -1.1, 0.5, 0.16, 0.7);
        for (let j = 0; j < 5; j++)
          tor(engine, side * 0.55, 1.3 + j * 0.1, 1.16, 0.15, 0.035, "y");
      }
      box(trim, 0, 1.85, 0.7, 1.39, 0.08, 0.08);
      box(glass, 0, 1.2, -0.66, 1.25, 0.25, 0.04);
    } else if (hotrod) {
      box(paint, 0, 0.94, -0.75, 1.19, 0.49, 1.9);
      box(paint, 0, 0.87, 1.03, 1.55, 0.57, 0.95);
      box(rubber, 0, 1.1, 0.55, 0.81, 0.45, 0.15);
      box(glass, 0, 1.3, 0.16, 0.98, 0.4, 0.06);
      box(steel, 0, 1.36, -0.8, 0.71, 0.38, 0.64);
      for (let j = 0; j < 3; j++)
        cyl(dark, (j - 1) * 0.21, 1.53, -1.13, 0.09, 0.09);
      for (const side of [-1, 1])
        for (let j = 0; j < 4; j++) {
          cyl(
            steel,
            side * (0.7 + j * 0.11),
            1.13 + j * 0.07,
            -0.1 + j * 0.15,
            0.065,
            0.55,
            "y",
          );
          tor(
            dark,
            side * (0.7 + j * 0.11),
            1.42 + j * 0.07,
            -0.1 + j * 0.15,
            0.045,
            0.02,
            "y",
          );
        }
    } else {
      const body = panelShape(
        hull.map(([x, z]) => [x * 0.86, z * 0.96]),
        low ? 0.12 : 0.3,
      );
      add(body, paint, 0, 0.68, 0);
      const canopy = new T.SphereGeometry(
        1,
        model === 6 ? 6 : 24,
        model === 6 ? 3 : 12,
      );
      canopy.scale(
        model === 1 ? 0.46 : 0.58,
        low ? 0.28 : 0.46,
        model === 1 ? 0.9 : 0.63,
      );
      add(canopy, glass, 0, bodyTop, 0.08);
      if (model === 1) {
        for (const side of [-1, 1]) {
          const fin = panelShape(
            [
              [0, -0.7],
              [0.13, -0.6],
              [0.7, 1.35],
              [0, 1.5],
            ],
            0.08,
          );
          add(fin, trim, side * 0.9, 1.12, 0.1, 0, 0, side * 0.5);
        }
        box(trim, 0, 1.38, 1.33, 2.3, 0.08, 0.38);
      } else if (model === 4) {
        box(dark, 0, 1.14, 1.23, 2.6, 0.09, 0.58);
        for (const side of [-1, 1])
          box(trim, side * 0.97, 0.95, 1.2, 0.06, 0.45, 0.12);
      } else {
        for (const side of [-1, 1]) {
          const wing = panelShape(
            [
              [0, -0.6],
              [side * 0.6, 0.8],
              [side * 0.55, 1.52],
              [0, 1.25],
            ],
            0.06,
          );
          add(wing, dark, side * 0.75, 0.9, 0);
        }
        box(trim, 0, 0.89, 1.65, 1.9, 0.06, 0.07);
      }
      box(trim, 0, bodyTop + 0.16, -1.15, 0.18, 0.03, 0.9);
    }
    if (!saucer)
      for (const side of [-1, 1])
        for (const z of truck ? [-1.05, 0.1, 1.15] : [-1.05, 1.08]) {
          const radius = truck
            ? 0.56
            : buggy
              ? 0.61
              : hotrod && z > 0
                ? 0.64
                : low
                  ? 0.35
                  : 0.43;
          cyl(rubber, side * 1.23, radius, z, radius, 0.4, "x");
          cyl(steel, side * 1.46, radius, z, radius * 0.6, 0.05, "x");
          cyl(trim, side * 1.5, radius, z, radius * 0.28, 0.065, "x");
          if (buggy)
            for (let j = 0; j < 9; j++) {
              const a = (j * Math.PI * 2) / 9;
              box(
                dark,
                side * 1.24,
                radius + Math.sin(a) * radius,
                z + Math.cos(a) * radius,
                0.43,
                0.12,
                0.15,
                a,
              );
            }
        }
    const outlets =
      model === 1
        ? [0]
        : saucer
          ? [-0.88, 0, 0.88]
          : model === 6
            ? [-0.65, 0.65]
            : [-0.83, 0.83];
    for (const x of outlets) {
      const r = model === 1 ? 0.43 : truck ? 0.26 : 0.3;
      cyl(dark, x, truck ? 0.91 : 0.86, 1.46, r + 0.08, 0.5);
      tor(engine, x, truck ? 0.91 : 0.86, 1.73, r, 0.055);
      cyl(engine, x, truck ? 0.91 : 0.86, 1.75, r * 0.4, 0.03);
    }
    // Every silhouette retains a readable team-colored rear chevron.
    box(dark, 0, 0.79, -1.75, 1.04, 0.4, 0.12);

    for (const side of [-1, 1]) {
      box(light, side * 0.77, low ? 0.8 : 1.05, -1.7, 0.28, 0.07, 0.06);
      box(trim, side * 0.45, 0.65, 1.78, 0.49, 0.08, 0.04, side * 0.35);
    }
  }
  // Reinforced front ram: a broad titanium impact plate and glowing fork tips.
  box(dark, 0, 0.75, -1.88, 2.42, 0.42, 0.24);
  box(steel, 0, 0.79, -2.02, 2.28, 0.24, 0.12);
  box(trim, 0, 0.64, -2.1, 2.15, 0.055, 0.05);
  for (const side of [-1, 1]) {
    box(dark, side * 0.97, 0.79, -2.04, 0.29, 0.39, 0.46);
    box(engine, side * 0.97, 0.8, -2.23, 0.12, 0.25, 0.2);
    box(steel, side * 0.53, 0.79, -2.1, 0.2, 0.25, 0.08, side * 0.38);
    // Small paired rear lamps identify the vulnerable tail from behind.
    box(dark, side * 0.58, 0.81, 1.83, 0.33, 0.19, 0.1);
    box(light, side * 0.58, 0.82, 1.9, 0.21, 0.07, 0.025);
    box(trim, side * 0.58, 0.73, 1.91, 0.21, 0.035, 0.02);
  }
  for (const [m, gs] of buckets) {
    const geometry = mergeGeometries(gs);
    if (geometry) {
      const mesh = new T.Mesh(geometry, m);
      mesh.castShadow = hero;
      mesh.receiveShadow = hero;
      root.add(mesh);
    }
    for (const g of gs) g.dispose();
  }
  const decal = decalTexture(id, new T.Color(accent).getStyle(), model);
  const decalMat = new T.MeshStandardMaterial({
    map: decal,
    transparent: true,
    roughness: 0.4,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const badge = new T.Mesh(new T.PlaneGeometry(0.57, 0.57), decalMat);
  badge.rotation.x = -Math.PI / 2;
  badge.position.set(
    0.48,
    model === 2
      ? 1.92
      : model === 0
        ? 1.23
        : model === 3
          ? 1.28
          : model === 4 || model === 6
            ? 0.93
            : 1.1,
    -1,
  );
  root.add(badge);
  for (const s of [-1, 1]) {
    const badge = new T.Mesh(new T.PlaneGeometry(0.47, 0.47), decalMat);
    badge.rotation.y = (s * Math.PI) / 2;
    badge.position.set(s * 1.29, model === 4 || model === 6 ? 0.79 : 1.05, 0.2);
    root.add(badge);
  }
  const rearBadge = new T.Mesh(new T.PlaneGeometry(0.44, 0.44), decalMat);
  rearBadge.position.set(0, model === 2 ? 1.13 : 0.83, 1.86);
  root.add(rearBadge);
  const flames: T.Mesh[] = [];
  const flameMat = new T.MeshBasicMaterial({
    color: CYAN,
    transparent: true,
    opacity: 0.8,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  for (const s of [-1, 1]) {
    const flame = new T.Mesh(
      new T.ConeGeometry(0.22, 1.8, 9, 1, true),
      flameMat,
    );
    flame.rotation.x = Math.PI / 2;
    flame.position.set(
      s * (model === 1 ? 0.16 : 0.83),
      model === 0 ? 1.08 : 0.86,
      2.55,
    );
    root.add(flame);
    flames.push(flame);
    const core = new T.Mesh(
      new T.ConeGeometry(0.1, 1.4, 8),
      new T.MeshBasicMaterial({
        color: 0xe6ffff,
      }),
    );
    core.rotation.x = Math.PI / 2;
    core.position.set(
      s * (model === 1 ? 0.16 : 0.83),
      model === 0 ? 1.08 : 0.86,
      2.36,
    );
    root.add(core);
    flames.push(core);
  }
  const shield = new T.Mesh(
    new T.SphereGeometry(2.05, 24, 16),
    new T.MeshBasicMaterial({
      color: accent,
      wireframe: true,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  );
  shield.scale.y = 0.67;
  shield.position.y = 0.8;
  shield.visible = false;
  root.add(shield);
  const halo = new T.Mesh(
    new T.RingGeometry(1.7, 1.77, 48),
    new T.MeshBasicMaterial({
      color: accent,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.035;
  root.add(halo);
  // Damage is kept in a separate collection so a wreck gains torn metal and exposed fire.
  const wreck = new T.Group();
  wreck.visible = false;
  root.add(wreck);
  const scorch = new T.MeshBasicMaterial({
    color: 0x090b12,
  });
  for (let j = 0; j < 7; j++) {
    const shard = new T.Mesh(new T.ConeGeometry(0.11, 0.65, 3), scorch);
    shard.position.set(Math.sin(j * 9) * 0.9, 1.17, Math.cos(j * 6) * 1.2);
    shard.rotation.set(j, 0.3, j * 0.2);
    wreck.add(shard);
  }
  const crackGeo = new T.BufferGeometry().setFromPoints([
    new T.Vector3(-0.7, 1.19, -1.5),
    new T.Vector3(-0.3, 1.2, -1.1),
    new T.Vector3(-0.5, 1.2, -0.9),
    new T.Vector3(0.1, 1.2, -0.6),
    new T.Vector3(0.3, 1.2, -0.3),
  ]);
  wreck.add(
    new T.Line(
      crackGeo,
      new T.LineBasicMaterial({
        color: 0xff8a2c,
      }),
    ),
  );
  for (let i = 0; i < 3; i++) {
    const fire = new T.Mesh(
      new T.ConeGeometry(0.11 + i * 0.015, 0.5 + i * 0.12, 5),
      new T.MeshBasicMaterial({
        color: i % 2 ? 0xffd458 : 0xff702c,
      }),
    );
    fire.position.set((i - 1) * 0.34, 1.39, -0.9 + i * 0.3);
    fire.rotation.z = (i - 1) * 0.2;
    wreck.add(fire);
  }
  const fin = new T.Mesh(new T.BoxGeometry(0.07, 0.56, 0.75), trim);
  fin.position.set(0, 1.39, 1.1);
  root.add(fin);
  const materials = [
    paint,
    trim,
    dark,
    rubber,
    steel,
    glass,
    engine,
    light,
    decalMat,
  ];
  return {
    root,
    flames,
    shield,
    halo,
    engine,
    materials,
    wreck,
    fin,
  };
}
