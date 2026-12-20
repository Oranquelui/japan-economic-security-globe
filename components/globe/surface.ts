import { CanvasTexture, Vector2 } from "three";
import { prefectureBoundaryCollection } from "../../lib/geo/prefecture-boundaries";

// One geographic mask for the shader and pointer picking. The channels hold
// prefecture number, land coverage and administrative edges, respectively.
export function prefectureMask() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 2600;
  const ctx = canvas.getContext("2d")!;
  const paths = prefectureBoundaryCollection.features.map(({ geometry, properties }) => {
    const path = new Path2D();
    for (const polygon of geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates) {
      for (const ring of polygon) {
        path.moveTo((ring[0][0]-122)*100,(48-ring[0][1])*100);
        for (const [lng, lat] of ring) path.lineTo((lng - 122) * 100, (48 - lat) * 100);
        path.closePath();
      }
    }
    const code = Number(properties.prefectureCode.slice(3));
    ctx.fillStyle = `rgb(${code * 5},255,0)`;
    ctx.fill(path, "evenodd");
    return { path, id: properties.entityId, code };
  });
  ctx.globalCompositeOperation = "lighter";
  ctx.lineWidth = 1.35;
  ctx.strokeStyle = "#0000ff";
  for (const { path } of paths) ctx.stroke(path);
  const texture = new CanvasTexture(canvas);
  return {
    texture,
    code: (id: string | null) => paths.find(p => p.id === id)?.code ?? -1,
    pick: (lng: number, lat: number) => paths.find(p =>
      ctx.isPointInPath(p.path, (lng - 122) * 100, (48 - lat) * 100, "evenodd")
    )?.id
  };
}

export const atmosphere = {
  uniforms: { center: { value: new Vector2() }, radius: { value: 1 }, size: { value: new Vector2() } },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 1., 1.); }
  `,
  fragmentShader: `
    uniform vec2 center, size;
    uniform float radius;
    varying vec2 vUv;
    void main() {
      float h = abs(length(vUv * size - center) - radius) / max(.55, size.y / 842.);
      vec3 glow = vec3(.02,.18,.43)*exp(-h/22.) + vec3(.07,.4,.85)*exp(-h/6.)
                + vec3(.7,.95,1.)*exp(-h/1.4);
      gl_FragColor = vec4(vec3(.009,.031,.065) + glow*smoothstep(.05,.63,vUv.x),1.);
    }
  `,
  depthWrite: false
};

export const earthVertex = `
  varying vec3 globe, eye, sight;
  void main() {
    globe = position;
    eye = normalMatrix * normal;
    vec4 p = modelViewMatrix * vec4(position, 1.);
    sight = -p.xyz;
    gl_Position = projectionMatrix * p;
  }
`;

export const earthFragment = `
  uniform sampler2D asia, japan, regions;
  uniform float regionCode;
  uniform vec2 resolution;
  varying vec3 globe, eye, sight;

  // Broken reflections along the two bands of open water, in geographic
  // coordinates so the highlights stay attached to the rotating globe.
  float sparkle(vec2 p) {
    vec3 q = fract(vec3(floor(p).xyx) * vec3(.1031,.1030,.0973));
    q += dot(q,q.yzx + 33.33);
    return fract((q.x+q.y)*q.z);
  }

  // Equirectangular boundary mask, Web Mercator relief mosaics.
  void main() {
    vec3 n = normalize(globe);
    vec2 ll = vec2(atan(n.x, n.z), asin(n.y));
    vec2 tiles = vec2(.5) + vec2(ll.x, -asinh(tan(ll.y))) / 6.2831853;
    vec2 local = (tiles*128. - vec2(107.,43.)) / vec2(11.,13.);
    vec2 regional = (tiles*32. - vec2(23.,7.)) / 9.;
    vec3 low = texture2D(asia, vec2(regional.x, 1.-regional.y)).rgb;
    vec3 high = texture2D(japan, vec2(local.x, 1.-local.y)).rgb;
    vec2 fade = smoothstep(vec2(0.),vec2(.055), min(local,1.-local));
    vec3 relief = mix(low, high, fade.x*fade.y);

    vec2 degreesLL = degrees(ll);
    vec2 uv = (degreesLL - vec2(122.,22.)) / 26.;
    vec3 mask = texture2D(regions,uv).rgb;
    float coast = clamp(4.*mask.g*(1.-mask.g),0.,1.);
    float edge = max(mask.b*.9,coast);
    float selected = 1.-smoothstep(.1,.4,abs(mask.r*51.-regionCode));

    vec2 screen = gl_FragCoord.xy / resolution;
    vec3 ocean = relief * vec3(.31,.52,.61) + vec3(.0,.015,.039);
    vec2 ripple = vec2(degreesLL.x, degreesLL.y-degreesLL.x*.48);
    float noise = sparkle(ripple*vec2(28.,59.)) + sparkle(ripple*vec2(9.,31.))*.6;
    float band = (degreesLL.x-135.)-.52*(degreesLL.y-41.);
    float glint = exp(-band*band*.27 - pow(abs(degreesLL.y-41.)*.22,2.))
      + .39*exp(-pow(abs(band-11.)*.45,2.) - pow(abs(degreesLL.y-31.)*.26,2.));
    ocean += vec3(.20,.28,.34) * glint * (.06 + .35*noise*noise);
    float land = smoothstep(.0,.045,relief.g-relief.b);
    vec3 farLand = relief * vec3(.54,.58,.7) + vec3(.0,.025,.075);
    vec3 terrain = mix(ocean,farLand,land);
    vec2 spacing = vec2(2.5, 5.);
    vec2 lines = abs(fract(degreesLL/spacing-.5)-.5) / fwidth(degreesLL/spacing);
    float grid = 1.-smoothstep(.0,1.2,min(lines.x,lines.y));
    terrain += vec3(.09,.145,.175) * grid * (1.-land) * .55;
    vec3 island = max(vec3(.016,.055,.09), (relief-.25)*1.19+vec3(.13,.155,.19));
    island += vec3(.21,.119,.015)*selected;
    vec3 color = mix(terrain,island,mask.g);
    color = mix(color,vec3(1.,.86,.46),edge*.93);
    float facing = max(0.,dot(normalize(eye), normalize(sight)));
    color += vec3(.112,.25,.48)*exp(-facing*6.);
    color += vec3(.14,.43,.85)*exp(-facing*14.) + vec3(.8,1.,1.)*exp(-facing*48.);
    float side = mix(.045,1.,smoothstep(.11,.41,screen.x));
    float shade = mix(side,1.,smoothstep(.23,.72,screen.y)*.05 + mask.g*.87);
    if (resolution.x/resolution.y < 1.12) shade = 1.-.79*smoothstep(.61,.93,screen.y);
    color = mix(vec3(.006,.03,.065),color,shade);
    gl_FragColor = vec4(color,1.);
  }
`;
