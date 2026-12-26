'use strict';
// The goo on the download page: one body, drawn by one shader, that goes to the .spot of the section you are in and takes its form.
// Its eyes, light and skin are the app's own (app/ui/shaders.js). No libraries.

const DROPS = 7, BARS = 11, CAM = 1700; // CAM: px from the camera to the page
const FORMS = ['ball', 'music', 'clock', 'search'];
const DIGITS = { w: 640, h: 248, soft: 10 }; // the clock's picture: its size, and how far its edge is blurred, which gives the distance to it

const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;

// Page px, y down, z toward you. uBody: its middle and half its size.
const FRAG = `#version 300 es
precision highp float;out vec4 o;
uniform vec2 uRes,uLook,uTurn,uRoot,uSplash;uniform float uS,uT,uSea,uLid,uShake,uBass,uZ,uDigK,uDeep;
uniform vec4 uBody,uW,uFace,uPull,uTip,uHit,uBox,uB[${DROPS}];uniform float uBar[${BARS}];uniform vec3 uLight,uRim;uniform sampler2D uDig;
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float slab(vec2 e,float r){e+=r;return min(max(e.x,e.y),0.)+length(max(e,0.))-r;}
vec3 turn(vec3 q,vec2 a){float c=cos(a.x),s=sin(a.x);q=vec3(c*q.x-s*q.z,q.y,s*q.x+c*q.z);c=cos(a.y);s=sin(a.y);return vec3(q.x,c*q.y-s*q.z,s*q.y+c*q.z);}
vec3 local(vec3 p){vec3 q=p-vec3(uBody.xy,0.);q.xy+=uPull.xy*dot(q.xy,uPull.xy)*(1./uPull.z-1.);return turn(q,uTurn);}
float forms(vec3 q){vec2 h=uBody.zw;float d=0.;
 if(uW.x>.002)d+=uW.x*(length(q)-min(h.x,h.y));
 if(uW.y>.002){float s=box(q,vec3(h.x,h.y,h.y*.2),h.y*.2),w=h.x*1.42/${BARS}.,i=clamp(round(q.x/w),-5.,5.),l=uBar[int(i)+5]*h.y*.95;
  vec3 b=vec3(q.x-i*w,q.y-h.y*.42,q.z-h.y*.17);b.y-=clamp(b.y,-l,0.);
  d+=uW.y*smin(s,length(b)-w*.3,w*.4);}
 if(uW.z>.002){vec2 u=q.xy/(2.*h)+.5,c=clamp(u,0.,1.);
  d+=uW.z*slab(vec2((.5-textureLod(uDig,c,0.).r)*uDigK+length((u-c)*2.*h),abs(q.z)-h.y*.17),h.y*.13);}
 if(uW.w>.002){vec3 c=q;c.x-=clamp(c.x,h.y-h.x,h.x-h.y);d+=uW.w*(length(c)-h.y);}
 return d;}
float map(vec3 p){vec3 q=local(p);float R=uFace.w,d=forms(q);
 d=smin(d,length(q-uFace.xyz)-R,max(R*.7*(1.-uW.x),.001));
 d+=sin(q.x*.021+uT*1.1)*sin(q.y*.024-uT*.9)*sin(q.z*.019+uT*.7)*(1.+R*.025)+uShake*R*.05*sin(q.y/R*8.+uT*19.)*sin(q.x/R*6.-uT*13.);
 float r=length(p-uHit.xyz);d+=sin(r*.07-uHit.w*17.)*exp(-r*.011-uHit.w*3.4)*R*.09;
 for(int i=0;i<${DROPS};i++)d=smin(d,length(p-uB[i].xyz)-uB[i].w,uB[i].w*2.2);
 if(uTip.z>.01){vec3 a=vec3(uRoot,0.),b=vec3(uTip.xy,24.)-a,c=p-a;float h=clamp(dot(c,b)/dot(b,b),0.,1.);
  d=smin(d,length(c-b*h)-mix(uTip.w*2.6,uTip.w,sqrt(h)),R*.32);}
 if(p.y>uSea-340.){float x=p.x-uSplash.x,w=9.*sin(p.x*.0078+uT*1.2)+5.*sin(p.x*.019-uT*1.7)+uSplash.y*cos(x*.03-uT*9.)*exp(-abs(x)*.006);
  d=smin(d,slab(vec2(uSea+w-p.y,abs(p.z)-46.),34.)*.85,54.);}
 return d;}
float tear(vec2 p){p.x=abs(p.x);const float b=(.23-.04)/.66,a=sqrt(1.-b*b);float k=dot(p,vec2(-b,a));
 return k<0.?length(p)-.23:k>a*.66?length(p-vec2(0.,.66))-.04:dot(p,vec2(a,b))-.23;}
float eye(vec2 e){vec2 l=e-vec2(.27,.03);vec2 r=mat2(-.743,.669,-.669,-.743)*l;r.x-=.28*r.y*r.y;return max(tear(r),dot(l,vec2(-.743,-.669))-.11+.52*uLid);}
vec3 env(vec3 r){float t=dot(r,normalize(vec3(-.2,-.9,.5)));
 float w=smoothstep(.035,0.,max(abs(r.x+.16)-.26,abs(r.y+.8)-.12)); // the softbox: the crisp window on wet black things
 return vec3(7.)*pow(max(t,0.),60.)+vec3(2.4)*w+vec3(.9)*smoothstep(.3,.9,t)+vec3(3.)*pow(max(dot(r,normalize(vec3(.95,.1,.3))),0.),25.)
  +uRim*1.8*pow(max(dot(r,normalize(vec3(-.7,.6,.4))),0.),5.)+uLight*(.12+.7*smoothstep(-.5,.9,-r.y));}
const vec3 DEEP=vec3(${[4, 3, 7].map((c) => (c / 255).toFixed(4))});
void main(){vec2 P=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uS,V=uRes/uS;
 if(P.x<uBox.x||P.y<uBox.y||P.x>uBox.z||P.y>uBox.w){if(P.y>uSea+200.){o=vec4(DEEP,1.);return;}if(P.y<uSea-60.){o=vec4(0.);return;}}
 vec3 ro=vec3(V*.5,${CAM}.),rd=normalize(vec3(P-V*.5,-${CAM}.));
 float t=(${CAM}.-uZ)/-rd.z,end=(${CAM}.+uZ)/-rd.z,dm=1e4,tm=t;
 for(int i=0;i<64;i++){float d=map(ro+rd*t);if(d<dm){dm=d;tm=t;}if(d<.2||t>end)break;t+=d*.8;}
 float cov=1.-smoothstep(.25,1.6,dm*uS),sh=0.;
 if(cov<1.&&P.y<uSea-60.){float s=map(vec3(P-vec2(.4,1.)*min(uDeep*.5,34.),-uDeep));float w=mix(100.,uDigK*.4,uW.z);sh=.34*exp(-max(s,0.)*.03)*smoothstep(w,w*.1,s)*smoothstep(uSea-60.,uSea-200.,P.y);} // its shadow on the page
 if(cov<=0.){o=vec4(0.,0.,0.,sh);return;}
 vec3 p=ro+rd*tm,n=vec3(0.);
 for(int i=0;i<4;i++){vec3 v=2.*vec3(((i+3)>>1)&1,(i>>1)&1,i&1)-1.;n+=v*map(p+v*.9);}n=normalize(n);
 n=normalize(n+vec3(.05*sin(p.y*.09+uT*.7+sin(p.x*.05)),.05*sin(p.x*.08-uT*.55+sin(p.y*.06)),0.)); // slow currents under the skin
 vec3 q=local(p),f=turn((q-uFace.xyz)/uFace.w,uLook);float front=smoothstep(.2,.5,f.z/max(length(f),.001))*smoothstep(1.5,1.2,length(f)),ed=1.;
 vec2 e=vec2(abs(f.x),f.y);
 if(front>0.){ed=eye(e);if(ed<.12){vec2 g=vec2(eye(e+vec2(.01,0.)),eye(e+vec2(0.,.01)))-ed;g=g/max(length(g),1e-4)*vec2(sign(f.x),1.); // a lip of goo round each eye
  float u=(ed-.04)/.035;n=normalize(n+vec3((.02*2.*u*exp(-u*u)/.035-.25*exp(-pow((ed+.06)/.05,2.)))*g,0.)*front);}}
 vec3 r=reflect(rd,n);float fre=.04+.96*pow(1.-max(dot(n,-rd),0.),5.);
 vec3 col=vec3(.004,.004,.008)+env(r)*fre+uRim*pow(1.-max(n.z,0.),3.)*(.3+.7*uW.z)*(1.-.75*smoothstep(uSea-60.,uSea,p.y));
 if(uW.y>.01){float up=clamp((uBody.y+uBody.w*.42-p.y)/uBody.w,0.,1.2),hot=smoothstep(1.,uBody.z*.03,q.z-uBody.w*.2); // the bars glow toward their tips, with the beat
  hot*=smoothstep(1.4,1.9,length(f))*step(p.y,uBody.y+uBody.w*.46)*smoothstep(.74,.7,abs(q.x)/uBody.z); // never on its face or its drops
  col+=uW.y*hot*(.5+1.1*uBass)*up*mix(vec3(1.,.06,0.),vec3(2.2,1.05,.16),up*up);}
 col=1.-exp(-col*1.4);
 float px=1.3/(uFace.w*uS),m=smoothstep(px,-px,ed)*front;
 vec3 mem=mix(vec3(.5,.54,.62),vec3(.9,.92,.96),smoothstep(0.,-.13,ed))*mix(.45,1.,smoothstep(0.,.09,.11-.52*uLid-dot(e-vec2(.27,.03),vec2(-.743,-.669))));
 col=mix(col,min(mem+env(r)*.3*fre,1.),m);
 col=mix(col,DEEP,smoothstep(uSea+20.,uSea+130.,p.y)*smoothstep(120.,60.,p.z)); // the deep is flat black, but for what pushes out of it
 o=vec4(col*cov,mix(sh,1.,cov));}`;

// ---------- small helpers ----------

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const rgb = (hex) => [1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2));

/** One step of a spring: o holds the value v and its speed s. */
function spring(o, to, stiff, damp, dt) {
  o.s += ((to - o.v) * stiff - o.s * damp) * dt;
  o.v += o.s * dt;
  return o.v;
}

/** How hard the goo shoves a letter it has moved into: 0 unless it is nearer than it rests, and near enough to touch. */
function shove(dist, rest, reach) {
  return Math.max(0, Math.min(rest, reach) - dist);
}

/** The next sharpness from the mean ms of a frame: fewer pixels when frames come late, never back up to a level that was too slow. */
function pace({ q, max }, mean) {
  if (mean > 21) return { q: Math.max(0.42, q * 0.8), max: Math.max(0.42, q * 0.92) };
  return { q: mean < 17.5 ? Math.min(max, q * 1.1) : q, max };
}

if (typeof document !== 'undefined') start(); else module.exports = { spring, shove, pace };

function start() {
  const root = document.documentElement, $ = (id) => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  root.classList.add('js');

  // ---------- the page ----------

  const sections = [...document.querySelectorAll('section')].map((el) => ({ el, spot: el.querySelector('.spot'), ...el.dataset }));
  let here = sections[0], now = 0, bass = 0;

  const plays = new IntersectionObserver((list) => list.forEach((e) => (e.isIntersecting && !calm.matches ? e.target.play().catch(() => {}) : e.target.pause())));
  document.querySelectorAll('video').forEach((v) => plays.observe(v));

  function arrive(s) {
    here = s;
    burst(1);
    if (s === sections.at(-1)) splash.s = 420;
  }

  if (!/Windows/.test(navigator.userAgent)) {
    $('meta').textContent = 'Blackdrop runs on Windows 11. Open this page on your PC to get it.';
    if (navigator.share) {
      $('get').textContent = 'Send it to my PC';
      $('get').addEventListener('click', (e) => { e.preventDefault(); navigator.share({ title: 'Blackdrop', url: location.origin + location.pathname }).catch(() => {}); });
    }
  }

  // ---------- its voice: clips from the app ----------

  const LINES = [
    ['blackdrop', 'We are Blackdrop.'], ['liquid', 'We are not lazy. We are a liquid.'], ['undo', 'Control Z does not work on us. We checked.'],
    ['knock', 'Knock knock. We ate the door.'], ['pixel', 'We ate a pixel. Nobody noticed.'], ['crunchy', 'Your taskbar looks crunchy.'],
    ['exercise', 'We should exercise. We are a liquid. Liquids do not exercise. Correct. Nap.'],
  ];
  const voice = { next: 0, audio: null };
  $('talk').addEventListener('click', () => {
    if (!voice.audio) {
      const ctx = new AudioContext(), audio = new Audio(), meter = new AnalyserNode(ctx, { fftSize: 512 });
      ctx.createMediaElementSource(audio).connect(meter).connect(ctx.destination);
      Object.assign(voice, { ctx, audio, meter, wave: new Uint8Array(meter.fftSize) });
    }
    const [id, text] = LINES[voice.next++ % LINES.length];
    voice.ctx.resume();
    voice.audio.src = 'assets/voice/' + id + '.m4a';
    voice.audio.play().then(() => { $('said').textContent = text; }, (e) => { if (e.name !== 'AbortError') $('said').textContent = 'The sound could not be played.'; });
  });
  function loud() {
    if (!voice.audio || voice.audio.paused) return 0;
    voice.meter.getByteTimeDomainData(voice.wave);
    let sum = 0;
    for (const b of voice.wave) sum += ((b - 128) / 128) ** 2;
    return clamp(Math.sqrt(sum / voice.wave.length) * 5, 0, 1);
  }

  // ---------- its body ----------

  const S = (v = 0) => ({ v, s: 0 });
  const body = { x: S(innerWidth / 2), y: S(-300), w: S(60), h: S(60), form: FORMS.map((_, i) => S(i ? 0 : 1)), landed: false };
  const look = { x: S(), y: S() }, turn = { x: S(), y: S() }, tip = { x: 0, y: 0, rx: 0, ry: 0, reach: S() };
  const hit = { x: 0, y: 0, z: 0, t0: -9 }, splash = S(), colour = { light: rgb(here.light), rim: rgb(here.rim) };
  const drops = Array.from({ length: DROPS }, (_, i) => ({ x: S(innerWidth / 2), y: S(-300), z: S(), a: i * 2.4, turn: (i % 2 ? -1 : 1) * (0.35 + i * 0.07), out: 0.9 + (i % 3) * 0.13, size: 0.07 + ((i * 5) % 7) * 0.013 }));
  const mouse = { x: innerWidth / 2, y: innerHeight * 0.4, on: false, held: false, dx: 0, dy: 0 };
  const bars = new Float32Array(BARS), blob = new Float32Array(DROPS * 4), blink = { at: 2, lid: 0 };

  function burst(power) {
    if (calm.matches) return;
    for (const d of drops) { d.x.s += Math.cos(d.a) * 700 * power; d.y.s += Math.sin(d.a) * 700 * power; d.z.s += (Math.random() - 0.3) * 500 * power; }
  }
  function poke(x, y, power) {
    Object.assign(hit, { x, y, z: Math.min(body.w.v, body.h.v) * 0.7, t0: now });
    body.x.s += (body.x.v - x) * 5 * power;
    body.y.s += (body.y.v - y) * 5 * power;
    burst(0.7 * power);
  }

  // The headings are made of loose letters, which the goo knocks about. In the name they make room for it: they only give way when it leaves its hole.
  for (const h of document.querySelectorAll('.knock')) {
    h.setAttribute('aria-label', h.textContent);
    h.replaceChildren(...h.textContent.split(' ').flatMap((word) => {
      const w = document.createElement('span');
      w.ariaHidden = 'true';
      w.append(...[...word].map((c) => Object.assign(document.createElement('b'), { textContent: c })));
      return [w, ' '];
    }));
  }
  for (const s of sections) {
    const head = s.el.querySelector('.word, .knock');
    s.head = head;
    s.letters = [...(head?.querySelectorAll('b') || [])].map((el) => ({ el, x: S(), y: S(), a: S(), sent: '' }));
  }
  /** Where each letter rests inside its heading, without the shoves. */
  function measure() {
    for (const s of sections) {
      for (const l of s.letters) l.el.style.transform = l.sent = '';
      const h = s.head?.getBoundingClientRect();
      for (const l of s.letters) {
        const r = l.el.getBoundingClientRect();
        Object.assign(l, { cx: r.x + r.width / 2 - h.x, cy: r.y + r.height * 0.56 - h.y, half: r.width * 0.42 });
      }
    }
  }
  measure();
  document.fonts.ready.then(measure);
  addEventListener('resize', measure);

  function moveLetters(dt, spot) {
    if (calm.matches) return;
    const R = Math.min(body.w.v, body.h.v);
    for (const s of sections) {
      if (s !== here && !s.loose) continue; // at rest, and the goo is elsewhere
      const h = s.head?.getBoundingClientRect(), hole = s === sections[0];
      s.loose = false;
      for (const l of s.letters) {
        const x = h.x + l.cx, y = h.y + l.cy;
        // From the nearest point of the goo's middle: a wide form pushes with its whole side.
        const dx = x + l.x.v - clamp(x + l.x.v, body.x.v - body.w.v + R, body.x.v + body.w.v - R), dy = y + l.y.v - clamp(y + l.y.v, body.y.v - body.h.v + R, body.y.v + body.h.v - R), dist = Math.hypot(dx, dy) || 1;
        const push = s === here ? shove(dist, hole ? Math.hypot(x - spot.x, y - spot.y) * 0.97 : Infinity, R + l.half) * 260 : 0;
        l.x.s += (dx / dist) * push * dt; l.y.s += (dy / dist) * push * dt; l.a.s += (dx * dy > 0 ? 1 : -1) * push * 0.012 * dt;
        spring(l.x, 0, 120, 9, dt); spring(l.y, 0, 120, 9, dt); spring(l.a, 0, 120, 8, dt);
        const to = 'translate(' + l.x.v.toFixed(1) + 'px,' + l.y.v.toFixed(1) + 'px) rotate(' + l.a.v.toFixed(3) + 'rad)';
        if (to !== l.sent) l.el.style.transform = l.sent = to;
        s.loose ||= Math.abs(l.x.v) + Math.abs(l.y.v) + Math.abs(l.a.v) * 100 + Math.abs(l.x.s) + Math.abs(l.y.s) > 0.3;
      }
    }
  }

  // ---------- your hand ----------

  const inside = (x, y) => Math.abs(x - body.x.v) < body.w.v && Math.abs(y - body.y.v) < body.h.v;
  addEventListener('pointermove', (e) => {
    Object.assign(mouse, { x: e.clientX, y: e.clientY, on: e.pointerType === 'mouse' });
    root.style.cursor = mouse.held ? 'grabbing' : mouse.on && inside(e.clientX, e.clientY) ? 'grab' : '';
  }, { passive: true });
  addEventListener('pointerdown', (e) => {
    if (e.button || e.target.closest('a, button, input') || !inside(e.clientX, e.clientY)) return;
    poke(e.clientX, e.clientY, 1);
    if (e.pointerType === 'mouse') Object.assign(mouse, { held: true, dx: body.x.v - e.clientX, dy: body.y.v - e.clientY }); // a finger has to stay free to scroll
  });
  const letGo = () => { if (mouse.held) { mouse.held = false; burst(0.6); root.style.cursor = ''; } };
  addEventListener('pointerup', letGo);
  addEventListener('pointercancel', letGo);
  addEventListener('blur', letGo);
  addEventListener('selectstart', (e) => { if (mouse.held) e.preventDefault(); });
  document.addEventListener('mouseleave', () => { mouse.on = false; });

  $('feed').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('q'), word = q.value.trim();
    if (!word) return;
    const box = q.getBoundingClientRect(), style = getComputedStyle(q), left = box.x + parseFloat(style.paddingLeft), face = { x: box.x + box.height / 2, y: box.y + box.height / 2 };
    const bite = Object.assign(document.createElement('span'), { textContent: word });
    Object.assign(bite.style, { position: 'fixed', zIndex: 3, pointerEvents: 'none', color: style.color, font: style.font, left: left + 'px', top: face.y + 'px', transformOrigin: '0 50%', transform: 'translate(0,-50%)' });
    document.body.append(bite);
    q.value = '';
    const eaten = () => { bite.remove(); poke(face.x, face.y, 0.8); $('ate').textContent = 'We ate \u201c' + word + '\u201d. In the app, that opens it.'; };
    bite.animate([{ transform: 'translate(0,-50%)' }, { transform: 'translate(' + (face.x - left) + 'px,-50%) scale(0.1)', opacity: 0.4 }], { duration: calm.matches ? 1 : 420, easing: 'cubic-bezier(0.77, 0, 0.175, 1)' }).finished.then(eaten, eaten);
  });

  // Rest the cursor on the clock and it eats it, as the app does. You get it back.
  const meal = { still: 0, left: 0, fed: false, x: 0, y: 0 };
  function dine(dt) {
    if (meal.left > 0) {
      if ((meal.left -= dt) > 0) return;
      root.classList.remove('eaten');
      return poke(mouse.x, mouse.y, 0.8);
    }
    if (here.form !== 'clock' || !mouse.on || mouse.held || calm.matches || Math.abs(mouse.x - body.x.v) > body.w.v || Math.abs(mouse.y - body.y.v) > body.h.v * 1.3) return void Object.assign(meal, { still: 0, fed: false });
    meal.still = Math.hypot(mouse.x - meal.x, mouse.y - meal.y) > 6 ? 0 : meal.still + dt;
    if (!meal.still) Object.assign(meal, { x: mouse.x, y: mouse.y });
    if (meal.fed || meal.still < 2.2) return;
    Object.assign(meal, { fed: true, left: 1.8 });
    root.classList.add('eaten');
    poke(mouse.x, mouse.y, 1);
  }

  // ---------- every frame ----------

  let sharp = { q: Math.min(devicePixelRatio, 1.5) * 0.85, max: Math.min(devicePixelRatio, 1.5) }, slow = 0, frames = 0;

  function step(dt) {
    const mid = innerHeight * 0.5, s = sections.findLast((x) => x.el.getBoundingClientRect().top <= mid) || sections[0];
    if (s !== here) arrive(s);
    const box = s.el.getBoundingClientRect(), p = calm.matches ? 0.5 : clamp(-box.top / Math.max(1, box.height - innerHeight), 0, 1);
    if (Math.abs(p - s.p) > 0.0005 || s.p === undefined) s.el.style.setProperty('--p', (s.p = p).toFixed(4));
    const r = here.spot.getBoundingClientRect(), to = mouse.held ? { x: mouse.x + mouse.dx, y: mouse.y + mouse.dy } : { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    if (calm.matches && !mouse.held) { body.x = S(to.x); body.y = S(to.y); }
    const stiff = mouse.held ? 240 : 95, damp = mouse.held ? 21 : 10.5;
    spring(body.x, to.x, stiff, damp, dt); spring(body.y, to.y, stiff, damp, dt);
    spring(body.w, r.width / 2, 70, 13, dt); spring(body.h, r.height / 2, 70, 13, dt);
    FORMS.forEach((f, i) => spring(body.form[i], f === here.form ? 1 : 0, 60, 15.5, dt));
    if (!body.landed && body.y.v > to.y - r.height * 0.2) land();

    const R = Math.min(body.w.v, body.h.v), wide = body.w.v / R, tall = body.h.v / R;
    for (const d of drops) {
      d.a += d.turn * dt;
      const o = R * d.out;
      spring(d.x, body.x.v + Math.cos(d.a) * o * mix(1, wide, 0.9), 42, 6, dt);
      spring(d.y, body.y.v + Math.sin(d.a) * o * 0.8 * tall, 42, 6, dt);
      spring(d.z, Math.sin(d.a + 1) * R * 0.8, 42, 6, dt);
    }
    const q = $('q'), typing = here.form === 'search' && document.activeElement === q;
    const mx = typing ? body.x.v - body.w.v + 200 + q.value.length * 60 : mouse.on ? mouse.x : body.x.v + Math.sin(now * 0.6) * 260, my = mouse.on && !typing ? mouse.y : body.y.v + Math.cos(now * 0.43) * 120;
    const faceX = body.x.v - (here.form === 'search' ? body.w.v - body.h.v : 0);
    spring(look.x, clamp((mx - faceX) / 520, -0.62, 0.62), 90, 15, dt); spring(look.y, clamp((my - body.y.v) / 620, -0.45, 0.45), 90, 15, dt);
    const flat = 1 - body.form[0].v;
    spring(turn.x, flat * clamp((mx - body.x.v) / 1500, -0.42, 0.42) + body.form[2].v * (s.p - 0.5) * 0.9, 50, 10, dt); spring(turn.y, flat * clamp((my - body.y.v) / 1500, -0.34, 0.34), 50, 10, dt);

    // It reaches for a cursor that comes close, from its nearest side.
    tip.rx = clamp(mouse.x, body.x.v - body.w.v * 0.7, body.x.v + body.w.v * 0.7);
    tip.ry = clamp(mouse.y, body.y.v - body.h.v * 0.5, body.y.v + body.h.v * 0.5);
    const far = Math.hypot(mouse.x - tip.rx, mouse.y - tip.ry) / R, near = mouse.on && !mouse.held && meal.left <= 0 && here.form !== 'search' && far > 0.4 && far < 1.35;
    spring(tip.reach, near ? 1 : 0, near ? 70 : 120, 13, dt);
    const pull = clamp(tip.reach.v, 0, 1) * 0.94;
    tip.x = mix(tip.rx, mouse.x, pull); tip.y = mix(tip.ry, mouse.y, pull);
    spring(splash, 0, 30, 4, dt);
    moveLetters(dt, to);
  }
  /** Its first landing in the name knocks the letters apart. */
  function land() {
    body.landed = true;
    burst(1.2);
    if (calm.matches) return;
    for (const l of here.letters) { const dx = here.head.getBoundingClientRect().x + l.cx - body.x.v, k = 520 / (1 + Math.abs(dx) / (body.h.v * 3)), side = Math.sign(dx); l.x.s += side * k; l.y.s -= k * 1.3; l.a.s += side * k * 0.0016; }
  }

  // ---------- its drawing ----------

  const canvas = $('goo'), gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
  const seaTop = () => sections.at(-1).el.getBoundingClientRect().top + innerHeight * 0.62;
  const none = () => {
    root.classList.add('no-goo');
    addEventListener('scroll', () => root.classList.toggle('deepest', seaTop() < 60), { passive: true });
  };
  const time = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[ap]\.?m\.?/i, '');
  $('now').textContent = time();
  if (!gl) return none();
  canvas.addEventListener('webglcontextlost', none);
  const prog = build(gl), at = {}, set = (name) => (at[name] ??= gl.getUniformLocation(prog, name));

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  let shown = '';
  /** The time as a soft picture: how grey a point is says how far it is from the edge of a digit. */
  function digits() {
    const text = time();
    if (text === shown) return;
    shown = $('now').textContent = text;
    const g = Object.assign(document.createElement('canvas'), { width: DIGITS.w, height: DIGITS.h }).getContext('2d');
    const font = (size) => { g.font = '800 ' + size + 'px Unbounded, sans-serif'; };
    font(200);
    const size = Math.min(200, 200 * (DIGITS.w - 70) / g.measureText(text).width);
    font(size);
    Object.assign(g, { textAlign: 'center', shadowColor: '#fff', shadowBlur: DIGITS.soft * 2, shadowOffsetY: 2000 });
    g.fillText(text, DIGITS.w / 2, DIGITS.h / 2 + size * 0.36 - 2000); // only its shadow lands in the picture
    const rgba = g.getImageData(0, 0, DIGITS.w, DIGITS.h).data;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, DIGITS.w, DIGITS.h, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from({ length: DIGITS.w * DIGITS.h }, (_, i) => rgba[i * 4 + 3]));
  }
  digits();
  document.fonts.load('800 200px Unbounded').then(() => { shown = ''; digits(); });
  setInterval(digits, 1000);

  function draw() {
    const w = Math.round(innerWidth * sharp.q), h = Math.round(innerHeight * sharp.q);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    const W = body.form.map((f) => clamp(f.v, 0, 1)), sum = W.reduce((a, b) => a + b, 0) || 1, [ball, music, clock, search] = W.map((v) => v / sum);
    // Its face: the whole ball, a head on the card's corner, one that peeks over the clock, the front of the bar.
    const bw = body.w.v, bh = body.h.v, R = Math.min(bw, bh);
    const fx = music * bw * 0.72 - clock * bw * 0.62 - search * (bw - bh), fy = -music * bh * 0.92 - clock * bh * 1.02, fz = music * bh * 0.12 + search * bh * 0.05, fr = ball * R + music * bh * 0.42 + clock * bh * 0.36 + search * bh * 1.06;
    const speed = Math.hypot(body.x.s, body.y.s), stretch = 1 + Math.min(speed / 3600, 0.5) * (0.35 + 0.65 * ball);
    let [x0, y0, x1, y1] = [body.x.v - bw * stretch, body.y.v - (bh + fr) * stretch, body.x.v + bw * stretch, body.y.v + bh * stretch];
    drops.forEach((d, i) => {
      const r = Math.max(2, R * d.size * (1 - 0.35 * search));
      blob.set([d.x.v, d.y.v, d.z.v, r], i * 4);
      x0 = Math.min(x0, d.x.v - r); y0 = Math.min(y0, d.y.v - r); x1 = Math.max(x1, d.x.v + r); y1 = Math.max(y1, d.y.v + r);
    });
    if (tip.reach.v > 0.01) { x0 = Math.min(x0, tip.x); y0 = Math.min(y0, tip.y); x1 = Math.max(x1, tip.x); y1 = Math.max(y1, tip.y); }
    const sea = seaTop();
    // The menu turns light where there is goo behind it.
    const dark = sea < 60 || clock < 0.5 && Math.hypot((innerWidth - 150 - body.x.v) / bw, (36 - body.y.v) / bh) < 1;
    if (deepest !== dark) root.classList.toggle('deepest', deepest = dark);
    const kick = Math.exp(-((now * 118 / 60) % 1) * 5);
    bass += (kick * music - bass) * 0.4;
    for (let i = 0; i < BARS; i++) bars[i] = 0.16 + 0.34 * (0.5 + 0.5 * Math.sin(now * (2.1 + i * 0.37) + i * 1.7)) + 0.5 * kick * Math.exp(-Math.abs(i - 5) * 0.28) + (mouse.on ? 0.75 * Math.exp(-(((mouse.x - body.x.v) / bw / 1.42 * BARS * 1 - i + 5) ** 2) * 0.5) * music : 0);
    for (const c of ['light', 'rim']) rgb(here[c]).forEach((v, i) => { colour[c][i] += (v - colour[c][i]) * 0.05; });

    gl.uniform2f(set('uRes'), w, h); gl.uniform1f(set('uS'), sharp.q); gl.uniform1f(set('uT'), now);
    gl.uniform4f(set('uBody'), body.x.v, body.y.v, bw, bh); gl.uniform4f(set('uW'), ball, music, clock, search);
    gl.uniform4f(set('uFace'), fx, fy, fz, fr); gl.uniform2f(set('uLook'), look.x.v, look.y.v); gl.uniform2f(set('uTurn'), turn.x.v, turn.y.v);
    gl.uniform4f(set('uPull'), speed > 1 ? body.x.s / speed : 1, speed > 1 ? body.y.s / speed : 0, stretch, 0);
    gl.uniform2f(set('uRoot'), tip.rx, tip.ry); gl.uniform4f(set('uTip'), tip.x, tip.y, tip.reach.v, Math.max(4, R * 0.045));
    gl.uniform4f(set('uHit'), hit.x, hit.y, hit.z, Math.min(now - hit.t0, 9)); gl.uniform4f(set('uBox'), x0 - 130, y0 - 130, x1 + 130, y1 + 130);
    gl.uniform4fv(set('uB[0]'), blob); gl.uniform1fv(set('uBar[0]'), bars); gl.uniform1f(set('uZ'), Math.max(R * 1.75, 130));
    gl.uniform1f(set('uSea'), sea); gl.uniform2f(set('uSplash'), body.x.v, splash.v);
    gl.uniform1f(set('uLid'), blink.lid); gl.uniform1f(set('uShake'), loud()); gl.uniform1f(set('uBass'), bass);
    gl.uniform1f(set('uDeep'), ball * R + music * bh * 0.2 + clock * bh * 0.17 + search * bh);
    gl.uniform1f(set('uDigK'), DIGITS.soft * 2.5 * (bw * 2 / DIGITS.w)); gl.uniform3fv(set('uLight'), colour.light); gl.uniform3fv(set('uRim'), colour.rim);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  let last = 0, deepest = false;
  function frame(t) {
    if (gl.isContextLost()) return;
    requestAnimationFrame(frame);
    const ms = t - last;
    last = t;
    if (ms > 400) return; // back from another tab
    slow += ms;
    if (++frames === 45) { sharp = pace(sharp, slow / frames); slow = frames = 0; }
    const dt = Math.min(ms, 40) / 1000;
    now += dt * (calm.matches ? 0.25 : 1);
    blink.lid = Math.max(0, 1 - Math.abs(now - blink.at) / 0.09);
    if (now > blink.at + 0.1) blink.at = now + (Math.random() < 0.18 ? 0.25 : 2 + Math.random() * 4);
    dine(dt);
    for (let i = 0; i < 4; i++) step(dt / 4);
    draw();
  }
  // The shader is prepared in the background where the browser can, so the page can be read and scrolled meanwhile.
  const later = gl.getExtension('KHR_parallel_shader_compile');
  (function ready() {
    if (later && !gl.isContextLost() && !gl.getProgramParameter(prog, later.COMPLETION_STATUS_KHR)) return setTimeout(ready, 60);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error('The goo could not be drawn:', gl.getProgramInfoLog(prog), ...(gl.getAttachedShaders(prog) || []).map((s) => gl.getShaderInfoLog(s)));
      return none();
    }
    gl.useProgram(prog);
    requestAnimationFrame((t) => { last = t; frame(t); });
  })();
  window.goo = { body, mouse, poke, get sharp() { return sharp; } }; // for trying things in the console
}

function build(gl) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  return prog;
}
