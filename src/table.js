import * as THREE from '../vendor/three.min.js?v=3'

// Bake the wear once. A fixed seed keeps the same marks on each visit.
function scratchMap() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1536
  const ctx = canvas.getContext('2d')
  let seed = 1978
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647

  for (let i=0;i<480;i++) {
    const length = 9 + 198*random()**4
    const bend = length*(random()-.5)*(i%5===0 ? .6 : .12)
    const depth = .2 + .8*random()**2
    ctx.save()
    ctx.translate(random()*canvas.width,random()*canvas.height)
    ctx.rotate(random()*Math.PI)
    // A sliding object sometimes leaves several nearly parallel grooves.
    const count = random()<.18 ? 3 : 1
    for (let j=0;j<count;j++) {
      const end = length*(.65+.35*random())
      const fade = ctx.createLinearGradient(0,0,end,0)
      fade.addColorStop(0,'transparent')
      fade.addColorStop(.15+.7*random(),'white')
      fade.addColorStop(1,'transparent')
      ctx.strokeStyle = fade
      ctx.lineWidth = .55 + 1.05*random()
      ctx.globalAlpha = depth/(1+j*.6)
      ctx.beginPath()
      ctx.moveTo(0,0)
      ctx.quadraticCurveTo(end*.5,bend,end,0)
      ctx.stroke()
      ctx.translate((random()-.5)*end*.4,2+5*random())
      ctx.rotate((random()-.5)*.045)
    }
    ctx.restore()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping
  map.anisotropy = 4
  return map
}

// One continuous plane in the model's XY coordinates. All camera poses
// look down, so even a very wide window never sees the edge of the desk.
export async function createTable() {
  const walnut = new URL('../assets/walnut.webp', import.meta.url).href
  const wood = await new THREE.TextureLoader().loadAsync(walnut)
  wood.colorSpace = THREE.SRGBColorSpace
  wood.wrapS = wood.wrapT = THREE.MirroredRepeatWrapping
  wood.anisotropy = 4
  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { wood: { value: wood }, scratches: { value: scratchMap() }, opacity: { value: 1 } },
    vertexShader: `
      varying vec2 desk;
      void main() {
        desk = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D wood;
      uniform sampler2D scratches;
      uniform float opacity;
      varying vec2 desk;

      // Rounded footprint in metres. A large window to the left casts
      // a soft penumbra across the lacquer, plus a tight contact shadow.
      float footprint(vec2 p) {
        vec2 q = abs(p) - vec2(.0545,.032);
        return length(max(q,0.)) + min(max(q.x,q.y),0.) - .0015;
      }
      float pane(float p, float size) {
        return 1.-smoothstep(size-.012,size+.012,abs(p));
      }
      void main() {
        vec2 p=desk;
        vec2 uv=mat2(.979,-.204,.204,.979)*p/.29 + vec2(.49,.53);
        vec3 walnut=texture2D(wood,uv).rgb;
        float grain=dot(walnut,vec3(.31,.62,.07));
        walnut=mix(walnut,vec3(grain),.14);
        float d=max(0.,footprint(p));
        float contact=1.-.77*exp(-d*480.)-.12*exp(-d*105.);
        float shadow=smoothstep(-.0048,.0055,footprint(p-vec2(.007,-.0062)));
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
        vec2 wearUV=p/.32+.5;
        float cut=texture2D(scratches,wearUV).a;
        float rim=texture2D(scratches,wearUV+vec2(-.00042,.00028)).a;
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
