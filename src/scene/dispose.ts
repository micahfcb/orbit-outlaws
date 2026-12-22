import * as T from "three";

/** Frees every geometry, material, texture and instance buffer below an object. */
export function disposeObject(object: T.Object3D) {
  const materials = new Set<T.Material>();
  const textures = new Set<T.Texture>();
  object.traverse((o) => {
    // An InstancedMesh owns GPU buffers that geometry.dispose() does not free.
    if (o instanceof T.InstancedMesh) o.dispose();
    if (!(o instanceof T.Mesh || o instanceof T.Points || o instanceof T.Line))
      return;
    o.geometry.dispose();
    for (const m of [o.material].flat() as T.Material[]) materials.add(m);
  });
  for (const m of materials) {
    for (const v of Object.values(m))
      if (v instanceof T.Texture) textures.add(v);
    if (m instanceof T.ShaderMaterial)
      for (const u of Object.values(m.uniforms))
        if (u.value instanceof T.Texture) textures.add(u.value);
    m.dispose();
  }
  for (const t of textures) t.dispose();
}
