/**
 * Zen garden terrain: the gravel, moss, stones and water as one height field, lit per pixel by a
 * low sun in WebGL2. Shapes are rasterised once on the CPU into small textures (height, colour,
 * water flow, distance to the nearest obstacle); a bake pass turns them into raked, lit gravel
 * with soft shadows, and a light per-frame pass adds moving water and the lantern's glow.
 * The 2D canvas on top keeps everything that moves. Without WebGL2 the garden draws in 2D only.
 */
export type XY = { x: number; y: number };
type RGB = [number, number, number];

export interface TIsland {
  x: number;
  y: number;
  r: (a: number) => number;
  h: number;
  seed: number;
}
export interface TStone {
  x: number;
  y: number;
  a: number;
  b: number;
  rot: number;
  h: number;
  col: RGB;
  seed: number;
  collar: boolean;
}
export interface TStream {
  pts: XY[];
  hw: number[];
  depth: number;
}
export interface TScene {
  W: number;
  H: number;
  S: number;
  gap: number;
  sw: number;
  dark: boolean;
  snow: boolean;
  sand: RGB;
  water: RGB[];
  moss: RGB[];
  bush: RGB[];
  bloom: RGB[] | null;
  islands: TIsland[];
  stones: TStone[];
  streams: TStream[];
  ring: {
    x: number;
    y: number;
    rIn: (a: number) => number;
    rOut: (a: number) => number;
    lanes: number;
  };
  pond: { x: number; y: number; rx: number; ry: number };
  basin: { x: number; y: number; r: number };
  lamp: { x: number; y: number; h: number };
  bridge: { x: number; y: number; a: number; len: number; w: number };
  bushes: { x: number; y: number; r: number }[];
  pebbles: { x: number; y: number; rx: number; ry: number; rot: number; col: RGB; rim: boolean }[];
  curb: number;
  /** regions repainted every frame (css px): water, lantern, stones */
  live: number[][];
  prod: number[][];
}
export interface TDyn {
  t: number;
  rip: { x: number; y: number; r: number; a: number }[];
  down: { x: number; y: number; r: number; a: number }[];
  lamp: number;
  kafkaSpeed: number;
  lag: number;
  speed: number;
  bp: number;
  koi: HTMLCanvasElement | null;
  koiRect: number[];
}
export interface Terrain {
  canvas: HTMLCanvasElement;
  build: (s: TScene) => void;
  frame: (d: TDyn, full?: boolean) => void;
  stroke: (a: XY, b: XY) => void;
  clearStrokes: () => void;
  resize: (w: number, h: number, dpr: number) => void;
  destroy: () => void;
}

const VS = `#version 300 es
in vec2 aP;
void main(){gl_Position=vec4(aP,0.,1.);}`;

const COMMON = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec2 uOut;
vec2 cssP(){return vec2(gl_FragCoord.x,uOut.y-gl_FragCoord.y)/uOut*uRes;}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
`;

// Bake: raked gravel (five-tine passes, rings from the distance field, the visitor's strokes),
// normals, a low sun with marched soft shadows, sky light and occlusion.
const BAKE =
  COMMON +
  `
uniform sampler2D uH,uA,uD,uS;
uniform float uGap,uAmp,uSnow,uMaxT,uTan;
uniform vec3 uL,uSun,uSky,uSand;
layout(location=0) out vec4 oLit;
layout(location=1) out vec4 oAux;
float fur(float d){return .5+.5*cos(6.2831853*d/uGap);}
float sandN(vec2 p,out float hn){
  vec2 uv=p/uRes;
  float d=texture(uD,uv).r;
  float v=p.y+sin(p.x*.006+1.3)*2.2+sin(p.x*.017+.4)*.8;
  float pw=uGap*5.45,k=floor(v/pw),hk=hash(vec2(k,7.1));
  float u=v-k*pw+sin(p.x*(.004+hk*.004)+hk*20.)*(.5+hk*.9);
  float hl=(u>0.&&u<uGap*5.)?fur(u):1.;
  float rr=uGap*3.;
  float hr=fur(d);
  float wr=1.-smoothstep(rr-uGap*.3,rr+uGap*.3,d);
  float h=mix(hl,hr,wr);
  float s=texture(uS,uv).r;
  float mu=1.-smoothstep(uGap*2.25,uGap*2.7,s);
  h=mix(h,1.-fur(s),mu);
  hn=h;
  float berm=exp(-d/(uGap*.55))*.55;
  return (h-.5)*uAmp+berm*uAmp+(vn(p*1.3)-.5)*.42+(hash(floor(p*1.4))-.5)*.42;
}
float Hs(vec2 p){float hn;return sandN(p,hn);}
vec4 O(vec2 p){return texture(uH,p/uRes);}
float Ht(vec2 p){vec4 o=O(p);float hn;return mix(sandN(p,hn),o.r,o.b);}
// the enclosing wall (off frame, on the sun side) and the foliage over it: a soft, dappled band
// of shade, the strongest cue that this is a place under a sky and not a map
float wallSh(vec2 p,float h){
  vec2 ld=normalize(uL.xy);
  float t=1e5;
  if(ld.y<-.01)t=min(t,p.y/-ld.y);
  if(ld.x<-.01)t=min(t,p.x/-ld.x);
  if(ld.x>.01)t=min(t,(uRes.x-p.x)/ld.x);
  vec2 q=p+ld*t;
  float S=min(uRes.x,uRes.y);
  float fol=smoothstep(.45,.66,vn(q*.016)*.7+vn(p*.05)*.3);
  float wh=S*.028+fol*S*.075;
  float ry=h+t*uTan;
  return 1.-smoothstep(-S*.01,S*.01,wh-ry)*mix(.8,.62,fol);
}
void main(){
  vec2 p=cssP();
  vec4 o=O(p);
  float hn;
  float hs=sandN(p,hn);
  float h=mix(hs,o.r,o.b);
  float e=uRes.x/uOut.x;
  float hx=Ht(p+vec2(e,0))-Ht(p-vec2(e,0));
  float hy=Ht(p+vec2(0,e))-Ht(p-vec2(0,e));
  vec3 N=normalize(vec3(-hx/(2.*e),-hy/(2.*e),1.));
  vec2 ld=normalize(uL.xy);
  // soft shadows marched toward the sun through object heights (roofs and decks let light under)
  float sh=1.;
  for(int i=1;i<=26;i++){
    float t=pow(float(i)/26.,1.6)*uMaxT+.6;
    vec2 q=p+ld*t;
    vec4 c=O(q);
    float ry=h+t*uTan;
    float pen=.5+t*.07;
    float oc=smoothstep(-pen,pen,c.r-ry)*step(c.g,ry)*smoothstep(.35,.65,c.b);
    sh=min(sh,1.-oc);
  }
  sh*=wallSh(p,h);
  // furrow self-shadow
  if(o.b<.5){
    for(int i=1;i<=2;i++){
      float t=uGap*(.22+.3*float(i));
      float q=Hs(p+ld*t)-(h+t*uTan);
      sh=min(sh,1.-smoothstep(-.25,.35,q)*.55);
    }
  }
  // occlusion: nearby taller things, and the bottom of each furrow
  float ao=0.;
  for(int i=0;i<8;i++){
    float a=float(i)*.785+.4,r=(i<4?3.:7.);
    vec2 q=p+vec2(cos(a),sin(a))*r;
    vec4 c=O(q);
    float hq=mix(0.,c.r,c.b);
    ao+=clamp((hq-h)/r,0.,1.);
  }
  ao=1.-ao*.075;
  ao*=mix(mix(.84,1.,hn),1.,o.b);
  vec4 al=texture(uA,p/uRes);
  vec3 sa=uSand*(.9+.1*vn(p*.045)+.06*vn(p*.6)+.07*vn(p*.006+3.1));
  float g=hash(floor(p*1.4));
  sa*=g<.12?.8:g>.9?1.08:1.;
  sa=mix(sa,sa*vec3(.95,.93,.9),step(.8,hash(floor(p*.7)+9.)));
  vec3 alb=mix(sa,al.rgb,o.b);
  if(uSnow>0.){
    float sn=smoothstep(.66,.9,N.z)*(.7+.3*vn(p*.18))*o.b*step(-.5,o.r);
    alb=mix(alb,vec3(.93,.95,.98),sn*uSnow);
  }
  float dif=max(dot(N,uL),0.)*sh;
  float sky=(.55+.45*N.z)*ao;
  vec3 H=normalize(uL+vec3(0,0,1));
  float sp=pow(max(dot(N,H),0.),28.)*al.a*o.b*sh;
  float gl=step(.985,hash(floor(p*.9)+3.))*pow(max(dot(N,H),0.),8.)*(1.-o.b)*sh;
  vec3 col=alb*(uSun*dif+uSky*sky)+uSun*(sp*.35+gl*.22);
  // light falls off away from the sun, and a little toward the corners, as in a photograph
  vec2 c0=p/uRes-.5;
  col*=1.+.07*dot(c0,ld)*2.;
  col*=1.-.16*smoothstep(.38,.85,length(c0*vec2(1.,.85)));
  oLit=vec4(col,1.);
  oAux=vec4(N.xy*.5+.5,clamp((h+16.)/96.,0.,1.),sh);
}`;

// Every frame, only where something moves: water (flow-advected ripples, refraction, depth,
// caustics, sky and sun glints, ice), the lantern's light on the gravel, and dimmed down stones.
const SHOW =
  COMMON +
  `
uniform sampler2D uLit,uAux,uF,uA,uH,uK;
uniform float uT,uLampOn,uKS,uLag,uSp,uBP,uSnow,uNight;
uniform vec4 uLamp,uKaf,uPond,uKR;
uniform vec4 uRip[16];
uniform int uRipN;
uniform vec4 uDown[6];
uniform vec4 uProd[4];
uniform vec3 uW0,uW1,uSkyR,uL,uSunC,uSand,uLampC;
out vec4 o;
vec2 grad(vec2 p){float e=.6;return vec2(vn(p+vec2(e,0))-vn(p-vec2(e,0)),vn(p+vec2(0,e))-vn(p-vec2(0,e)))/(2.*e);}
float seg(vec2 p,vec4 s){vec2 a=s.xy,b=s.zw,pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h);}
float caus(vec2 p,float t){
  float c=0.;
  for(int i=0;i<2;i++){
    vec2 q=p*(1.+float(i)*.7)+vec2(t*.3,-t*.21)*(1.+float(i));
    float n=abs(vn(q)-.5)+abs(vn(q*1.9+5.)-.5)*.5;
    c+=pow(max(0.,1.-n*3.2),5.);
  }
  return c;
}
void main(){
  ivec2 ip=ivec2(gl_FragCoord.xy);
  vec2 p=cssP(),uv=p/uRes;
  vec3 col=texelFetch(uLit,ip,0).rgb;
  vec4 ax=texelFetch(uAux,ip,0);
  vec3 N=vec3(ax.xy*2.-1.,0.);N.z=sqrt(max(0.,1.-dot(N.xy,N.xy)));
  float h=ax.z*96.-16.;
  vec4 F=texture(uF,uv);
  float wm=F.a;
  if(wm>.01){
    vec2 fd=F.rg*2.-1.;
    float dep=F.b*32.;
    float dk=length(p-uKaf.xy);
    float kw=smoothstep(uKaf.z-4.,uKaf.z,dk)*(1.-smoothstep(uKaf.w,uKaf.w+4.,dk));
    vec2 pe=(p-uPond.xy)/uPond.zw;
    float pt=length(pe);
    float pw=1.-smoothstep(.97,1.03,pt);
    float pr=0.;
    for(int i=0;i<4;i++)pr=max(pr,1.-smoothstep(4.,18.,seg(p,uProd[i])));
    pr*=(1.-kw)*(1.-pw);
    float spd=mix(mix(uSp,uKS,kw),5.,pw)*mix(1.,.3,uBP*pr);
    float amp=.35+sqrt(uLag)*kw*2.2+pw*.1;
    float ph0=fract(uT*.22),ph1=fract(uT*.22+.5);
    float w0=1.-abs(ph0*2.-1.);
    vec2 sc=p*.16;
    vec2 g0=grad(sc-fd*spd*ph0*.7+3.1),g1=grad(sc-fd*spd*ph1*.7+7.7);
    vec2 g2=grad(p*.07+vec2(uT*.05,-uT*.04));
    vec2 n2=-(g0*w0+g1*(1.-w0))*amp-g2*.25;
    for(int i=0;i<16;i++){
      if(i>=uRipN)break;
      vec4 r=uRip[i];
      vec2 dv=p-r.xy;float d=length(dv)+.001;float x=d-r.z;
      n2+=dv/d*cos(x*.95)*exp(-x*x/22.)*r.w*.9;
    }
    n2+=fd*sin(dot(p,fd)*.3+uT*5.)*.35*uBP*pr;
    vec3 Nw=normalize(vec3(n2,1.));
    // the lit bake is a framebuffer texture (origin bottom-left), so offset in screen space
    vec2 uvR=(gl_FragCoord.xy+vec2(Nw.x,-Nw.y)*min(dep,22.)*.45*uOut.x/uRes.x)/uOut;
    vec3 bed=texture(uLit,uvR).rgb;
    float cz=caus(p*.085+fd*uT*spd*.012,uT)*(1.-uNight*.8);
    bed+=bed*cz*.55*exp(-dep*.05);
    vec3 T=exp(-dep*vec3(.06,.032,.024));
    vec3 wc=bed*T+uW0*(1.-T);
    // koi swim just under the surface: refracted, softened by a few px of water
    if(pw>0.&&uKR.z>0.){
      vec2 ku=(p+Nw.xy*6.-uKR.xy)/uKR.zw;
      if(ku.x>0.&&ku.y>0.&&ku.x<1.&&ku.y<1.){
        vec4 kc=texture(uK,ku);
        vec3 kt=exp(-5.*vec3(.06,.032,.024));
        wc=mix(wc,kc.rgb*kt+uW0*(1.-kt),kc.a*.9*pw);
      }
    }
    float fr=.04+.6*pow(1.-Nw.z,2.);
    vec3 rd=reflect(vec3(0,0,-1),Nw);
    vec3 skyc=uSkyR*(1.+.35*dot(normalize(rd.xy+.0001),normalize(uL.xy))*length(rd.xy));
    wc=mix(wc,skyc,clamp(fr+.08,0.,1.));
    vec3 Hh=normalize(uL+vec3(0,0,1));
    wc+=uSunC*pow(max(dot(Nw,Hh),0.),180.)*1.6;
    if(uSnow>0.&&pw>0.){
      // a band of shore ice, and thin, nearly clear skims further out
      float ice=max(smoothstep(.84,.96,pt+(vn(p*.11)-.5)*.12),smoothstep(.5,.85,vn(p*.011+vn(p*.035)*.7))*.16)*pw;
      vec3 ic=vec3(.86,.91,.95)*(.82+.12*vn(p*.12)+.06*vn(p*.5))*(uSunC*.5+uSkyR*.8);
      wc=mix(wc,ic,ice*.9);
    }
    col=mix(col,wc,wm);
  }
  // consumer lag, the garden way: the ring overflows into the gravel, which darkens as it soaks
  if(uLag>0.){
    float lg=sqrt(uLag);
    float dk=length(p-uKaf.xy);
    float far=uKaf.w*(1.+.6*lg)+10.;
    float dz=(1.-smoothstep(uKaf.w,far,dk+(vn(p*.05)-.5)*16.))*step(uKaf.w*.9,dk);
    // wetter right at the rim, drying out toward the edge of the stain, in uneven tongues
    float dm=sqrt(dz)*(.7+.3*smoothstep(.25,.7,vn(p*.07)+.3*vn(p*.23)))*(1.-wm)*lg;
    col*=1.-dm*.6;
    col*=mix(vec3(1.),vec3(.88,.95,1.04),dm);
    col+=uSunC*dm*.09*pow(max(N.z,0.),24.);
  }
  if(uLampOn>0.){
    vec3 Lv=uLamp.xyz-vec3(p,h);
    float d=length(Lv);
    float at=uLampOn/(1.+d*d/(uLamp.w*uLamp.w))*(1.-smoothstep(uLamp.w*1.8,uLamp.w*3.4,d));
    vec4 hc=texture(uH,uv);
    vec3 alb=mix(uSand,texture(uA,uv).rgb,hc.b);
    float nl=max(dot(mix(N,vec3(0,0,1),wm*.6),Lv/d),0.);
    col+=alb*uLampC*nl*at*step(h,uLamp.z-1.)*(1.-wm*.5);
    col+=uLampC*wm*at*.25*pow(nl,6.);
  }
  for(int i=0;i<6;i++){
    vec4 dn=uDown[i];
    if(dn.w<=0.)continue;
    float k=(1.-smoothstep(dn.z*.85,dn.z,length(p-dn.xy)))*dn.w*smoothstep(1.,4.,h);
    float l=dot(col,vec3(.3,.59,.11));
    col=mix(col,vec3(l)*.62,k*.55);
  }
  o=vec4(col,1.);
}`;

/* ---------------- CPU side: rasterise the shapes ---------------- */
export const hash2 = (x: number, y: number) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const vnoise = (x: number, y: number) => {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  let fx = x - xi,
    fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi),
    b = hash2(xi + 1, yi),
    c = hash2(xi, yi + 1),
    d = hash2(xi + 1, yi + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
};
const fbm = (x: number, y: number) =>
  vnoise(x, y) * 0.55 +
  vnoise(x * 2.1 + 17, y * 2.1 + 9) * 0.3 +
  vnoise(x * 4.3 + 3, y * 4.3 + 31) * 0.15;
export const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2;
const rndf = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const mixc = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export interface Maps {
  w: number;
  h: number;
  k: number;
  Hm: Float32Array;
  Am: Uint8Array;
  Fm: Uint8Array;
  dw: number;
  dh: number;
  D: Float32Array;
}

function edt(mask: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e10,
    f = new Float32Array(Math.max(w, h)),
    d = new Float32Array(Math.max(w, h)),
    v = new Int32Array(Math.max(w, h)),
    z = new Float32Array(Math.max(w, h) + 1),
    g = new Float32Array(w * h);
  const pass = (n: number) => {
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
  };
  for (let i = 0; i < w * h; i++) g[i] = mask[i] ? 0 : INF;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    pass(h);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x];
    pass(w);
    for (let x = 0; x < w; x++) g[y * w + x] = Math.sqrt(d[x]);
  }
  return g;
}

export function bakeMaps(s: TScene, k: number): Maps {
  const w = Math.max(1, Math.ceil(s.W * k)),
    h = Math.max(1, Math.ceil(s.H * k)),
    n = w * h,
    Hm = new Float32Array(n * 4),
    Am = new Uint8Array(n * 4),
    Fm = new Uint8Array(n * 4),
    ob = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    Hm[i * 4 + 1] = -100;
    Fm[i * 4] = Fm[i * 4 + 1] = 128;
  }
  // write one texel: height, shadow-caster floor, coverage, colour, shine
  const put = (i: number, ht: number, cmin: number, c: number, col: RGB, spec: number) => {
    const j = i * 4,
      cur = Hm[j],
      cc = Hm[j + 2];
    if (cc > 0.01 && ht < cur - 0.01 && cur > -0.5) {
      // lower than what is already here (stone over moss): only soften the edge
      if (c < 1) return;
    }
    const t = cc < 0.01 ? 1 : c;
    Hm[j] = cc < 0.01 ? ht : cur + (ht - cur) * t;
    Hm[j + 1] = c > 0.5 ? cmin : Hm[j + 1];
    Hm[j + 2] = Math.max(cc, c);
    const a = cc < 0.01 ? 1 : t;
    Am[j] = Am[j] + (col[0] * 255 - Am[j]) * a;
    Am[j + 1] = Am[j + 1] + (col[1] * 255 - Am[j + 1]) * a;
    Am[j + 2] = Am[j + 2] + (col[2] * 255 - Am[j + 2]) * a;
    Am[j + 3] = Am[j + 3] + (spec * 255 - Am[j + 3]) * a;
    if (ht > 0.5 && c > 0.5) Fm[j + 3] = Math.round(Fm[j + 3] * (1 - c));
  };
  const each = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    fn: (x: number, y: number, i: number) => void
  ) => {
    const a = Math.max(0, Math.floor(x0 * k)),
      b = Math.min(w - 1, Math.ceil(x1 * k)),
      c = Math.max(0, Math.floor(y0 * k)),
      d = Math.min(h - 1, Math.ceil(y1 * k));
    for (let ty = c; ty <= d; ty++)
      for (let tx = a; tx <= b; tx++) fn((tx + 0.5) / k, (ty + 0.5) / k, ty * w + tx);
  };
  const water = (i: number, depth: number, fx: number, fy: number, m: number, bed: RGB) => {
    const j = i * 4;
    if (m <= 0) return;
    const cur = Hm[j + 2] > 0.01 ? Hm[j] : 0;
    const ht = -depth;
    if (Hm[j + 2] > 0.01 && Hm[j] > 0.5) return;
    Hm[j] = Math.min(cur, ht * m + cur * (1 - m));
    Hm[j + 2] = Math.max(Hm[j + 2], m);
    Am[j] = bed[0] * 255;
    Am[j + 1] = bed[1] * 255;
    Am[j + 2] = bed[2] * 255;
    Am[j + 3] = 40;
    if (m > Fm[j + 3] / 255 || depth / 32 > Fm[j + 2] / 255) {
      Fm[j] = Math.round(128 + fx * 127);
      Fm[j + 1] = Math.round(128 + fy * 127);
    }
    Fm[j + 2] = Math.max(Fm[j + 2], Math.min(255, Math.round((depth / 32) * 255)));
    Fm[j + 3] = Math.max(Fm[j + 3], Math.round(m * 255));
    ob[i] = 1;
  };
  const bedCol = (x: number, y: number, base: RGB): RGB => {
    const v = 0.7 + 0.5 * fbm(x * 0.09, y * 0.09),
      pb = hash2(Math.floor(x * 0.5), Math.floor(y * 0.5)),
      q = pb < 0.18 ? 0.7 : pb > 0.9 ? 1.25 : 1;
    return [base[0] * v * q, base[1] * v * q, base[2] * v * q];
  };
  const sand = s.sand,
    bedS: RGB = s.snow ? [0.55, 0.58, 0.6] : [sand[0] * 0.62, sand[1] * 0.58, sand[2] * 0.5],
    bedP: RGB = [0.3, 0.29, 0.22];

  // streams: carved channels with a soft, pebbly bed, flowing along the curve
  for (const st of s.streams) {
    const P = st.pts,
      mw = Math.max(...st.hw);
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9;
    for (const p of P) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
    const m = mw + 3;
    each(x0 - m, y0 - m, x1 + m, y1 + m, (x, y, i) => {
      let best = 1e9,
        bi = 0,
        bu = 0;
      for (let j = 0; j < P.length - 1; j++) {
        const a = P[j],
          b = P[j + 1],
          bx = b.x - a.x,
          by = b.y - a.y,
          l2 = bx * bx + by * by || 1,
          u = Math.min(1, Math.max(0, ((x - a.x) * bx + (y - a.y) * by) / l2)),
          dx = x - a.x - bx * u,
          dy = y - a.y - by * u,
          d = dx * dx + dy * dy;
        if (d < best) {
          best = d;
          bi = j;
          bu = u;
        }
      }
      const d = Math.sqrt(best),
        hw = st.hw[bi] + (st.hw[bi + 1] - st.hw[bi]) * bu,
        wob = hw * (1 + 0.08 * (vnoise(x * 0.08, y * 0.08) - 0.5));
      if (d > wob + 0.8) return;
      const a = P[bi],
        b = P[bi + 1],
        l = Math.hypot(b.x - a.x, b.y - a.y) || 1,
        t = d / wob;
      water(
        i,
        st.depth * Math.max(0, 1 - t * t) + 0.6,
        (b.x - a.x) / l,
        (b.y - a.y) / l,
        sstep(1.05, 0.9, t),
        bedCol(x, y, bedS)
      );
    });
  }
  // Kafka: a ring channel with three partition lanes, faint lines of stones on the bed
  {
    const R = s.ring;
    let ro = 0;
    for (let a = 0; a < TAU; a += 0.05) ro = Math.max(ro, R.rOut(a));
    each(R.x - ro - 2, R.y - ro - 2, R.x + ro + 2, R.y + ro + 2, (x, y, i) => {
      const dx = x - R.x,
        dy = y - R.y,
        a = Math.atan2(dy, dx),
        r = Math.hypot(dx, dy),
        ri = R.rIn(a),
        rw = R.rOut(a) - ri,
        t = (r - ri) / rw;
      if (t < -0.06 || t > 1.06) return;
      const m = Math.min(sstep(-0.05, 0.06, t), sstep(1.05, 0.94, t));
      const c = 2 * t - 1;
      let bed = bedCol(x, y, bedS);
      for (let L = 1; L < R.lanes; L++)
        if (Math.abs(t - L / R.lanes) < 0.045 && hash2(Math.floor(a * 60), L) < 0.75)
          bed = [bed[0] * 0.55, bed[1] * 0.55, bed[2] * 0.55];
      water(i, s.sw * 0.75 * Math.max(0, 1 - c * c) + 0.8, -Math.sin(a), Math.cos(a), m, bed);
    });
  }
  // koi pond and its mud-and-pebble bed
  {
    const P = s.pond,
      dP = Math.min(30, Math.max(14, s.S * 0.05));
    each(P.x - P.rx - 2, P.y - P.ry - 2, P.x + P.rx + 2, P.y + P.ry + 2, (x, y, i) => {
      const ex = (x - P.x) / P.rx,
        ey = (y - P.y) / P.ry,
        t = Math.sqrt(ex * ex + ey * ey);
      if (t > 1.03) return;
      const a = Math.atan2(ey, ex);
      water(
        i,
        dP * Math.pow(Math.max(0, 1 - t * t), 0.55) + 1 + fbm(x * 0.05, y * 0.05) * 3,
        -Math.sin(a),
        Math.cos(a) * 0.7,
        sstep(1.02, 0.97, t),
        bedCol(x, y, bedP)
      );
    });
  }
  // the hollow of the tsukubai holds a little water
  const Bs = s.basin,
    bh = Bs.r * 0.62,
    hs = Bs.r * 0.36;
  each(Bs.x - hs, Bs.y - hs, Bs.x + hs, Bs.y + hs, (x, y, i) => {
    const m = Math.min(
      sstep(hs, hs - 1, Math.abs(x - Bs.x)),
      sstep(hs, hs - 1, Math.abs(y - Bs.y))
    );
    if (m > 0) {
      Hm[i * 4 + 2] = 0;
      put(i, bh - hs * 0.9, -100, 1, [0.28, 0.27, 0.24], 0.2);
      const j = i * 4;
      Fm[j + 2] = Math.round((hs * 0.6 * 255) / 32);
      Fm[j + 3] = Math.round(m * 255);
    }
  });

  const rockCol = (x: number, y: number, base: RGB, sd: number, top: number): RGB => {
    let c = base.map((v) => v * (0.82 + 0.32 * fbm(x * 0.07 + sd, y * 0.07))) as RGB;
    const g = hash2(Math.floor(x * 1.4) + sd * 7, Math.floor(y * 1.4));
    if (g < 0.07) c = c.map((v) => v * 0.62) as RGB;
    else if (g > 0.93) c = c.map((v) => Math.min(1, v * 1.25)) as RGB;
    const li = fbm(x * 0.11 + 40 + sd, y * 0.11);
    if (li > 0.6 && top > 0.45) c = mixc(c, [0.7, 0.73, 0.6], Math.min(1, (li - 0.6) * 5) * 0.6);
    return c;
  };
  // moss islands: domed cushions of sugigoke with a rolled, darker edge
  for (const isl of s.islands) {
    let rm = 0;
    for (let a = 0; a < TAU; a += 0.1) rm = Math.max(rm, isl.r(a));
    each(isl.x - rm - 2, isl.y - rm - 2, isl.x + rm + 2, isl.y + rm + 2, (x, y, i) => {
      const dx = x - isl.x,
        dy = y - isl.y,
        rr = isl.r(Math.atan2(dy, dx)) * (1 + 0.05 * (vnoise(x * 0.12, y * 0.12) - 0.5)),
        t = Math.hypot(dx, dy) / rr;
      if (t > 1.04) return;
      const tuft = vnoise(x * 0.55, y * 0.55),
        ht =
          isl.h * Math.pow(Math.max(0, 1 - t * t), 0.42) +
          (fbm(x * 0.12, y * 0.12) - 0.5) * isl.h * 0.35 +
          tuft * 0.9 * sstep(1, 0.8, t),
        v = fbm(x * 0.05 + isl.seed, y * 0.05),
        mi = Math.min(s.moss.length - 1, Math.floor(v * s.moss.length * 0.999));
      let c = mixc(s.moss[mi], s.moss[(mi + 1) % s.moss.length], vnoise(x * 0.2, y * 0.2) * 0.5);
      c = c.map((q) => q * (0.78 + 0.35 * tuft)) as RGB;
      if (t > 0.86) c = c.map((q) => q * (1 - (t - 0.86) * 1.6)) as RGB;
      put(i, ht, -100, sstep(1.03, 0.96, t), c, 0.08);
      ob[i] = 1;
    });
  }
  // stones: weathered granite, a dome cut by a few planes, pitted, with lichen and a moss collar
  for (const st of s.stones) {
    const r = rndf(st.seed),
      planes: number[][] = [];
    for (let q = 0; q < 6; q++) {
      const a = r() * TAU;
      planes.push([Math.cos(a), Math.sin(a), 0.55 + r() * 0.7, 1.02 + r() * 0.25]);
    }
    const p1 = r() * TAU,
      p2 = r() * TAU,
      p3 = r() * TAU,
      cs = Math.cos(st.rot),
      sn = Math.sin(st.rot),
      R0 = Math.max(st.a, st.b) * 1.25;
    each(st.x - R0, st.y - R0, st.x + R0, st.y + R0, (x, y, i) => {
      const dx = x - st.x,
        dy = y - st.y,
        u = (dx * cs + dy * sn) / st.a,
        v = (-dx * sn + dy * cs) / st.b,
        th = Math.atan2(v, u),
        edge =
          1 +
          0.11 * Math.sin(3 * th + p1) +
          0.06 * Math.sin(5 * th + p2) +
          0.035 * Math.sin(9 * th + p3) +
          0.05 * (vnoise(x * 0.15, y * 0.15) - 0.5),
        t = Math.hypot(u, v) / edge;
      if (t > 1.05) return;
      let ht = st.h * Math.pow(Math.max(0, 1 - Math.pow(t, 2.3)), 0.5);
      let pm = 1e9;
      for (const pl of planes)
        pm = Math.min(pm, st.h * (pl[3] - (u * pl[0] + v * pl[1]) * pl[2] * 0.6));
      const kk = st.h * 0.1,
        hh = Math.max(0, Math.min(1, 0.5 + (pm - ht) / (2 * kk)));
      ht = pm + (ht - pm) * hh - kk * hh * (1 - hh);
      ht +=
        (fbm(x * 0.22, y * 0.22) - 0.5) * st.h * 0.07 - (vnoise(x * 0.7, y * 0.7) > 0.8 ? 0.4 : 0);
      ht = Math.max(0.5, ht);
      let c = rockCol(x, y, st.col, st.seed, ht / st.h);
      if (st.collar && t > 0.8)
        c = mixc(c, s.moss[0], sstep(0.8, 1, t) * (0.5 + 0.5 * vnoise(x * 0.3, y * 0.3)));
      put(i, ht, -100, sstep(1.04, 0.97, t), c, 0.3);
      ob[i] = 1;
    });
  }
  // pebbles: on stream banks and around the pond (the bigger rim stones)
  for (const pb of s.pebbles) {
    const cs = Math.cos(pb.rot),
      sn = Math.sin(pb.rot),
      R0 = Math.max(pb.rx, pb.ry) + 1;
    each(pb.x - R0, pb.y - R0, pb.x + R0, pb.y + R0, (x, y, i) => {
      const dx = x - pb.x,
        dy = y - pb.y,
        u = (dx * cs + dy * sn) / pb.rx,
        v = (-dx * sn + dy * cs) / pb.ry,
        th = Math.atan2(v, u),
        t =
          Math.hypot(u, v) *
          (1 +
            0.1 * Math.sin(th * 3 + pb.x) +
            0.06 * Math.sin(th * 5 + pb.y) +
            0.08 * (vnoise(x * 0.4, y * 0.4) - 0.5));
      if (t > 1.05) return;
      const ht =
        Math.min(pb.rx, pb.ry) * (pb.rim ? 0.42 : 0.5) * Math.pow(Math.max(0, 1 - t * t), 0.6) +
        (fbm(x * 0.5, y * 0.5) - 0.5) * 0.5;
      const c = rockCol(x, y, pb.col, 3, 0.2).map(
        (q) => q * (0.8 + 0.25 * vnoise(x * 0.2, y * 0.2))
      ) as RGB;
      put(i, ht, -100, sstep(1.05, 0.92, t), c, 0.25);
      if (pb.rim) ob[i] = 1;
    });
  }
  // karikomi: clipped shrubs, leafy domes; azaleas flower in spring
  for (const b of s.bushes) {
    each(b.x - b.r - 2, b.y - b.r - 2, b.x + b.r + 2, b.y + b.r + 2, (x, y, i) => {
      const dx = x - b.x,
        dy = y - b.y,
        rr = b.r * (1 + 0.06 * (vnoise(x * 0.06, y * 0.06) - 0.5)),
        t = Math.hypot(dx, dy) / rr;
      if (t > 1.04) return;
      const lf = vnoise(x * 0.75, y * 0.75),
        ht =
          b.r * 0.55 * Math.sqrt(Math.max(0, 1 - t * t)) +
          (fbm(x * 0.2, y * 0.2) - 0.5) * b.r * 0.12 +
          lf * 1.2;
      let c = mixc(s.bush[0], s.bush[1], fbm(x * 0.09, y * 0.09));
      c = c.map((q) => q * (0.65 + 0.55 * lf)) as RGB;
      if (s.bloom && hash2(Math.floor(x * 0.6), Math.floor(y * 0.6)) > 0.82 && lf > 0.4)
        c = s.bloom[Math.floor(hash2(Math.floor(x), Math.floor(y)) * s.bloom.length)];
      put(i, ht, -100, sstep(1.03, 0.95, t), c, 0.06);
      ob[i] = 1;
    });
  }
  // tsukubai: a round granite basin with a square hollow, front stones and a bamboo spout
  {
    const r = Bs.r,
      gran: RGB = [0.5, 0.5, 0.48];
    each(Bs.x - r - 2, Bs.y - r - 2, Bs.x + r + 2, Bs.y + r + 2, (x, y, i) => {
      const dx = x - Bs.x,
        dy = y - Bs.y,
        t = Math.hypot(dx, dy) / (r * (1 + 0.05 * Math.sin(Math.atan2(dy, dx) * 3)));
      if (t > 1.04) return;
      if (Math.abs(dx) < hs && Math.abs(dy) < hs) return;
      const ht =
        bh * Math.pow(Math.max(0, 1 - Math.pow(t, 4)), 0.35) + (fbm(x * 0.3, y * 0.3) - 0.5) * 1.2;
      put(i, ht, -100, sstep(1.03, 0.95, t), rockCol(x, y, gran, 9, ht / bh), 0.35);
      ob[i] = 1;
    });
    const fronts: number[][] = [
      [0, 1.55, 0.62, 0.42, 2.4],
      [-1.35, 0.85, 0.36, 0.3, 3.5],
      [1.3, 0.9, 0.32, 0.28, 3],
    ];
    let sd = 50;
    for (const f of fronts) {
      {
        const st: TStone = {
          x: Bs.x + f[0] * r,
          y: Bs.y + f[1] * r,
          a: f[2] * r,
          b: f[3] * r,
          rot: sd * 0.7,
          h: f[4],
          col: [0.55, 0.54, 0.5],
          seed: sd++,
          collar: false,
        };
        const cs = Math.cos(st.rot),
          sn = Math.sin(st.rot);
        each(st.x - st.a - 1, st.y - st.a - 1, st.x + st.a + 1, st.y + st.a + 1, (x, y, i) => {
          const dx = x - st.x,
            dy = y - st.y,
            u = (dx * cs + dy * sn) / st.a,
            v = (-dx * sn + dy * cs) / st.b,
            t = Math.hypot(u, v);
          if (t > 1.04) return;
          const ht = st.h * Math.pow(Math.max(0, 1 - Math.pow(t, 6)), 0.3);
          put(i, ht, -100, sstep(1.03, 0.94, t), rockCol(x, y, st.col, st.seed, 0.3), 0.2);
          ob[i] = 1;
        });
      }
    }
    // bamboo spout resting over the basin, held a little above it (it casts a thin shadow)
    const ax = Bs.x - r * 1.9,
      ay = Bs.y - r * 1.15,
      bx = Bs.x - hs * 0.4,
      by = Bs.y - hs * 0.5,
      bl = Math.hypot(bx - ax, by - ay),
      br = Math.max(1.4, r * 0.11);
    each(
      Math.min(ax, bx) - 3,
      Math.min(ay, by) - 3,
      Math.max(ax, bx) + 3,
      Math.max(ay, by) + 3,
      (x, y, i) => {
        const u = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (bl * bl);
        if (u < 0 || u > 1) return;
        const d = Math.hypot(x - ax - (bx - ax) * u, y - ay - (by - ay) * u);
        if (d > br + 0.6) return;
        const node = Math.abs(((u * bl) % 9) - 4.5) < 0.6 ? 0.8 : 1,
          ht = bh + 3 + Math.sqrt(Math.max(0, br * br - d * d));
        put(
          i,
          ht,
          u < 0.08 ? -100 : bh + 1,
          sstep(br + 0.6, br - 0.4, d),
          [0.62 * node, 0.6 * node, 0.32 * node],
          0.4
        );
      }
    );
  }
  // yukimi-dōrō from above: a broad hexagonal roof with a knob, three legs, the fire box below
  {
    const L = s.lamp,
      Rr = L.h * 0.36,
      top = L.h * 0.42,
      roofLow = top - L.h * 0.13,
      thick = L.h * 0.08;
    const legs = [0, 1, 2].map((q) => Math.PI / 2 + (q * TAU) / 3 + 0.3);
    each(L.x - Rr - 2, L.y - Rr - 2, L.x + Rr + 2, L.y + Rr + 2, (x, y, i) => {
      const dx = x - L.x,
        dy = y - L.y,
        ax = Math.abs(dx),
        ay = Math.abs(dy),
        r = Math.hypot(dx, dy) / Rr,
        // carved granite, not a machined hexagon: softened corners and a worn, uneven edge
        hx =
          (Math.max(ax * 0.866 + ay * 0.5, ay) / Rr) * 0.72 +
          r * 0.28 +
          (fbm(x * 0.07 + 5, y * 0.07) - 0.5) * 0.07;
      if (hx > 1.03) return;
      const a = Math.atan2(dy, dx),
        cor = Math.cos(6 * (a - Math.PI / 6)),
        rid = Math.pow(Math.max(0, cor), 6);
      let ht =
        top -
        (top - roofLow) * Math.pow(hx, 1.4) +
        rid * 0.7 * hx +
        (hx > 0.84 ? (hx - 0.84) * 4 * rid : 0) +
        (fbm(x * 0.35, y * 0.35) - 0.5) * 0.9;
      const kn = L.h * 0.07;
      if (r < 0.2) ht = Math.max(ht, top + kn * Math.sqrt(Math.max(0, 1 - (r / 0.2) ** 2)));
      let cmin = top - L.h * 0.13 - thick;
      if (r < 0.32) cmin = L.h * 0.12;
      for (const la of legs)
        if (
          Math.hypot(dx - Math.cos(la) * Rr * 0.68, dy - Math.sin(la) * Rr * 0.68) <
          Math.max(2, L.h * 0.045)
        )
          cmin = -100;
      let c = rockCol(x, y, [0.58, 0.58, 0.55], 77, 0.8);
      c = c.map((q) => q * (1 - rid * 0.1) * (0.9 + fbm(x * 0.2 + 9, y * 0.2) * 0.2)) as RGB;
      c = mixc(c, s.moss[2], sstep(0.52, 0.7, fbm(x * 0.1, y * 0.1)) * 0.55);
      put(i, ht, cmin, sstep(1.03, 0.97, hx), c, 0.08);
    });
    each(L.x - Rr * 0.6, L.y - Rr * 0.6, L.x + Rr * 0.6, L.y + Rr * 0.6, (x, y, i) => {
      if (Math.hypot(x - L.x, y - L.y) < Rr * 0.55) ob[i] = 1;
    });
  }
  // the red bridge: an arched deck with rails and posts, standing clear of the water
  {
    const B = s.bridge,
      cs = Math.cos(B.a),
      sn = Math.sin(B.a),
      R0 = B.len / 2 + B.w;
    const red: RGB = [0.7, 0.2, 0.12];
    each(B.x - R0, B.y - R0, B.x + R0, B.y + R0, (x, y, i) => {
      const dx = x - B.x,
        dy = y - B.y,
        u = dx * cs + dy * sn,
        v = -dx * sn + dy * cs,
        hl = B.len / 2,
        hw = B.w / 2;
      if (Math.abs(u) > hl + 0.6 || Math.abs(v) > hw + 0.6) return;
      const arch = 3 + B.w * 0.45 * (1 - (u / hl) ** 2);
      let ht = arch,
        c: RGB = [0.62, 0.42, 0.28];
      const seam = Math.abs(((((u + hl) % 3.6) + 3.6) % 3.6) - 1.8) < 0.35;
      c = seam
        ? [0.4, 0.27, 0.18]
        : (c.map((q) => q * (0.85 + 0.25 * vnoise(u * 0.4, v * 2))) as RGB);
      if (Math.abs(v) > hw - 1.8) {
        ht += 2.6;
        c = red;
        if (Math.abs((((u + hl) % (B.len / 4)) + B.len / 4) % (B.len / 4)) < 1.6) ht += 1.8;
      }
      const end = Math.abs(u) > hl - 3;
      const m = Math.min(
        sstep(hl + 0.6, hl - 0.4, Math.abs(u)),
        sstep(hw + 0.6, hw - 0.4, Math.abs(v))
      );
      put(i, ht, end ? -100 : ht - 2.6, m, c, 0.2);
      if (end) ob[i] = 1;
    });
  }
  // the garden's edge: rounded stones of uneven size set into a bed of moss, drifting in and out
  // from the frame, so it reads as a place rather than a drawn border
  {
    const bw = s.curb,
      SS = Math.min(s.W, s.H),
      reach = bw * 3.4 + SS * 0.05,
      L = bw * 4.2;
    for (let ty = 0; ty < h; ty++)
      for (let tx = 0; tx < w; tx++) {
        const x = (tx + 0.5) / k,
          y = (ty + 0.5) / k,
          ex = Math.min(x, s.W - x),
          ey = Math.min(y, s.H - y),
          e = Math.min(ex, ey);
        if (e > reach) continue;
        const i = ty * w + tx,
          side = ex < ey ? (x < s.W / 2 ? 0 : 1) : y < s.H / 2 ? 2 : 3,
          along = (side < 2 ? y : x) + side * 131,
          j0 = Math.floor(along / L);
        // the nearest stone among this cell and its neighbours
        let best = 9,
          bj = 0,
          bq = 0;
        for (let j = j0 - 1; j <= j0 + 1; j++) {
          if (hash2(j, side + 21) < 0.12) continue; // a gap now and then
          const sz = 0.55 + 0.65 * hash2(j, side + 5),
            ca = (j + 0.5 + (hash2(j, side + 1) - 0.5) * 0.4) * L,
            a = L * 0.5 * (0.55 + 0.4 * sz),
            b = bw * (0.6 + 0.35 * sz),
            ce = b + bw * (0.25 + 0.9 * hash2(j, side + 2)),
            rot = (hash2(j, side + 4) - 0.5) * 0.5,
            du = along - ca,
            dv = e - ce,
            u = (du * Math.cos(rot) + dv * Math.sin(rot)) / a,
            v = (-du * Math.sin(rot) + dv * Math.cos(rot)) / b,
            q =
              Math.pow(Math.pow(Math.abs(u), 2.6) + Math.pow(Math.abs(v), 2.6), 1 / 2.6) +
              (vnoise(x * 0.25, y * 0.25) - 0.5) * 0.14;
          if (q < best) {
            best = q;
            bj = j;
            bq = sz;
          }
        }
        if (best < 1.05) {
          const ac = Math.sqrt(Math.max(0, 1 - best * best)),
            hj = (1.6 + 2.2 * hash2(bj, side + 9)) * bq + 0.8,
            ht = hj * (0.35 + 0.65 * ac),
            cov = sstep(1.05, 0.9, best),
            tone = 0.4 + 0.16 * hash2(bj, side + 11),
            c = rockCol(x, y, [tone, tone * 0.98, tone * 0.93], 5 + side, 0.4 + 0.4 * ac);
          put(i, ht, -100, cov, c, 0.08);
          if (cov > 0.99) continue;
        }
        // moss: a bed along the frame, and tongues reaching into the gravel
        const mw =
          bw * (0.9 + 0.8 * fbm(along * 0.03, side * 3)) +
          SS * 0.05 * Math.max(0, fbm(along * 0.012, side * 5 + 7) * 2 - 0.75);
        if (e < mw) {
          const mi = (((side + bj) % s.moss.length) + s.moss.length) % s.moss.length,
            q = sstep(mw, mw * 0.6, e),
            c = mixc(s.moss[mi], s.moss[(mi + 1) % s.moss.length], vnoise(x * 0.2, y * 0.2));
          put(i, 0.9 * q + 0.4 * vnoise(x * 0.5, y * 0.5), -100, q, c, 0.02);
        }
      }
  }
  // distance to the nearest obstacle, at half resolution, softened so ring seams merge
  const dk = 0.5,
    dw = Math.ceil(s.W * dk),
    dh = Math.ceil(s.H * dk),
    om = new Uint8Array(dw * dh);
  for (let y = 0; y < dh; y++)
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(w - 1, Math.floor(((x + 0.5) / dk) * k)),
        sy = Math.min(h - 1, Math.floor(((y + 0.5) / dk) * k));
      om[y * dw + x] = ob[sy * w + sx];
    }
  const D = edt(om, dw, dh);
  const tmp = new Float32Array(dw * dh);
  for (let it = 0; it < 2; it++) {
    for (let y = 0; y < dh; y++)
      for (let x = 0; x < dw; x++) {
        let sum = 0,
          c = 0;
        for (let oy = -1; oy <= 1; oy++)
          for (let ox = -1; ox <= 1; ox++) {
            const xx = x + ox,
              yy = y + oy;
            if (xx < 0 || yy < 0 || xx >= dw || yy >= dh) continue;
            sum += D[yy * dw + xx];
            c++;
          }
        tmp[y * dw + x] = sum / c;
      }
    D.set(tmp);
  }
  for (let i = 0; i < D.length; i++) D[i] = Math.max(0, D[i] / dk - 0.5);
  return { w, h, k, Hm, Am, Fm, dw, dh, D };
}

const lampR = (s: TScene) => s.lamp.h * (s.dark ? 0.75 : 0.55);

/* ---------------- GL ---------------- */
/**
 * Software GL (SwiftShader, llvmpipe, WARP) is what a browser falls back to when the GPU is
 * blocklisted, missing or remote (VMs, remote desktops, CI). It is several times slower there than
 * the CPU-lit 2D terrain, which is made for exactly that case: at 1440x900 a frame took ~200 ms
 * against ~17 ms, enough to starve input. So software GL is treated as "no WebGL2" and the light
 * path is used. `window.__ZG_FORCE_GL__` keeps the GL path reachable for tests.
 */
function isSoftwareGl(gl: WebGL2RenderingContext): boolean {
  if ((window as unknown as { __ZG_FORCE_GL__?: boolean }).__ZG_FORCE_GL__) return false;
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}

export function createTerrain(onLost: () => void): Terrain | null {
  const canvas = document.createElement('canvas');
  canvas.className = 'zg-gl';
  canvas.setAttribute('aria-hidden', 'true');
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'low-power',
    });
  } catch {
    gl = null;
  }
  if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
  if (isSoftwareGl(gl)) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  const G = gl;
  const sh = (type: number, src: string) => {
    const s = G.createShader(type)!;
    G.shaderSource(s, src);
    G.compileShader(s);
    if (!G.getShaderParameter(s, G.COMPILE_STATUS))
      throw new Error(G.getShaderInfoLog(s) || 'shader');
    return s;
  };
  const prog = (fs: string) => {
    const p = G.createProgram()!;
    G.attachShader(p, sh(G.VERTEX_SHADER, VS));
    G.attachShader(p, sh(G.FRAGMENT_SHADER, fs));
    G.bindAttribLocation(p, 0, 'aP');
    G.linkProgram(p);
    if (!G.getProgramParameter(p, G.LINK_STATUS)) throw new Error(G.getProgramInfoLog(p) || 'link');
    const u: Record<string, WebGLUniformLocation | null> = {};
    const n = G.getProgramParameter(p, G.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const name = G.getActiveUniform(p, i)!.name.replace(/\[0\]$/, '');
      u[name] = G.getUniformLocation(p, name);
    }
    return { p, u };
  };
  let bake: ReturnType<typeof prog>, show: ReturnType<typeof prog>;
  try {
    bake = prog(BAKE);
    show = prog(SHOW);
  } catch (e) {
    console.warn('Zen garden terrain unavailable:', e);
    return null;
  }
  const vb = G.createBuffer();
  G.bindBuffer(G.ARRAY_BUFFER, vb);
  G.bufferData(G.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), G.STATIC_DRAW);
  G.enableVertexAttribArray(0);
  G.vertexAttribPointer(0, 2, G.FLOAT, false, 0, 0);

  const tex = (filter: number) => {
    const t = G.createTexture()!;
    G.bindTexture(G.TEXTURE_2D, t);
    G.texParameteri(G.TEXTURE_2D, G.TEXTURE_MIN_FILTER, filter);
    G.texParameteri(G.TEXTURE_2D, G.TEXTURE_MAG_FILTER, filter);
    G.texParameteri(G.TEXTURE_2D, G.TEXTURE_WRAP_S, G.CLAMP_TO_EDGE);
    G.texParameteri(G.TEXTURE_2D, G.TEXTURE_WRAP_T, G.CLAMP_TO_EDGE);
    return t;
  };
  const tH = tex(G.LINEAR),
    tA = tex(G.LINEAR),
    tF = tex(G.LINEAR),
    tD = tex(G.LINEAR),
    tS = tex(G.LINEAR),
    tK = tex(G.LINEAR),
    tLit = tex(G.LINEAR),
    tAux = tex(G.NEAREST);
  G.bindTexture(G.TEXTURE_2D, tK);
  G.texImage2D(G.TEXTURE_2D, 0, G.RGBA8, 1, 1, 0, G.RGBA, G.UNSIGNED_BYTE, new Uint8Array(4));
  const fb = G.createFramebuffer();

  let W = 0,
    H = 0,
    ow = 0,
    oh = 0,
    scene: TScene | null = null,
    maps: Maps | null = null,
    S: Float32Array | null = null,
    lost = false;
  const dirty: number[][] = [];
  // cap the GL resolution: at most 1.5x, and about 1.3 million pixels on big screens
  const kOf = (dpr: number) =>
    Math.max(0.75, Math.min(dpr, 1.5, Math.sqrt(1.3e6 / Math.max(1, W * H))));
  let k = 1;

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    onLost();
  });

  const sun = (dark: boolean) => {
    const el = dark ? 0.5 : 0.48,
      az = dark ? [0.7, -0.71] : [-0.78, -0.62];
    return [az[0] * Math.cos(el), az[1] * Math.cos(el), Math.sin(el)];
  };
  function upload() {
    if (!maps || !scene) return;
    const m = maps;
    G.pixelStorei(G.UNPACK_ALIGNMENT, 1);
    G.bindTexture(G.TEXTURE_2D, tH);
    G.texImage2D(G.TEXTURE_2D, 0, G.RGBA16F, m.w, m.h, 0, G.RGBA, G.FLOAT, m.Hm);
    G.bindTexture(G.TEXTURE_2D, tA);
    G.texImage2D(G.TEXTURE_2D, 0, G.RGBA8, m.w, m.h, 0, G.RGBA, G.UNSIGNED_BYTE, m.Am);
    G.bindTexture(G.TEXTURE_2D, tF);
    G.texImage2D(G.TEXTURE_2D, 0, G.RGBA8, m.w, m.h, 0, G.RGBA, G.UNSIGNED_BYTE, m.Fm);
    G.bindTexture(G.TEXTURE_2D, tD);
    G.texImage2D(G.TEXTURE_2D, 0, G.R16F, m.dw, m.dh, 0, G.RED, G.FLOAT, m.D);
    if (!S || S.length !== m.dw * m.dh) {
      S = new Float32Array(m.dw * m.dh).fill(9999);
      G.bindTexture(G.TEXTURE_2D, tS);
      G.texImage2D(G.TEXTURE_2D, 0, G.R16F, m.dw, m.dh, 0, G.RED, G.FLOAT, S);
    }
  }
  function target() {
    G.bindTexture(G.TEXTURE_2D, tLit);
    G.texImage2D(G.TEXTURE_2D, 0, G.RGBA8, ow, oh, 0, G.RGBA, G.UNSIGNED_BYTE, null);
    G.bindTexture(G.TEXTURE_2D, tAux);
    G.texImage2D(G.TEXTURE_2D, 0, G.RGBA8, ow, oh, 0, G.RGBA, G.UNSIGNED_BYTE, null);
    G.bindFramebuffer(G.FRAMEBUFFER, fb);
    G.framebufferTexture2D(G.FRAMEBUFFER, G.COLOR_ATTACHMENT0, G.TEXTURE_2D, tLit, 0);
    G.framebufferTexture2D(G.FRAMEBUFFER, G.COLOR_ATTACHMENT1, G.TEXTURE_2D, tAux, 0);
    G.drawBuffers([G.COLOR_ATTACHMENT0, G.COLOR_ATTACHMENT1]);
    G.bindFramebuffer(G.FRAMEBUFFER, null);
  }
  const bind = (unit: number, t: WebGLTexture, loc: WebGLUniformLocation | null | undefined) => {
    G.activeTexture(G.TEXTURE0 + unit);
    G.bindTexture(G.TEXTURE_2D, t);
    if (loc) G.uniform1i(loc, unit);
  };
  /** css rect -> scissor in output pixels (GL origin bottom-left) */
  const sc = (r: number[]) => {
    const x0 = Math.max(0, Math.floor(r[0] * k) - 1),
      y0 = Math.max(0, Math.floor(r[1] * k) - 1),
      x1 = Math.min(ow, Math.ceil(r[2] * k) + 1),
      y1 = Math.min(oh, Math.ceil(r[3] * k) + 1);
    if (x1 <= x0 || y1 <= y0) return false;
    G.scissor(x0, oh - y1, x1 - x0, y1 - y0);
    return true;
  };
  function runBake(rects: number[][] | null) {
    if (!scene || !maps) return;
    const s = scene,
      u = bake.u,
      L = sun(s.dark);
    G.useProgram(bake.p);
    G.bindFramebuffer(G.FRAMEBUFFER, fb);
    G.viewport(0, 0, ow, oh);
    bind(0, tH, u.uH);
    bind(1, tA, u.uA);
    bind(2, tD, u.uD);
    bind(3, tS, u.uS);
    G.uniform2f(u.uRes, W, H);
    G.uniform2f(u.uOut, ow, oh);
    G.uniform1f(u.uGap, s.gap);
    G.uniform1f(u.uAmp, s.gap * 0.27);
    G.uniform1f(u.uSnow, s.snow ? 1 : 0);
    const tn = L[2] / Math.hypot(L[0], L[1]);
    G.uniform1f(u.uTan, tn);
    G.uniform1f(u.uMaxT, Math.min(160, (s.lamp.h * 0.5) / tn));
    G.uniform3f(u.uL, L[0], L[1], L[2]);
    if (s.dark) {
      G.uniform3f(u.uSun, 0.42, 0.5, 0.78);
      G.uniform3f(u.uSky, 0.13, 0.16, 0.3);
    } else {
      G.uniform3f(u.uSun, 1.05, 0.98, 0.86);
      G.uniform3f(u.uSky, 0.5, 0.54, 0.62);
    }
    G.uniform3f(u.uSand, s.sand[0], s.sand[1], s.sand[2]);
    if (rects) {
      G.enable(G.SCISSOR_TEST);
      for (const r of rects) if (sc(r)) G.drawArrays(G.TRIANGLES, 0, 3);
      G.disable(G.SCISSOR_TEST);
    } else G.drawArrays(G.TRIANGLES, 0, 3);
    G.bindFramebuffer(G.FRAMEBUFFER, null);
  }
  let koiW = 0,
    koiH = 0,
    lastShow = 0;
  function runShow(d: TDyn, rects: number[][] | null) {
    if (!scene) return;
    const s = scene,
      u = show.u,
      L = sun(s.dark);
    G.useProgram(show.p);
    G.viewport(0, 0, ow, oh);
    bind(0, tLit, u.uLit);
    bind(1, tAux, u.uAux);
    bind(2, tF, u.uF);
    bind(3, tA, u.uA);
    bind(4, tH, u.uH);
    G.activeTexture(G.TEXTURE5);
    G.bindTexture(G.TEXTURE_2D, tK);
    if (d.koi && d.koi.width > 1) {
      if (d.koi.width !== koiW || d.koi.height !== koiH) {
        G.texImage2D(G.TEXTURE_2D, 0, G.RGBA8, G.RGBA, G.UNSIGNED_BYTE, d.koi);
        koiW = d.koi.width;
        koiH = d.koi.height;
      } else G.texSubImage2D(G.TEXTURE_2D, 0, 0, 0, G.RGBA, G.UNSIGNED_BYTE, d.koi);
    }
    G.uniform1i(u.uK, 5);
    G.uniform4f(u.uKR, d.koiRect[0], d.koiRect[1], d.koi ? d.koiRect[2] : 0, d.koiRect[3]);
    G.uniform2f(u.uRes, W, H);
    G.uniform2f(u.uOut, ow, oh);
    G.uniform1f(u.uT, d.t);
    G.uniform1f(u.uLampOn, d.lamp);
    G.uniform4f(u.uLamp, s.lamp.x, s.lamp.y, s.lamp.h * 0.2, lampR(s));
    G.uniform3f(u.uLampC, ...((s.dark ? [1.25, 0.72, 0.3] : [0.5, 0.32, 0.14]) as RGB));
    let rin = 1e9,
      rout = 0;
    for (let a = 0; a < TAU; a += 0.1) {
      rin = Math.min(rin, s.ring.rIn(a));
      rout = Math.max(rout, s.ring.rOut(a));
    }
    G.uniform4f(u.uKaf, s.ring.x, s.ring.y, rin, rout);
    G.uniform4f(u.uPond, s.pond.x, s.pond.y, s.pond.rx, s.pond.ry);
    G.uniform1f(u.uKS, d.kafkaSpeed);
    G.uniform1f(u.uLag, d.lag);
    G.uniform1f(u.uSp, d.speed);
    G.uniform1f(u.uBP, d.bp);
    G.uniform1f(u.uSnow, s.snow ? 1 : 0);
    G.uniform1f(u.uNight, s.dark ? 1 : 0);
    const rp = new Float32Array(64);
    const n = Math.min(16, d.rip.length);
    for (let i = 0; i < n; i++) rp.set([d.rip[i].x, d.rip[i].y, d.rip[i].r, d.rip[i].a], i * 4);
    G.uniform4fv(u.uRip, rp);
    G.uniform1i(u.uRipN, n);
    const dn = new Float32Array(24);
    d.down.slice(0, 6).forEach((q, i) => dn.set([q.x, q.y, q.r, q.a], i * 4));
    G.uniform4fv(u.uDown, dn);
    const pr = new Float32Array(16);
    s.prod.slice(0, 4).forEach((q, i) => pr.set(q, i * 4));
    G.uniform4fv(u.uProd, pr);
    const w0 = s.water[2],
      w1 = s.water[1];
    const dim = s.dark ? 0.3 : 1;
    G.uniform3f(
      u.uW0,
      (w0[0] * 0.5 + w1[0] * 0.35) * dim,
      (w0[1] * 0.5 + w1[1] * 0.35) * dim,
      (w0[2] * 0.5 + w1[2] * 0.4) * dim
    );
    G.uniform3f(u.uW1, w1[0], w1[1], w1[2]);
    if (s.dark) G.uniform3f(u.uSkyR, 0.2, 0.25, 0.44);
    else G.uniform3f(u.uSkyR, 0.62, 0.72, 0.84);
    G.uniform3f(u.uL, L[0], L[1], L[2]);
    G.uniform3f(u.uSunC, ...((s.dark ? [0.5, 0.58, 0.85] : [1.1, 1.02, 0.9]) as RGB));
    G.uniform3f(u.uSand, s.sand[0], s.sand[1], s.sand[2]);
    if (rects) {
      G.enable(G.SCISSOR_TEST);
      for (const r of rects) if (sc(r)) G.drawArrays(G.TRIANGLES, 0, 3);
      G.disable(G.SCISSOR_TEST);
    } else G.drawArrays(G.TRIANGLES, 0, 3);
  }

  return {
    canvas,
    resize(w, h, dpr) {
      W = w;
      H = h;
      k = kOf(dpr);
      ow = Math.max(1, Math.round(w * k));
      oh = Math.max(1, Math.round(h * k));
      canvas.width = ow;
      canvas.height = oh;
      S = null;
      target();
    },
    build(s) {
      if (lost) return;
      scene = s;
      maps = bakeMaps(s, Math.min(k, 1.5));
      upload();
      dirty.length = 0;
      runBake(null);
    },
    frame(d, full) {
      if (lost || !scene) return;
      if (dirty.length) {
        const r = dirty.splice(0);
        runBake(r);
        runShow(d, r);
      }
      const now = performance.now();
      if (full) {
        runShow(d, null);
        lastShow = now;
      } else if (now - lastShow > 30) {
        // moving water at ~30 Hz is plenty, and halves the GPU work on phones
        lastShow = now;
        const L = scene.lamp,
          r = lampR(scene) * 3.5;
        runShow(
          d,
          d.lamp > 0 && scene.dark
            ? [...scene.live, [L.x - r, L.y - r, L.x + r, L.y + r]]
            : scene.live
        );
      }
    },
    stroke(a, b) {
      if (!maps || !S || !scene) return;
      const m = maps,
        g = scene.gap * 3,
        dk = m.dw / W,
        x0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - g) * dk)),
        y0 = Math.max(0, Math.floor((Math.min(a.y, b.y) - g) * dk)),
        x1 = Math.min(m.dw - 1, Math.ceil((Math.max(a.x, b.x) + g) * dk)),
        y1 = Math.min(m.dh - 1, Math.ceil((Math.max(a.y, b.y) + g) * dk)),
        bx = b.x - a.x,
        by = b.y - a.y,
        l2 = bx * bx + by * by || 1;
      if (x1 < x0 || y1 < y0) return;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const px = (x + 0.5) / dk,
            py = (y + 0.5) / dk,
            u = Math.min(1, Math.max(0, ((px - a.x) * bx + (py - a.y) * by) / l2)),
            d = Math.hypot(px - a.x - bx * u, py - a.y - by * u),
            i = y * m.dw + x;
          if (d < S[i]) S[i] = d;
        }
      const rw = x1 - x0 + 1,
        rh = y1 - y0 + 1,
        sub = new Float32Array(rw * rh);
      for (let y = 0; y < rh; y++)
        sub.set(S.subarray((y0 + y) * m.dw + x0, (y0 + y) * m.dw + x0 + rw), y * rw);
      G.bindTexture(G.TEXTURE_2D, tS);
      G.pixelStorei(G.UNPACK_ALIGNMENT, 1);
      G.texSubImage2D(G.TEXTURE_2D, 0, x0, y0, rw, rh, G.RED, G.FLOAT, sub);
      dirty.push([x0 / dk - 2, y0 / dk - 2, (x1 + 1) / dk + 2, (y1 + 1) / dk + 2]);
    },
    clearStrokes() {
      if (!maps) return;
      S = null;
      upload();
      if (scene) runBake(null);
    },
    destroy() {
      const ext = G.getExtension('WEBGL_lose_context');
      ext?.loseContext();
      canvas.remove();
    },
  };
}
