import * as THREE from '../vendor/three.min.js?v=6'
import { shadeCaps } from './pile.js?v=2'
import { shadeGums } from './gum-pile.js?v=1'

// One continuous plane in the model's XY coordinates. All camera poses
// look down, so even a very wide window never sees the edge of the desk.
export async function createTable(pileUniforms) {
  const walnut = new URL('../assets/walnut.webp?v=2', import.meta.url).href
  const wood = await new THREE.TextureLoader().loadAsync(walnut)
  wood.colorSpace = THREE.SRGBColorSpace
  wood.wrapS = wood.wrapT = THREE.MirroredRepeatWrapping
  wood.anisotropy = 4
  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      wood: { value: wood }, opacity: { value: 1 },
      // Centre, then cosine and sine of the box on the desk.
      box: { value: [0,0,1,0] }, boxOpacity: { value: 0 },
      ...pileUniforms
    },
    vertexShader: `
      varying vec2 desk;
      void main() {
        desk = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D wood;
      uniform float opacity;
      uniform vec4 box;
      uniform float boxOpacity;
      varying vec2 desk;
      ${shadeCaps}
      ${shadeGums}

      // Rounded footprint in metres. A large window to the left casts
      // a soft penumbra across the lacquer, plus a tight contact shadow.
      float footprint(vec2 p) {
        vec2 q = abs(p) - vec2(.0545,.032);
        return length(max(q,0.)) + min(max(q.x,q.y),0.) - .0015;
      }
      float carton(vec2 p) {
        p -= box.xy;
        p = vec2(box.z*p.x+box.w*p.y, box.z*p.y-box.w*p.x);
        vec2 q = abs(p) - vec2(.0585,.0355);
        return length(max(q,0.)) + min(max(q.x,q.y),0.) - .001;
      }
      float pane(float p, float size) {
        return 1.-smoothstep(size-.012,size+.012,abs(p));
      }
      void main() {
        vec2 p=desk;
        vec2 uv=mat2(.979,-.204,.204,.979)*p/.29 + vec2(.49,.53);
        vec4 surface=texture2D(wood,uv);
        vec3 walnut=surface.rgb;
        float grain=dot(walnut,vec3(.31,.62,.07));
        walnut=mix(walnut,vec3(grain),.14);
        float d=max(0.,footprint(p));
        float contact=1.-.77*exp(-d*480.)-.12*exp(-d*105.);
        float shadow=smoothstep(-.0048,.0055,footprint(p-vec2(.007,-.0062)));
        // The box is taller, so its shadow reaches further and is softer.
        float boxed=max(0.,carton(p));
        contact*=1.-boxOpacity*(.7*exp(-boxed*420.)+.12*exp(-boxed*90.));
        shadow=min(shadow,mix(1.,smoothstep(-.007,.008,carton(p-vec2(.0112,-.0099))),boxOpacity));
        vec2 capped=shadeCaps(vec3(p,0.),0);
        vec2 gummed=shadeGums(vec3(p,0.),-1);
        shadow=min(shadow,min(capped.x,gummed.x));
        contact*=capped.y*gummed.y;
        float light=.59+.48*exp(-45.*dot(p+vec2(.098,-.02),p+vec2(.098,-.02)));
        vec3 diffuse = walnut*light*vec3(.92,.81,.75)*mix(.35,1.,shadow);

        // Window reflected in the finish. Its position follows the camera.
        vec3 eye=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
        vec2 ray=p-.143*eye.xy/max(eye.z,.3);
        vec2 glass=mat2(.88,-.475,.475,.88)*(ray-vec2(-.162,.169));
        float highlight=pane(glass.x,.051)*pane(glass.y,.103);
        highlight*=.28+.72*smoothstep(.001,.011,abs(glass.x));
        highlight*=.45+.55*smoothstep(.001,.014,abs(glass.y+.027));
        float haze=exp(-dot(glass,glass)*80.);
        vec3 reflection=vec3(.85,.91,1.)*(.117*highlight+.034*haze);
        reflection*=.82+grain*1.65;

        // The window lights one lip of each groove and shades the other.
        // The walnut alpha channel stores inverted half-depth.
        float cut=2.*(1.-surface.a);
        float rim=2.*(1.-texture2D(wood,uv+vec2(-.00039,.00040)).a);
        diffuse*=1.-.42*cut;
        reflection*=1.-.65*cut;
        reflection+=vec3(1.,.89,.78)*rim*(.096*light+.075*haze+.11*highlight);

        vec2 mirror=p+.0062*eye.xy;
        float edgeGlow=(1.-smoothstep(-.003,.005,footprint(mirror)))*smoothstep(0.,.002,d);
        vec3 colour=(diffuse+reflection*shadow)*contact + vec3(1.,.8,.55)*edgeGlow*.021;
        gl_FragColor=vec4(colour,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  })
  return new THREE.Mesh(new THREE.PlaneGeometry(100,100),material)
}
