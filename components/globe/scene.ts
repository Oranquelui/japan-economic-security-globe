import {
  AdditiveBlending, BoxGeometry, Group, MathUtils, Mesh, OrthographicCamera, PlaneGeometry,
  PerspectiveCamera, Ray, Scene, ShaderMaterial, Sphere, SphereGeometry, TextureLoader, UniformsUtils, Vector2, Vector3, WebGLRenderer
} from "three";
import { prefectureLabelLayout } from "../../lib/geo/prefecture-label-layout";
import { atmosphere, earthFragment, earthVertex, prefectureMask } from "./surface";

const rad = Math.PI / 180;
const { clamp } = MathUtils;
const anchors = new Map(prefectureLabelLayout.map(p => [p.entityId as string, p.anchor]));
const normal = (lng: number, lat: number) => new Vector3(
  Math.cos(lat*rad)*Math.sin(lng*rad), Math.sin(lat*rad), Math.cos(lat*rad)*Math.cos(lng*rad)
);

function makeColumn() {
  const group = new Group();
  const shaft = new Mesh(new BoxGeometry(), new ShaderMaterial({
    vertexShader: `
      varying vec3 v;
      void main() {
        v = vec3(uv, normal.x + 2.*normal.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 v;
      void main() {
        float light = (v.z < -.5 ? .99 : .54) + .16*v.y;
        vec3 gold = vec3(1.,.67,.10)*light + vec3(.13,.17,.17)*pow(v.y,3.);
        if (v.x < .09 || v.x > .91) gold += vec3(.2,.19,.11);
        gl_FragColor = vec4(v.z > 1.5 ? vec3(1.,1.,.94) : gold,1.);
      }`
  }));
  shaft.rotation.set(.44, Math.PI/4, 0);
  function glow(base: boolean) {
    return new Mesh(new PlaneGeometry(), new ShaderMaterial({
      transparent: true, blending: AdditiveBlending, depthWrite: false, depthTest: false,
      uniforms: { base: { value: base } },
      vertexShader: `
        varying vec2 v;
        void main(){v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
        varying vec2 v;
        uniform bool base;
        void main(){
          float d=length(v);
          float a=base ? .7*exp(-d*d*4.)+.58*exp(-80.*abs(d-.49)) : .8*exp(-d*3.6);
          gl_FragColor=vec4(1.,.58,.09,a*smoothstep(0.,.35,1.-d));
        }`
    }));
  }
  const foot = glow(true), tip = glow(false);
  group.add(shaft, foot, tip);
  return { group, draw(x: number, y: number, z: number, size: number, height: number) {
    group.position.set(x, y, z);
    shaft.scale.set(size, height / Math.cos(.44), size);
    shaft.position.y = height/2;
    foot.scale.set(size*6, size*2.2, 1);
    tip.scale.setScalar(size*7.5);
    tip.position.y = height;
  }};
}

export interface GlobePoint { id: string; value: number }

export function createScene(canvas: HTMLCanvasElement, onPick: (id: string) => void,
  onLoad: () => void, onError: () => void) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false });
  // A perspective globe and an orthographic data layer. A tonne always
  // occupies the same vertical distance, even on the far side of Japan.
  const scene = new Scene(), data = new Scene();
  const camera = new PerspectiveCamera(40,1,.1,4);
  const distance = 1.68;
  camera.position.z = distance;
  const chart = new OrthographicCamera(0,1,1,0,.1,2000);
  chart.position.z = 1000;
  renderer.autoClear = false;
  const mask = prefectureMask();
  const loader = new TextureLoader();
  let disposed = false, loaded = 0;
  function relief(url: string) {
    const texture = loader.load(url, () => {
      if (disposed) return;
      loaded++;
      if (loaded === 2) { render(); onLoad(); }
    }, undefined, () => { if (!disposed) onError(); });
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    return texture;
  }
  const asia = relief("/globe/asia.webp"), japan = relief("/globe/japan.webp");
  const uniforms = {
    asia: { value: asia }, japan: { value: japan }, regions: { value: mask.texture },
    regionCode: { value: -1 }, resolution: { value: new Vector2() }
  };
  const sky = new Mesh(new PlaneGeometry(2,2), new ShaderMaterial({
    ...atmosphere, uniforms: UniformsUtils.clone(atmosphere.uniforms)
  }));
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  const earth = new Mesh(new SphereGeometry(1, 512, 256),
    new ShaderMaterial({ uniforms, vertexShader: earthVertex, fragmentShader: earthFragment }));
  const columns = Array.from({length: 6}, makeColumn);
  scene.add(sky, earth);
  data.add(...columns.map(c => c.group));

  let width = 0, height = 0, focal = 1, lng = 141.4, tiltOffset = 0, zoom = 1;
  let points: GlobePoint[] = [], selected: string | null = null;
  const hits: { id: string; x: number; top: number; bottom: number }[] = [];
  const labels = canvas.parentElement!.getElementsByClassName("globe-callout");
  const compact = () => width <= height * 1.12;

  function render() {
    if (disposed || !width || !height || loaded < 2) return;
    const mobile = compact();
    const scale = mobile ? Math.min(width/1400, height/2370) : Math.min(width/1672, height/842);
    const tilt = (mobile ? -16 : -5.75) + tiltOffset;
    const unit = scale * zoom * (mobile ? 1 : .945);
    focal = 3940*unit;
    const cx = width*(mobile ? .5 : .59) + unit*(mobile ? 345 : 239);
    const cy = height*(mobile ? .646 : .545) + unit*(mobile ? 1940 : 2507);
    camera.fov = 2*Math.atan(height/(2*focal))/rad;
    camera.setViewOffset(width,height,width/2-cx,height/2-cy,width,height);
    camera.updateMatrixWorld();
    earth.rotation.set(-tilt*rad,-lng*rad,0);
    sky.material.uniforms.center.value.set(cx,height-cy);
    sky.material.uniforms.radius.value = focal/Math.sqrt(distance*distance-1);
    sky.material.uniforms.size.value.set(width,height);
    uniforms.regionCode.value = mask.code(selected);
    hits.length = 0;
    columns.forEach(({group,draw}, index) => {
      const point = points[index];
      const anchor = point && anchors.get(point.id);
      group.visible = false;
      if (!anchor) return;
      const n = normal(...anchor).applyQuaternion(earth.quaternion);
      if (n.z <= 1/distance) return;
      const projected = n.project(camera);
      const x = (1+projected.x)*width/2, y = (1+projected.y)*height/2;
      const unit = Math.max(scale, mobile ? .43 : .5) * Math.pow(zoom,.35);
      const h = 90 * unit * point.value / Math.max(1,points[0].value);
      group.visible = true;
      draw(x,y,0, unit*(point.id === selected || index < 2 ? 12 : 9),h);
      hits.push({id:point.id,x,top:height-y-h,bottom:height-y});
    });
    for (const node of Array.from(labels) as HTMLElement[]) {
      const hit = hits.find(h => h.id === node.dataset.id);
      node.hidden = !hit;
      if (!hit) continue;
      const right = !mobile && hit.x + node.offsetWidth + 65*scale < width && hit.x > width*.73;
      node.dataset.side = right ? "right" : "left";
      node.hidden = hit.top < (mobile ? 60 : 95*scale) || hit.top > height || hit.x < 0 || hit.x > width ||
        (!right && hit.x < node.offsetWidth + 38*scale);
      node.style.transform = `translate3d(${hit.x}px,${hit.top}px,0)`;
    }
    renderer.clear();
    renderer.render(scene,camera);
    renderer.clearDepth();
    renderer.render(data,chart);
  }

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    chart.right = width;
    chart.top = height;
    chart.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
    renderer.setSize(width,height,false);
    renderer.getDrawingBufferSize(uniforms.resolution.value);
    render();
  }
  function pick(x: number, y: number) {
    const column = hits.find(p => Math.abs(x-p.x)<11 && y>=p.top-8 && y<=p.bottom+7);
    if (column) return column.id;
    const direction = new Vector3(x/width*2-1,1-y/height*2,0).unproject(camera).sub(camera.position).normalize();
    const local = new Ray(camera.position,direction).intersectSphere(new Sphere(new Vector3(),1),new Vector3());
    if (!local) return;
    local.applyQuaternion(earth.quaternion.clone().invert());
    return mask.pick(Math.atan2(local.x,local.z)/rad, Math.asin(local.y)/rad);
  }

  const pointers = new Map<number, Vector2>();
  let travel = 0, frame = 0;
  function queue() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(); });
  }
  function pan(dx: number, dy: number) {
    lng = clamp(lng-dx/(focal*.93*rad),124,151);
    tiltOffset = clamp(tiltOffset-dy/(focal*(compact() ? .95 : .65)*rad),-10,12);
    queue();
  }
  function magnify(factor: number) {
    zoom = clamp(zoom*factor, .56, 3);
    queue();
  }
  function reset() { lng=141.4; tiltOffset=0; zoom=1; queue(); }
  const events = new AbortController();
  const options = { signal: events.signal };
  canvas.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    travel = pointers.size ? 10 : 0;
    pointers.set(e.pointerId, new Vector2(e.offsetX,e.offsetY));
  }, options);
  canvas.addEventListener("pointermove", e => {
    const prev = pointers.get(e.pointerId);
    if (!prev) {
      canvas.style.cursor = pick(e.offsetX,e.offsetY) ? "pointer" : "grab";
      return;
    }
    const current = new Vector2(e.offsetX,e.offsetY);
    travel += prev.distanceTo(current);
    if (pointers.size === 2) {
      const other = Array.from(pointers.values()).find(p=>p!==prev)!;
      magnify(current.distanceTo(other)/Math.max(1,prev.distanceTo(other)));
    } else if (travel>4) pan(current.x-prev.x,current.y-prev.y);
    pointers.set(e.pointerId,current);
  }, options);
  canvas.addEventListener("pointerup", e => {
    if (pointers.delete(e.pointerId) && travel<=4) {
      const id = pick(e.offsetX,e.offsetY);
      if (id) onPick(id);
    }
  }, options);
  canvas.addEventListener("lostpointercapture", e => pointers.delete(e.pointerId),options);
  canvas.addEventListener("wheel", e => { e.preventDefault(); magnify(Math.exp(-e.deltaY*.002)); },
    { ...options, passive:false });
  canvas.addEventListener("keydown", e => {
    switch (e.key) {
      case "ArrowLeft": pan(50,0); break;
      case "ArrowRight": pan(-50,0); break;
      case "ArrowUp": pan(0,50); break;
      case "ArrowDown": pan(0,-50); break;
      case "+": case "=": magnify(1.25); break;
      case "-": magnify(.8); break;
      case "Home": reset(); break;
      default: return;
    }
    e.preventDefault();
  },options);
  canvas.addEventListener("webglcontextlost",onError,options);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  return {
    magnify, reset,
    update(next: GlobePoint[], id: string | null) {
      points = next;
      selected = id;
      render();
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      events.abort();
      cancelAnimationFrame(frame);
      for (const layer of [scene,data]) layer.traverse(obj => {
        if (obj instanceof Mesh) { obj.geometry.dispose(); obj.material.dispose(); }
      });
      asia.dispose(); japan.dispose(); mask.texture.dispose();
      renderer.dispose();
    }
  };
}
