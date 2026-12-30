#version 300 es
precision highp float;
uniform vec2 center;
uniform vec2 drift;
uniform vec3 click; // screen coordinates and normalized age
uniform vec4 panels[6]; // center and half size, in CSS pixels
uniform float time;
uniform float warm;
out vec4 color;

float square(float x) { return x*x; }
float gaussian(float x) { return exp(-x*x); }

vec2 hash(vec2 cell) {
  vec3 p = fract(cell.xyx * vec3(.1031, .1030, .0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.xx + p.yz) * p.zy);
}

// Two depths of fixed dust. Inverse displacement pulls points toward the cursor.
float dust(vec2 pos, float size, float depth) {
  vec2 grid = pos / size;
  vec2 seed = hash(floor(grid));
  float radius = length((fract(grid) - .15 - .7*seed) * size);
  float energy = .62 + .38*sin(time*3. + seed.x*48.);
  return energy * (gaussian(radius/depth) + .18*gaussian(radius/3.5));
}

void main() {
  vec2 local = vec2(gl_FragCoord.x, 448. - gl_FragCoord.y) - 224.;
  vec2 pos = center + local;
  float distanceToCursor = length(local);
  float falloff = 1. - smoothstep(38., 222., distanceToCursor);
  if (falloff <= 0.) discard;

  float edge = 500.;
  for (int i=0; i<6; i++) {
    vec2 d = abs(pos - panels[i].xy) - panels[i].zw + 4.;
    float border = length(max(d,0.)) + min(max(d.x,d.y),0.) - 4.;
    edge = min(edge, abs(border));
  }

  vec2 delta = pos - click.xy;
  float radius = length(delta);
  float age = clamp(click.z, 0., 1.);
  float wave = radius - 112.*(1.-square(1.-age));
  float pulse = (1.-age)*smoothstep(0.,.08,age);
  float ripple = pulse * (gaussian(wave/2.) + .42*gaussian((wave+8.)/4.));
  vec2 warp = delta / max(1.,radius) * (pulse*14.*gaussian(wave/12.));
  vec2 pull = local * (.37*gaussian(distanceToCursor/86.));
  float sparks = dust(pos + pull + warp + drift*.35, 26., 1.1)
               + dust(pos + pull*.5 + warp + drift*.8, 43., 1.45);

  float halo = gaussian(length(local + drift*.6)/100.);
  float sheen = gaussian((local.x + local.y*.56 + drift.x)/48.);
  float rim = gaussian(edge/1.15) + .23*gaussian(edge/9.);
  float light = falloff * (.105*halo + .05*sheen + .78*rim + .78*sparks + .67*ripple);
  vec3 tint = mix(vec3(.12,.78,1.), vec3(1.,.26,.32), warm);
  tint = mix(tint,vec3(1.),min(.8,.5*rim+.45*sparks+.45*ripple));
  color = vec4(tint, min(.93,light));
}
