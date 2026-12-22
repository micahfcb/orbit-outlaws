import * as T from "three";

const triangle = new T.BufferGeometry();
triangle.setAttribute(
  "position",
  new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
);
const eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);

/** One full-screen draw. `vUv` runs from 0 to 1 over the target. */
export class Pass {
  readonly material: T.ShaderMaterial;
  private readonly mesh: T.Mesh;
  private readonly scene = new T.Scene();
  constructor(
    uniforms: Record<string, T.IUniform>,
    fragmentShader: string,
    options: Partial<T.ShaderMaterialParameters> = {},
  ) {
    this.material = new T.ShaderMaterial({
      uniforms,
      vertexShader:
        "varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      ...options,
    });
    this.mesh = new T.Mesh(triangle, this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }
  draw(
    renderer: T.WebGLRenderer,
    target: T.WebGLRenderTarget | null,
    face = 0,
  ) {
    renderer.setRenderTarget(target, face);
    renderer.render(this.scene, eye);
  }
  compile(renderer: T.WebGLRenderer) {
    return renderer.compileAsync(this.scene, eye);
  }
  dispose() {
    this.material.dispose();
  }
}
