/**
 * THE ONE PLACE THAT KNOWS THE SHAPE OF THE FLOOR, for shaders.
 *
 * Every floor shader asks `ground(p)` for distances and `groundHeight(p)` for the height. None of
 * them measures from the middle of the world or assumes that the floor lies at y = 0. To move to
 * another stage shape, replace the two bodies below (for example with reads from a texture of
 * the edge, phase and height grid) and keep the meaning of the fields.
 *
 * Patterns that are drawn around the middle on purpose (plates, painted rings, stars) stay in the
 * design of each arena in arena/floor.ts. They are paint, not shape.
 */

/** For vertex shaders. No uniforms, so it can go into any program. */
export const GROUND_HEIGHT = /* glsl */ `
/** Height of the floor at a place on the plan (world x, z). */
float groundHeight(vec2 p){ return 0.; }
`;

/** Declares uEdge, uPlan and uWarn itself. */
export const GROUND = /* glsl */ `
uniform vec4 uEdge,uPlan,uWarn;
struct Ground {
  float outer;  // metres to the outer edge as it is now, below 0 outside
  float inner;  // metres to the nearest pit, 99 if there is none
  float edge;   // the smaller of the two
  float along;  // metres along that edge, for marks that run beside it
  float falls;  // metres past the line where the floor breaks next. Above 0 falls, -99 = no warning
  float joint;  // metres to the nearest line where the floor can break, 99 = none
  float lane;   // metres across the main route, 0 on its centre line
  float run;    // metres along the main route
  float length; // length of the main route, so marks can close the loop evenly
};
Ground ground(vec2 p){
  Ground g; float r=length(p),a=atan(p.x,p.y);
  g.outer=uEdge.x-r; g.inner=uEdge.y>0.?r-uEdge.y:99.; g.edge=min(g.outer,g.inner);
  // Rounded to whole marks of 1.96 m, so the slanted marks close the ring.
  float R=g.outer<g.inner?uEdge.x:uEdge.y; g.along=a/6.2831853*floor(R*3.2)*1.9635;
  g.falls=uWarn.x>0.?r-uWarn.x:-99.;
  float k=(uPlan.x-r)/uPlan.y;
  g.joint=k>.5&&k<uPlan.w+.5?abs(fract(k+.5)-.5)*uPlan.y:99.;
  float mid=(uEdge.x+uEdge.y)*.5; g.lane=r-mid; g.run=a*mid; g.length=6.2831853*mid;
  return g;
}
`;
