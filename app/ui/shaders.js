// GLSL for the goo, built once by goo.js with its layout numbers baked in.
// Everything solid is one signed distance field, raymarched per pixel and lit like wet black glass.
'use strict';

/**
 * @param {{ ballR: number, podDist: number, halves: Record<string, number[]>, beads: Record<string, number[]>, bar: Record<string, any> }} k
 * @returns {{ QUAD_VS: string, GOO_FS: string, PART_VS: string, PART_FS: string }}
 */
// eslint-disable-next-line no-unused-vars
const PARTICLE_LIFE = 2.2; // s a form-change burst lasts; goo.js stops drawing it after this

function buildShaders({ ballR, podDist, halves, beads, bar, web }) {
  const f = (n) => n.toFixed(1);
  const v2 = ([x, y]) => 'vec2(' + f(x) + ',' + f(y) + ')';

  const QUAD_VS = '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

  const GOO_FS = `#version 300 es
precision highp float;
uniform vec2 uRes;uniform float uScale;uniform float uTime;uniform vec2 uAnchor;
uniform vec2 uBody;uniform vec2 uHead;uniform vec2 uLook;uniform vec2 uShy;uniform vec2 uJelly;
uniform vec4 uFinger;uniform vec4 uRip[4];uniform float uTend;uniform vec4 uFace;
uniform float uWBall;uniform float uWMenu;uniform float uWMusic;uniform float uWClock;
uniform vec4 uPod[3];uniform float uWobble;uniform float uPress;uniform float uBars[12];
uniform float uBass;uniform vec3 uAccent;uniform float uAccentMix;
uniform float uBead;
uniform vec4 uFaceC;uniform vec4 uBulb;uniform vec4 uDrip[${DRIP_N}];uniform vec4 uDripB[${DRIP_N}];uniform vec4 uTendA[2];uniform vec2 uTendB[2];uniform vec4 uPeek;
uniform float uPeekS;uniform vec4 uWeb[${web.np}];uniform vec4 uWebBox[${web.ng}];uniform vec2 uWebRange[${web.ng}];
uniform vec4 uHeavy;uniform float uLid;uniform vec4 uBlob[${BLOBS}];uniform vec3 uBlobV[${BLOBS}];uniform float uBlobReach;uniform vec4 uMimic;uniform vec4 uLump;uniform vec4 uPerch;uniform vec4 uGrip;uniform vec4 uClaw;
uniform vec3 uSplit;uniform vec4 uFling[4];uniform vec4 uCoil[2];uniform float uNap;uniform vec4 uZzz[3];uniform float uSleep;uniform vec4 uShock;uniform vec4 uSecBead;uniform vec4 uFall;uniform vec4 uCrawl[2];uniform vec4 uReach;uniform float uReachA;uniform vec4 uGrab;
#ifdef MUSIC_FX
uniform vec4 uBub[${BUB_N}];uniform vec4 uLava[${LAVA_N}];uniform vec4 uLavaV[${LAVA_N}];uniform vec4 uSplat[${SPLAT_N}];
uniform vec3 uPal[4];uniform vec4 uLavaBox;uniform float uHeat;uniform float uWavePh[4];uniform vec4 uWaveM;uniform float uLavaH[${LAVA_N}];
#endif
#ifdef DOCK
// The edge dock (dock.js) in edge coordinates: u along the edge, v out of it into the screen. O: the spot it clings to,
// from the anchor; N: which way is out (0, 1 at the top). A: px pulled out, px along, open 0..1, half the line's length. B: half the
// drawer's width, its depth, how lit it is, how far its end has gathered into a ball. C: the waves 0..1, the bass px, px the goo trails behind a slide.
uniform float uWDock;uniform vec2 uDockO;uniform vec2 uDockN;uniform vec4 uDockA;uniform vec4 uDockB;uniform vec4 uDockC;
uniform vec3 uPal[4];uniform float uWavePh[4];uniform vec4 uWaveM;
#endif
#ifdef SEARCH
uniform float uWSearch;uniform vec4 uSearch;
#define ROUND min(uWBall+uWSearch,1.) // how much of it wears the ball's look
#else
#define ROUND uWBall
#endif
out vec4 outColor;
#define ZERO min(int(uTime),0) // 0, but not to the compiler: loops starting here are not unrolled
const vec2 MUSIC=${v2(halves.music)};const vec3 PUD=vec3(${web.puddle.map(f).join(',')}); // puddle: center y, half width, half height
const vec2 BEAD_M=${v2(beads.music)};const vec2 BEAD_C=${v2(beads.clock)};
const vec2 HEAD=${v2([bar.head, bar.headR])};const vec2 TAIL=${v2([bar.tail, bar.tailR])};const vec3 SLAB=vec3(${bar.slab.map(f).join(',')});const vec3 SHEET=vec3(${bar.sheet.map(f).join(',')}); // the search bar: BAR in search.js
const float BULB_Z=${f(BULB_Z)}; // the music face bulb's depth (music.js)

float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
float sdRBox(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float sdBox2(vec2 p,vec2 b){vec2 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,q.y),0.);}
float sdCap(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-4),0.,1.);return length(pa-ba*h)-r;}
float wob(vec3 p){return sin(p.x*.055+uTime*1.7)*sin(p.y*.06-uTime*1.3)*sin(p.z*.07+uTime*.9);}
float sq(float x){return x*x;} // pow(x,2.) is undefined for negative x in GLSL
// Distance to an ellipsoid with radii r: good close in, an underestimate off the ends of a long, flat one.
float sdEll(vec3 p,vec3 r){float k0=length(p/r),k1=max(length(p/(r*r)),1e-4);return k0*(k0-1.)/k1;}
float hash2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash2(i),hash2(i+vec2(1.,0.)),f.x),mix(hash2(i+vec2(0.,1.)),hash2(i+vec2(1.,1.)),f.x),f.y);}
// Semi-dry skin: wet in smeared, slowly drifting streaks, dull in between, so it never reads as black chrome.
float wetness(vec3 p){vec2 q=vec2(p.x*.011+.25*sin(p.y*.021+uTime*.07),p.y*.034);
 return smoothstep(.2,.6,.65*vnoise(q+vec2(uTime*.025,0.))+.35*vnoise(p.xy*.045-uTime*.018));}
// A thread of goo from a to b: thins in the middle and, stretched far enough, beads up like a viscous string.
float strand(vec3 p,vec3 a,vec3 b,float r,float beads){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-4),0.,1.);
 float rr=r*(1.-.5*sin(3.1416*h))*(1.+beads*.7*sin(h*31.416));return length(pa-ba*h)-max(rr,.5);}
float ballRad(){return ${f(ballR)}*(1.-.1*uPress)*(1.+.04*uBass);} // keep in step with faceSpot() in goo.js
vec3 ballC(){return vec3((uBody+uHead)*.5+uShy,0.);}
// Cards crawl at the rim but keep their flat face calm under the text.
float rimWob(vec3 p,vec2 hs,float r){return (1.2+3.*smoothstep(-26.,0.,sdBox2(p.xy,hs-r)-r))*wob(p);}
// The collapse droplet: a drop pulled off the form's corner on a thin stalk; it swells while hovered.
float bead(vec3 p,vec2 c){float drop=length(p-vec3(c,0.))-(10.+4.*uBead)-1.5*wob(p*2.);
 float stalk=sdCap(p,vec3(c-vec2(26.,-26.),0.),vec3(c,0.),3.+1.5*uBead+.8*sin(uTime*2.1));return smin(drop,stalk,6.);}
// A feeler (a: rim point, outward angle, phase 0..1; b: reach, curl side): creeps out of an edge,
// hooks its tip like a tendril, and pulls back in.
float feeler(vec3 p,vec4 a,vec2 b){float ph=a.w;if(ph<=0.||ph>=1.)return 1e3;
 float g=smoothstep(0.,.32,ph)*(1.-smoothstep(.7,1.,ph));float L=b.x*g;
 if(length(p.xy-a.xy)>L+44.)return 1e3;
 vec2 o=vec2(cos(a.z),sin(a.z)),nr=vec2(-o.y,o.x);vec3 pv=vec3(a.xy-o*8.,0.);float d=1e3;
 for(int k=1;k<=6;k++){float t=float(k)/6.;
  // A slow wave runs from base to tip, like a snake feeling its way, and the tip hooks over.
  float side=b.y*(12.*t*sin(t*3.4-uTime*1.5+a.z*5.)+46.*t*t*t*smoothstep(.25,.6,ph));
  vec3 nx=vec3(a.xy+o*(L*t)+nr*side*g,5.*t*sin(uTime*1.1+a.z));
  d=smin(d,sdCap(p,pv,nx,mix(11.,2.,t)*(.35+.65*g)),6.);pv=nx;}
 return d;}

// The desktop icons the ball mimics (ball.js picks one), built from goo, centered, y running down, about 140 px tall.
// Only the mimic's own copy of this shader has them (MIMIC, see goo.js): in the everyday one they doubled the frame
// time even unused, and its first compile went from about half a minute to two.
#ifdef MIMIC
float sdCone(vec3 p,float h,float r1,float r2){vec2 q=vec2(length(p.xz),p.y),k1=vec2(r2,h),k2=vec2(r2-r1,2.*h);
 vec2 ca=vec2(q.x-min(q.x,q.y<0.?r1:r2),abs(q.y)-h),cb=q-k1+k2*clamp(dot(k1-q,k2)/dot(k2,k2),0.,1.);
 return (cb.x<0.&&ca.y<0.?-1.:1.)*sqrt(min(dot(ca,ca),dot(cb,cb)));} // capped cone up y: radius r1 at -h, r2 at +h
float extr(float d2,float z,float h){vec2 w=vec2(d2,abs(z)-h);return min(max(w.x,w.y),0.)+length(max(w,0.));} // 2D shape, given depth
// The wastebasket, tipped toward you so its open top shows: ribbed, a rolled rim, two balls of crumpled paper in it.
float binS(vec3 q){vec3 u=vec3(q.x,-(.94*q.y-.34*q.z),.34*q.y+.94*q.z); // u: the bin's own frame, y up
 float d=max(sdCone(u,62.,40.,54.),-sdCone(u-vec3(0.,7.,0.),62.,35.,49.));
 d=smin(d,length(vec2(length(u.xz)-54.,u.y-62.))-5.,4.);
 d+=1.1*smoothstep(.55,1.,cos(atan(u.z,u.x)*14.))*smoothstep(56.,48.,u.y)*smoothstep(-62.,-54.,u.y);
 return min(d,min(length(u-vec3(-15.,60.,6.))-14.,length(u-vec3(13.,64.,-7.))-12.)+2.5*wob(q*2.6));}
// The folder: the back with its tab, a sheet of paper peeking out, the front flap hinged at the bottom and tipped open.
float folderS(vec3 q){float d=extr(min(sdBox2(q.xy-vec2(0.,6.),vec2(64.,46.)),sdBox2(q.xy-vec2(-36.,-44.),vec2(24.,8.)))-5.,q.z+7.,3.)-2.;
 d=min(d,extr(sdBox2(q.xy-vec2(3.,-2.),vec2(54.,40.))-2.,q.z+1.,1.)-1.);
 vec3 f=q-vec3(0.,54.,4.);f=vec3(f.x,.96*f.y-.28*f.z,.28*f.y+.96*f.z);
 return smin(d,extr(sdBox2(f.xy-vec2(0.,-36.),vec2(66.,36.))-5.,f.z,3.)-2.,3.);}
// The text document: a page with its corner folded down onto it and lines of writing raised on it.
float docS(vec3 q){float cut=(q.x-q.y-88.)*.7071,d=extr(max(sdBox2(q.xy,vec2(48.,64.)),cut)-3.,q.z,3.)-1.5;
 d=min(d,extr(max(max(24.-q.x,q.y+40.),cut)-1.,q.z-5.,1.5)-1.);
 for(int i=0;i<5;i++){float y=-26.+float(i)*15.;d=smin(d,sdCap(q,vec3(-30.,y,4.),vec3(i==4?6.:30.,y,4.),2.8),3.);}
 return d;}
// This PC: a monitor with its screen set in, on a neck and a foot.
float pcS(vec3 q){float d=smax(sdRBox(q-vec3(0.,-18.,0.),vec3(70.,46.,7.),7.),-sdRBox(q-vec3(0.,-20.,7.),vec3(61.,36.,3.),4.),2.);
 d=smin(d,sdRBox(q-vec3(0.,38.,-3.),vec3(9.,13.,4.),3.),5.);
 return smin(d,sdRBox(q-vec3(0.,53.,0.),vec3(36.,4.,17.),4.),5.);}
// Settings: a gear with eight teeth and a hole through it.
float gearS(vec3 q){float r=length(q.xy),s=.7854,a=mod(atan(q.y,q.x)+s*.5,s)-s*.5;
 float d2=smin(r-46.,sdBox2(r*vec2(cos(a),sin(a))-vec2(54.,0.),vec2(11.,10.))-3.,5.);
 return extr(max(d2,17.-r),q.z,8.)-3.;}
// The goo frog (ball.js frog), sitting on the ball's floor (y 80). a.x lifts it off it (px).
// It sits up facing you: a squat body, a head wider than it with two eye bulges on top (its eyes sweep up into
// them), big folded haunches, front legs with toe pads and back feet pointing forward. a.y squashes (-) or
// stretches (+) it with the feet planted, keeping its volume. Keep the head's middle (0, 24) in step with ball.js.
float frogS(vec3 q,vec2 a){q.y+=a.x;float s=1.+a.y,k=sqrt(s);q=vec3(q.x*k,80.+(q.y-80.)/s,q.z*k);
 float d=length((q-vec3(0.,50.,-4.))/vec3(1.5,1.,1.2))-32.;
 d=smin(d,(length((q-vec3(0.,24.,10.))/vec3(1.45,.8,1.1))-28.)*.8,12.);
 for(int i=0;i<2;i++){float sg=float(i)*2.-1.;
  d=smin(d,length(q-vec3(sg*19.,9.,10.))-11.,8.);
  d=smin(d,length(q-vec3(sg*42.,60.,-8.))-19.,10.);
  d=smin(d,sdCap(q,vec3(sg*46.,78.,6.),vec3(sg*40.,79.,26.),5.),6.);
  d=smin(d,smin(sdCap(q,vec3(sg*18.,50.,20.),vec3(sg*22.,77.,26.),6.),length(q-vec3(sg*24.,78.,29.))-6.5,4.),6.);}
 return d/max(k,1./s);} // the stretch skews true distances: keep the march's steps safe
float iconS(vec3 q,vec4 m){float id=m.y;if(id<.5)return binS(q);if(id<1.5)return folderS(q);if(id<2.5)return docS(q);if(id<3.5)return pcS(q);
 if(id<4.5)return gearS(q);return frogS(q,m.zw);}
#endif

float ballS(vec3 p){
 vec3 b=vec3(uBody+uShy,0.),h=vec3(uHead+uShy,0.),c=(b+h)*.5;float st=clamp(length(h-b)/160.,0.,1.);float R=ballRad();
 // Events (ball.js): a nap melts the head into a low dome in the puddle; a split lends the buds some body.
 float R0=R,nap=uNap,sp=uSplit.x;R*=(1.-.25*nap)*(1.-.2*smoothstep(0.,.5,sp))*(1.+.22*uShock.y); // a sound hit swells it before it bursts
 // Jelly: a volume-keeping squash or stretch along one axis that rings after a poke, a kick or a click.
 vec3 q=p-c-vec3(0.,R0*.62*nap,0.);float a=clamp(uJelly.y,-.3,.4);
 if(abs(a)>.002){vec2 ax=vec2(cos(uJelly.x),sin(uJelly.x));float al=dot(q.xy,ax);vec2 pe=q.xy-ax*al;float s=sqrt(1.+a);q=vec3(ax*al/(1.+a)+pe*s,q.z*s);}
 float ns=1.+.6*nap,nw=1.+.15*nap;q=vec3(q.x/nw,q.y*ns,q.z/nw); // the nap's dome: low and a little wider (keep in step with faceSpot)
 // A breath: a volume-keeping stretch upward with the bottom planted, so it rises off its weight instead of swelling.
 float br=uHeavy.z,bs=sqrt(1.+br);q=vec3(q.x*bs,(q.y+R*br)/(1.+br),q.z*bs);
 vec3 pp=c+q;
 // Dragged, the body necks in the middle like taffy and two strands of webbing stretch alongside.
 vec3 pa=pp-b,ba=h-b;float hh=clamp(dot(pa,ba)/max(dot(ba,ba),1e-4),0.,1.);vec3 dv=pa-ba*hh;float dl=length(dv);
 // Weight: the goo hangs fuller toward uHeavy (straight down at rest; it swings back and sloshes after a move).
 float egg=1.+.075*dot(dv.xy,uHeavy.xy)/max(dl,1.);
 // The neck comes only with a real pull: its ends are creases, and even a sway of 4 px drew one down the ball's middle.
 float neck=.45*st*smoothstep(.1,.5,st)*sin(3.1416*hh);
 float d=dl-R*egg*(1.-.2*st)*(1.-neck)+3.*wob(pp);
 if(st>.15){vec3 sd=vec3(-ba.y,ba.x,0.)/max(length(ba),1.)*R*.48;float sr=2.+3.*(1.-st);
  d=smin(d,strand(pp,b+sd,h+sd*.7,sr,st),8.);d=smin(d,strand(pp,b-sd*.8,h-sd,sr*.8,st),8.);}
 d/=max(bs,1./(1.+br))*ns; // the breath's and the dome's stretches skew true distances: keep the march's steps safe
 if(uLump.w>.5)d=smin(d,length(p-uLump.xyz)-uLump.w,12.); // a swallowed blob sliding about under the skin
 // On a window (pet.js): flat where it lies against it, bulging softly round that, three fingers of goo hooked over the edge.
 if(uClaw.w>.001){float w=sdBox2(p.xy-uPerch.xy,uPerch.zw),e=max(60.-abs(w-6.),0.)/60.;d=smax(d-uClaw.w*5.*e*e,-w-3.-60.*(1.-uClaw.w),18.);
  for(int i=0;i<3;i++){float len=uClaw[i];if(len<1.)continue;vec2 a=uGrip.xy+vec2(-uGrip.w,uGrip.z)*(float(i)*27.-29.+4.*sin(float(i)*4.));vec3 tip=vec3(a+uGrip.zw*len,12.);
   d=smin(d,smin(sdCap(p,vec3(a-uGrip.zw*10.,8.),tip,mix(6.5,4.2,clamp(len/36.,0.,1.))),length(p-tip)-6.8,4.),14.);}}
 // The nap (and a sound hit's splat): the body melts into a thin sheet of goo lying flat on the floor, seen a little
 // from above so its spread shows: a lobed splat with a rounded rim that catches the light, slow rings across the
 // top and a few drops lying round it. The floor tips back into the screen: v runs away along it (up the screen),
 // h up off it.
 if(nap>.001){vec3 pq=p-vec3(c.x,c.y+R0*.9,0.);float Wx=R0*(.5+1.5*nap),Wz=R0*(.4+nap);
  float u=pq.x,v=dot(pq,vec3(0.,-.34,-.94)),ht=dot(pq,vec3(0.,-.94,.34));
  vec2 f=vec2(u/Wx,v/Wz);float r=length(f),an=atan(f.y,f.x);
  float rl=r*(1.+.1*sin(3.*an+1.3)+.07*sin(5.*an+uTime*.12)+.04*sin(7.*an+2.)); // the splat's lobes creep slowly
  float H=1.5+4.*exp(-r*r*3.)+.7*sin(r*16.-uTime*1.3)*smoothstep(1.,.4,r); // thicker under the dome, rings on top
  vec2 e=vec2((rl-1.)*Wz*.8+4.,abs(ht-H-4.)-H); // a slab H thick each way, its rim rounded 4 px, sitting on the floor
  float dp=min(max(e.x,e.y),0.)+length(max(e,0.))-4.;
  for(int i=0;i<3;i++){float fi=float(i),ad=1.1+fi*2.3;vec2 o=vec2(cos(ad),sin(ad))*(1.22+.1*fi);
   dp=smin(dp,.5*(length(vec3(u-o.x*Wx,(ht-4.)*2.,v-o.y*Wz))-(6.+3.*fi)*nap),5.);} // drops flattened onto the floor
  d=smin(d,dp+(1.-nap)*30.,24.);}
 // A sound hit (ball.js shake): standing waves break the skin, and the puddle after, into a lattice of peaks that
 // swap with the troughs between them many times a second, like goo on a speaker (Faraday waves). Near the skin a
 // step is half the field, as the peaks are steep (a slight overshoot only nicks their tips); past the tallest peak the field is untouched.
 // Big slow lobes heave under them, so it stops being round. Peaks smooth at the foot: no crease catches the light.
#ifdef SHOCK // only in the sound hit's own copy of the shader: the everyday one never pays for these peaks
 // Past the tallest peak the field is untouched, so far steps skip it; the swap's two beats come from goo.js (zw).
 if(uShock.x>.01&&d<1.6*uShock.x+10.){vec3 w=(p-c)*.085+vec3(0.,0.,1.),w2=(p-c)*.045;float t2=uTime*7.;
  vec3 sw=sin(w),cw=cos(w);float s=.5*(sw.x*sw.y*sw.z*uShock.z+cw.x*cw.y*cw.z*uShock.w);
  float l=sin(w2.x+t2)*sin(w2.y-t2*.8)*sin(w2.z+t2*.6+1.);
  float sp3=max(s,0.),pk=uShock.x*(sp3*sp3*sp3+.6*sq(max(l,0.))),fall=smoothstep(1.6*uShock.x+10.,1.6*uShock.x,d);
  d=(d-pk*fall)*mix(1.,.5,fall);} // eased in, so the field stays continuous (a jump left a ghost shell in the halo)
#endif
 // Asleep, goo Zs float up off it (ball.js zzz: x, y, size, tilt).
 for(int i=0;i<3;i++){vec4 z=uZzz[i];if(z.z<.5)continue;float s=z.z,w=.13*s,cs=cos(z.w),sn=sin(z.w);
  vec2 o=mat2(cs,sn,-sn,cs)*(p.xy-z.xy);vec3 zq=vec3(o,p.z);
  float dz=smin(sdCap(zq,vec3(-.38*s,-.45*s,0.),vec3(.38*s,-.45*s,0.),w),sdCap(zq,vec3(.38*s,-.45*s,0.),vec3(-.38*s,.45*s,0.),w),.1*s);
  dz=smin(dz,sdCap(zq,vec3(-.38*s,.45*s,0.),vec3(.38*s,.45*s,0.),w),.1*s);
  d=smin(d,dz+.3*w*wob(p*2.),8.);}
 // The split: two drops bud off the sides on thinning threads, roll out, bob, and roll back to merge.
 if(sp>.001)for(int i=0;i<2;i++){float sg=float(i)*2.-1.;
  vec3 bc=c+vec3(sg*(R0*.42+${f(SPLIT_OUT)}*sp),R0*.32+(i==0?uSplit.y:uSplit.z),0.);
  float db=length(p-bc)-R0*.5*smoothstep(0.,.45,sp)+2.*wob(p*1.3);
  d=smin(d,db,mix(30.,6.,smoothstep(.3,.9,sp))); // the neck thins and lets go as they part
  float tr=3.5*(1.-smoothstep(.45,.85,sp));if(tr>.6)d=smin(d,strand(p,c+vec3(sg*R*.6,R0*.3,0.),bc,tr,1.),5.);}
 // The shake's droplets, flung out on threads that yank them back (a negative radius: the thread has snapped).
 for(int i=0;i<4;i++){vec4 fl=uFling[i];float fr=abs(fl.w);if(fr<.5)continue;
  d=smin(d,length(p-fl.xyz)-fr,5.);if(fl.w>0.)d=smin(d,strand(p,c+normalize(fl.xyz-c)*R*.8,fl.xyz,1.6,1.),4.);}
 // Goo blobs revolve round it like an atom's electrons (paths from ball.js), each drawn out into a teardrop behind
 // it as it swims. Two that meet merge like liquid, and one dipping close stretches a bridge to the body.
 if(length(p.xy-c.xy)<uBlobReach){float db=1e3; // reach grows while a swipe has them scattered
  for(int i=0;i<${BLOBS};i++){vec4 b=uBlob[i];if(b.w<.5)continue;vec3 tl=b.xyz-uBlobV[i]*b.w*1.2;
   db=smin(db,smin(length(p-b.xyz)-b.w,length(p-tl)-b.w*.6,b.w*length(uBlobV[i])),12.);} // flung, the tail stays joined
  d=smin(d,db,18.);}
 // Tendrils only when the cursor comes near, pulled to it like a magnet: the closer it gets, the farther they
 // stretch, three roots spread over the near side and their tips gathering just short of it. Past 1, uTend is a grip
 // (ball.js snack): the outer two close round a blob 12 px past the middle tip, like a hand.
 if(uTend>.01){float s=min(uTend,1.),g=clamp(uTend-1.,0.,1.);vec2 to=uLook-c.xy;float gap=max(length(to),1.);vec2 o0=to/gap,side=vec2(-o0.y,o0.x);
  float reach=min(gap-8.,R+140.);
  if(length(p.xy-c.xy)<reach+30.){float ang=atan(to.y,to.x);
   for(int i=0;i<3;i++){float fi=float(i)-1.;float a0=ang+fi*.5+.1*sin(uTime*.9+fi*2.);vec2 o=vec2(cos(a0),sin(a0));
    vec3 pv=c+vec3(o*R*.75,0.),tip=mix(pv,vec3(c.xy+o0*(reach+12.*g*abs(fi))+side*fi*(9.+9.*g),0.),s*(1.-.2*abs(fi)*(1.-g)));
    if(sdCap(p,pv,tip,24.5)>d+20.)continue; // the wave and its thickness stay within 18.1 px, and its widest blend is 20: too far to change the field
    vec2 ax=normalize(tip.xy-pv.xy+1e-3),nr=vec2(-ax.y,ax.x);vec3 rt=pv;
    for(int k=1;k<=5;k++){float t=float(k)/5.; // the wave dies out at both ends, so the tip stays on target
     vec3 nx=mix(rt,tip,t)+vec3(nr*sin(t*3.4+uTime*2.6+fi*1.9)*10.*sin(3.1416*t),7.*t*sin(uTime*1.3+fi));
     d=smin(d,sdCap(p,pv,nx,mix(12.,2.5,t)*s),k==1?20.:9.);pv=nx;}
    d=smin(d,length(p-tip)-4.5*s,6.);}}} // a drop of goo swells at each tip, drawn to it
#ifdef MIMIC
 // The honey coil (acts.js): a thin stream poured from a held blob piles up on its crown in coils, like honey on
 // toast. uCoil[0]: stream x, its top and bottom y, thickness; [1]: crown y, pile height, pile x, landed.
 if(uCoil[0].w>.01||uCoil[1].y>.3){vec4 A=uCoil[0],B=uCoil[1];float th=3.2,rc=9.,ph=uTime*7.;
  vec3 rim=vec3(mix(A.x,B.z+rc*cos(ph),B.w),A.z,rc*sin(ph)*.6*B.w); // it lands on the top coil's rim, going round
  if(A.w>.01&&A.z>A.y+1.){vec3 a=vec3(A.x,A.y,0.),m=vec3(A.x,max(A.y,A.z-12.),0.);
   float r=th*A.w*mix(1.35,.75,clamp((p.y-A.y)/max(A.z-A.y,1.),0.,1.))*(1.+.06*sin(p.y*.25-uTime*8.)); // thins as it falls, faint ripples
   d=smin(d,min(sdCap(p,a,m,r),sdCap(p,m,rim,r)),5.);}
  for(int i=ZERO;i<3;i++){float fi=float(i),grow=clamp(B.y/4.5-fi,0.,1.);if(grow<.01)break;
   vec3 q=p-vec3(B.z+1.5*cos(ph*.5+fi*2.),B.x-th-fi*4.5,1.5*sin(ph*.5+fi*2.));
   q=vec3(q.x,.94*q.y-.34*q.z,.34*q.y+.94*q.z); // tipped toward you, so the rings read as coils
   d=smin(d,length(vec2(length(q.xz)-rc*(1.-.12*fi),q.y))-th*grow,i==0?7.:2.5);}}
#endif
 // The mimic (ball.js): the goo pours into a desktop icon from the bottom up, sits still as a near-perfect copy, and
 // flows back into the ball from the top down. A wavy front sweeps through it, so no in-between is a crossfade.
#ifdef MIMIC
 if(uMimic.x>.001){vec3 q=p-c-vec3(0.,4.,0.);float di=iconS(q,uMimic)+wob(p*1.3);
  float y=clamp(.5+q.y/140.,0.,1.); // 0 at the top, 1 at the bottom, which changes first
  float k=smoothstep(0.,1.,uMimic.x*1.7-(1.-y)*.7+.12*wob(p*.6));
  d=mix(d,di,k)+5.*k*(1.-k)*wob(p*.9);}
#endif
 return d;}
// A rope of goo from a to b: fat where it leaves each body, thin in the middle, bowed by w (sag and sway).
float rope(vec3 p,vec3 a,vec3 b,float r,vec3 w){vec3 ba=b-a;float bb=max(dot(ba,ba),1e-4);float h=clamp(dot(p-a,ba)/bb,0.,1.);
 vec3 q=p-(w-ba*dot(w,ba)/bb)*4.*h*(1.-h); // only the sideways part bows it, or the rope would miss itself
 return length(q-a-ba*h)-r*(1.-.6*sin(3.1416*h));}
// Only the two drops next to a spot matter there, and its angle says which.
float menuS(vec3 p){float d=length(p)-58.-3.*wob(p);float at=floor(atan(p.x,1e-4-p.y)/2.0943951);
 for(int i=0;i<2;i++){float k=mod(at+float(i)+.1,3.);vec4 o=uPod[int(k)];vec2 dir=o.xy;float b=o.z,hv=o.w;
  vec3 pc=vec3(dir*${f(podDist)}*b,0.);float r=(36.+8.*hv)*smoothstep(0.,.5,b);
  float pod=length(p-pc)-r-2.*wob(p*1.3);float br=mix(16.,10.+3.*hv,smoothstep(.2,1.,b));
  vec3 bow=vec3(0.,14.*b,0.)+vec3(-dir.y,dir.x,0.)*6.*sin(uTime*1.1+floor(k)*2.1);
  d=smin(d,smin(pod,rope(p,vec3(0.),pc,br,bow),14.),22.);}
 return d;}
// Drips off the card's bottom edge (music.js): a drop gathers on a thread that thins until it snaps; the drop falls,
// ringing round, with a tiny satellite behind it, and what hangs springs back up and gathers a new bulge. A part is skipped only where it can't change the field: everything it adds lies at least
// d + its blend width away (its distance is no less than that bound), so the halo and shadow show no seams.
// A drip still hanging: its drop on a thread out of the card's bottom edge.
float hangS(vec3 p,vec4 a){vec3 c=vec3(a.x,MUSIC.y+a.y,0.);float dd=length(p-c)-a.z;
 return a.w>.05?smin(dd,strand(p,vec3(a.x,MUSIC.y-6.,0.),c,a.w,0.),3.):dd;}
float dripS(vec3 p,float d){float bot=MUSIC.y;
 if(bot-12.-p.y>d+8.)return d; // every drip lies below bot-12
 for(int i=ZERO;i<${DRIP_N};i++){vec4 a=uDrip[i],b=uDripB[i];
  if(abs(p.x-a.x)-11.>d+8.)continue; // drops are at most 11 px wide (squashed as they ring)
  if(a.z>.3)d=smin(d,hangS(p,a),8.);
  if(b.y>.3){float wr=b.y/sqrt(b.z);d=smin(d,sdEll(p-vec3(a.x,b.x,0.),vec3(wr,b.y*b.z,wr)),6.); // volume kept
   if(b.w>0.)d=smin(d,length(p-vec3(a.x,b.w,0.))-b.y*${f(SAT_R)},2.);}}
 return d;}
// The goo face: a bulb risen out of the card where the play button sits, wearing the ball's eyes (faceUV). A click
// squashes it (uBulb.w) with its volume kept.
float bulbS(vec3 p){vec4 b=uBulb;vec3 rad=b.z*vec3(1.+.5*b.w,1.-b.w,1.+.5*b.w);
 return (length((p-vec3(b.xy,BULB_Z))/rad)-1.)*min(rad.y,rad.x);}
// The music card itself: a rounded slab whose rim wobbles and swells on the kick.
float cardS(vec3 p){return sdRBox(p,vec3(MUSIC,22.),32.)+rimWob(p,MUSIC,32.)
 -2.5*uBass*smoothstep(-26.,0.,sdBox2(p.xy,MUSIC-32.)-32.);}
#ifdef MUSIC_FX
// A tapered rod, thick at a and thin at b (a distance bound, close enough for thin necks).
float cone(vec3 p,vec3 a,vec3 b,float ra,float rb){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-4),0.,1.);
 return length(pa-ba*h)-mix(ra,rb,h);}
// The boiling lava along the top edge (music.js): domes swell and burst on the beat; the blobs they throw rise on a
// neck that pinches off, wobble round in flight (volume kept) and splash back in elsewhere.
float lavaS(vec3 p,float d){
 if(sdBox2(p.xy-uLavaBox.xy,uLavaBox.zw)>d+14.)return d; // none of it near (its widest blend is 12): field untouched
 float top=-MUSIC.y;
 for(int i=ZERO;i<${BUB_N};i++){vec4 b=uBub[i];if(b.y<.5)continue;
  vec3 c=vec3(b.x,top+b.y*.4,0.);if(length(p.xy-c.xy)-b.y>d+12.)continue; // too far to change the field
  float db=length(p-c)-b.y; // a dome sunk 40% into the edge
  if(b.w>0.)db=smax(db,-(length(p-c+vec3(0.,b.y,0.))-b.y*(.3+1.1*b.w)),3.); // bursting: its skin tears open from the top
  d=smin(d,db,12.);}
 for(int i=ZERO;i<${LAVA_N};i++){vec4 o=uLava[i];if(o.z<.5)continue;vec4 v=uLavaV[i];
  if(v.z<=.05&&length(p.xy-o.xy)-o.z*1.5>d+3.)continue; // no neck and too far: the drop is at most 1.5 radii long
  vec2 dir=vec2(cos(v.y),sin(v.y));float w=o.z/sqrt(o.w);vec3 pc=p-vec3(o.xy,0.); // long or squashed along dir
  float db=sdEll(vec3(dot(pc.xy,dir),dot(pc.xy,vec2(-dir.y,dir.x)),pc.z),vec3(o.z*o.w,w,w));
  if(v.z>.05){vec3 b0=vec3(v.x,top-${f(LIP)},0.);
   if(v.w<0.)db=smin(db,cone(p,b0,vec3(o.xy,0.),v.z,v.z*.45),5.); // its neck, thinning up to the drop
   else{vec3 b1=b0+vec3(dir*v.w,0.); // what is left snaps back, balled up at its free end
    db=min(db,smin(cone(p,b0,b1,v.z,v.z*.8),length(p-b1)-v.z*1.4,3.));}}
  d=smin(d,db,v.z>.05?7.:3.);}
 for(int i=ZERO;i<${SPLAT_N};i++){vec4 s=uSplat[i];if(s.y<.5)continue;float k=s.z;
  vec3 rad=s.y*vec3(1.+2.2*k,1.-.55*k,1.+1.4*k),sc=vec3(s.x,top-s.y*.6*(1.-k)+4.*k,0.); // it spreads flat as it sinks in
  if(length(p.xy-sc.xy)-rad.x>d+8.)continue;
  d=smin(d,sdEll(p-sc,rad),8.);}
 return d;}
// The album's two main colors across the card, drifting slowly so its aura seems to flow (the waves and mist use all
// four).
vec3 palAt(float x){float t=.5+.5*x/MUSIC.x+.14*sin(uTime*.23+x*.006);
 return mix(uPal[0],uPal[1],smoothstep(.15,.85,t));}
// Light from inside the lava: a dome glows through its stretched skin, brightest at its thin top and just before it
// bursts. Blobs and falling drops are goo like the rest, black and glossy: their undersides catch the glowing lava
// they leave and fall back to (brighter the nearer it is), and a faint hot rim shows where the skin is seen edge-on.
vec3 magma(float t){t=clamp(t,0.,1.);return vec3(min(.2+1.9*t,1.),.92*t*t,.65*t*t*t*t*t);} // the lava's one ramp, dark red to white hot (music.js magma())
// The volcano's crust, like the humidifier's cone: black plates of cooled lava with magma glowing through the cracks
// between them (a cellular pattern: e is 0 right on a crack), each plate flickering on its own like fire.
float crackE(vec2 x,out float id){vec2 c=floor(x),f=fract(x);float f1=8.,f2=8.;id=0.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(float(i),float(j)),q=c+g,r=g+vec2(hash2(q),hash2(q+17.3))*.85+.075-f;
  float d=dot(r,r);if(d<f1){f2=f1;f1=d;id=hash2(q+5.1);}else if(d<f2)f2=d;}
 return sqrt(f2)-sqrt(f1);}
vec3 crackGlow(vec2 x,float k,float t){if(k<=.002)return vec3(0.);
 x+=.3*vec2(sin(x.y*1.9+x.x*.7),sin(x.x*1.6-x.y*.5)); // warped, so the plates are not a honeycomb
 float id,e=crackE(x,id);
 float fl=.6+.4*sin(uTime*(2.+3.*id)+id*40.); // each plate breathes at its own pace
 return (magma(t)*(1.-smoothstep(.025,.1,e))+magma(t-.3)*.45*exp(-e*7.))*k*fl;}
vec3 lavaLight(vec3 p,vec3 n){float top=-MUSIC.y;vec3 L=vec3(0.);
 for(int i=ZERO;i<${BUB_N};i++){vec4 b=uBub[i];if(b.y<.5)continue;
  vec3 q=p-vec3(b.x,top+b.y*.4,0.);if(length(q.xy)>b.y*3.5+10.)continue; // past both the skin and the burst's flash
  float skin=smoothstep(b.y+6.,b.y-2.,length(q)),sw=skin*b.z*(1.-b.w);
  L+=magma(.62)*sw*smoothstep(-.2,-1.,q.y/b.y)*.5+crackGlow(q.xy/(b.y*.4)+b.x*.11,sw*1.6,.9); // a dull glow through the skin, the crust splitting as it swells
  if(b.w>0.)L+=magma(.95)*2.5*(1.-b.w)*exp(-length(q.xy+vec2(0.,b.y))/(b.y*.5));} // the torn crater shows the white-hot inside
 float down=smoothstep(0.,.8,n.y),edgeOn=pow(1.-max(n.z,0.),2.);
 for(int i=ZERO;i<${LAVA_N};i++){vec4 o=uLava[i];if(o.z<.5)continue;
  float on=smoothstep(o.z*1.7,o.z*.9,length(p.xy-o.xy));if(on<=0.)continue;vec3 hc=magma(.6);
  L+=hc*on*(down*(.15+.55*exp(-max(top-o.y,0.)/35.))+.22*edgeOn); // top-o.y: how high above the edge it flies
  float ht=uLavaH[i],fz=max(n.z,0.); // a lava bomb: crust cracked over white-hot magma, cooling through red to black
  L+=magma(.35+.65*ht)*on*ht*.3*fz*fz+crackGlow((p.xy-o.xy)/(o.z*.5)+float(i)*3.7,on*ht*1.5,.45+.5*ht);}
 for(int i=ZERO;i<${DRIP_N};i++){vec4 b=uDripB[i];if(b.y<.3)continue;
  float on=smoothstep(b.y*1.7,b.y*.9,length(p.xy-vec2(uDrip[i].x,b.x)));if(on<=0.)continue;vec3 hc=palAt(uDrip[i].x);hc*=hc;
  L+=hc*on*(smoothstep(0.,.8,-n.y)*.3*exp(-max(b.x-MUSIC.y,0.)/50.)+.18*edgeOn);} // their tops face the waves
 return L*uHeat;}
#endif
#if defined(MUSIC_FX)||defined(DOCK)
// The album's waves: four ribbons of light inside the card's lower edge that roll along it, each at its own speed
// (music.js runs their phases), a bright line over a fill that fades down. The music pumps them taller, brighter and
// faster, every kick shoots a pulse of light out from the face to both ends, and their colors slide along with them.
// They glow under the skin's reflections, not on them, and stay under the scrubber row.
const float WAVE_K[4]=float[4](.0242,.0314,.019,.037); // rad/px: wavelengths of 260, 200, 330 and 170 px
const float WAVE_A[4]=float[4](12.,9.,13.,7.);        // px: their swing at full swing
const float WAVE_H[4]=float[4](34.,27.,42.,21.);      // px above the bottom edge they roll along
vec3 waveLight(vec2 xy){float h=MUSIC.y-xy.y;if(h>92.||h<0.)return vec3(0.); // h: px above the bottom edge
 float fb=clamp((xy.x+MUSIC.x)/(2.*MUSIC.x),0.,1.)*11.;int i0=int(min(floor(fb),10.));
 float band=mix(uBars[i0],uBars[i0+1],fb-float(i0)),ax=abs(xy.x),pulse=0.;
 for(int j=0;j<2;j++){float a=j==0?uWaveM.z:uWaveM.w; // a kick's light runs out from the face at 420 px/s, fading
  float z=(ax-20.-420.*a)/28.;pulse+=exp(-a/.45)*exp(-z*z);}
 vec3 c=vec3(0.);
 for(int k=0;k<4;k++){float fk=float(k),q=WAVE_K[k]*xy.x,ph=uWavePh[k];
  float crest=WAVE_H[k]+WAVE_A[k]*uWaveM.x*(sin(q-ph)+.4*sin(2.*q-3.*ph+fk*1.7))+band*(10.-2.*fk)+9.*pulse;
  float u=crest-h; // px under this ribbon's crest
  vec3 pk=mix(uPal[k],uPal[k<3?k+1:0],.5+.5*sin(.4*q-ph+fk)); // its colors slide along with it
  pk=max(mix(vec3(dot(pk,vec3(.3,.59,.11))),pk,1.45),0.); // more vivid than the cover
  c+=pk*(.5*exp(-u*u/4.)+.12*exp(-abs(u)/8.)+.14*smoothstep(-1.5,3.,u)*exp(-max(u,0.)/24.))*(1.+1.3*pulse);}
 return c*uWaveM.y*smoothstep(0.,10.,h);} // inside the card: none on the rim or the drips
#endif
#ifdef MUSIC_FX
// The face bulb's shadow on the card below and right of it, softer the farther it falls (the light comes the way
// the desktop shadows say: from up and left).
float musicShade(vec3 p){vec4 b=uBulb;float db=bulbS(p);if(db<1.||db>40.)return 0.;
 const vec3 L=vec3(-.425,-.69,.585);vec3 oc=vec3(b.xy,BULB_Z)-p;float t=dot(oc,L);
 return t>0.?.6*(1.-smoothstep(-b.z*.2,b.z*.25+t*.15,length(oc-L*t)-b.z)):0.;}
// How deep in a join a point on the skin sits: 1 at the middle of the fillet smin(a,b,k) fills between two shapes,
// 0 off it (the blend's own weight, so it follows the shape exactly).
float crease(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return 4.*h*(1.-h)*smoothstep(k,k*.5,max(a,b));}
// The joins on the music card (the face bulb's foot, each dome's, each hanging drip's root) are hidden from most of
// the room, so they reflect less of it than the open skin does.
float musicCrease(vec3 p){float dc=cardS(p),c=crease(dc,bulbS(p),10.),top=-MUSIC.y;
 if(sdBox2(p.xy-uLavaBox.xy,uLavaBox.zw)<14.)for(int i=ZERO;i<${BUB_N};i++){vec4 b=uBub[i];if(b.y<.5)continue;
  c=max(c,crease(dc,length(p-vec3(b.x,top+b.y*.4,0.))-b.y,12.));}
 if(p.y>MUSIC.y-14.)for(int i=ZERO;i<${DRIP_N};i++){vec4 a=uDrip[i];if(a.z>.3)c=max(c,crease(dc,hangS(p,a),8.));}
 return c;}
#endif
float musicS(vec3 p){float d=smin(cardS(p),bulbS(p),10.);
 d=dripS(p,d);
#ifdef MUSIC_FX
 d=lavaS(p,d);
#endif
 return smin(d,bead(p,BEAD_M),10.);}
// A drop that gathers under a strand at (x, y0), falls on a thread that snaps, and sinks into the puddle at y1.
float fallDrop(vec3 p,float d,vec4 dr){float ph=dr.w;
 if(ph<=0.||ph>=1.||abs(p.x-dr.x)>40.)return d; // 40 > drop radius + blend width, so far points are untouched
 if(ph<.6){float g=ph/.6;return smin(d,length(p-vec3(dr.x,dr.y+3.+9.*g*g,0.))-(2.+4.5*g),8.);}
 float f=(ph-.6)/.4;float y=dr.y+12.+(dr.z-dr.y-12.)*f*f;
 d=smin(d,length(p-vec3(dr.x,y,0.))-6.5*(1.-smoothstep(.75,1.,f)),6.);
 if(f<.25)d=smin(d,strand(p,vec3(dr.x,dr.y,0.),vec3(dr.x,y,0.),2.*(1.-f/.25),1.),4.);
 return d;}
// The clock's body: a low dome of goo the woven time hangs over. It breathes, a slow swell rolls along it,
// and the head, the feelers and the collapse droplet all grow out of it.
// The puddle's curious tentacle: it snakes toward a cursor that lingers near and sways just short of it.
// While it grabs the cursor (uGrab.w) its tip is pinned on target and only its middle sways.
float reachS(vec3 p){float L=uReach.w;if(uReachA<.01||L<1.||length(p.xy-uReach.xy)>L+30.)return 1e3;
 float g=min(uReachA,1.);vec2 o=vec2(cos(uReach.z),sin(uReach.z)),nr=vec2(-o.y,o.x);vec3 pv=vec3(uReach.xy,0.);float d=1e3;
 for(int k=1;k<=6;k++){float t=float(k)/6.;
  float side=mix(t*(13.*sin(t*3.6-uTime*2.4)+9.*t*sin(uTime*1.3)),6.*sin(3.1416*t)*sin(uTime*3.),uGrab.w);
  vec3 nx=vec3(uReach.xy+o*(L*t)+nr*side,6.*t*sin(uTime*1.1)*(1.-uGrab.w));
  d=smin(d,sdCap(p,pv,nx,mix(12.,2.5,t)*(.4+.6*g)),k==1?16.:7.);pv=nx;}
 return d;}
float puddleS(vec3 p){vec3 q=p-vec3(0.,PUD.x,0.);float br=1.+.035*sin(uTime*1.25);
 float d=sdEll(q,vec3(PUD.y*br,PUD.z/br,22.));
 // Lobes of goo drift slowly through the body, so its outline and top heave and flow instead of holding a shape.
 for(int i=0;i<3;i++){float fi=float(i),ph=uTime*(.23+.07*fi)+fi*2.1;
  vec3 lr=vec3(30.+7.*sin(ph*1.3),PUD.z*.75,17.);
  d=smin(d,sdEll(q-vec3(PUD.y*.62*sin(ph),-PUD.z*(.22+.15*sin(ph*1.7+fi)),0.),lr),18.);}
 // A thin foot spreads round its base, like thick liquid sitting on glass: a rod, whose distance is exact (a flat
 // ellipsoid's estimate is far too short off its ends, and the glow and shadow would streak out along it).
 // Each end creeps out and back on its own, so the base never reads as a ruled line.
 vec2 fw=PUD.y*(.93+.05*sin(uTime*vec2(.6,.47)+vec2(0.,2.)));d=smin(d,length(q-vec3(clamp(q.x,-fw.x,fw.y),PUD.z*.38,0.))-4.,10.);
 d=smax(d,q.y-PUD.z*.5,6.)+2.2*wob(p); // flat underneath, as if it sits on something
 float top=smoothstep(0.,-PUD.z,q.y); // two swells roll along the top, passing each other
 d-=(2.5*exp(-sq((q.x-PUD.y*.7*sin(uTime*.3))/26.))+2.*exp(-sq((q.x+PUD.y*.6*sin(uTime*.37+1.))/22.)))*top;
 for(int i=0;i<2;i++)d=smin(d,feeler(p,uTendA[i],uTendB[i]),10.);
 d=smin(d,reachS(p),10.);
 if(uGrab.z>.5)d=smin(d,length(p-vec3(uGrab.xy,0.))-uGrab.z,8.); // the goo fist holding the cursor
 // The head swells up out of the puddle, stretching as it rises and squashing as it settles.
 if(uPeek.w>.01){vec3 rad=uPeek.z*vec3(1.-.4*uPeekS,1.+uPeekS,1.-.4*uPeekS);
  d=smin(d,(length((p-vec3(uPeek.xy,0.))/rad)-1.)*min(rad.x,rad.y),16.+8.*abs(uPeekS));}
 return smin(d,bead(p,BEAD_C),10.);}
// The woven time: goo strands between consecutive points (x, y, radius, joined to the point before).
// A group is skipped outside its padded box, so a pixel pays for about one digit. The clock's halo and shadow
// end inside the pad (see main), so the skip never shows as a box.
float webS(vec3 p){float d=1e3;
 for(int g=0;g<${web.ng};g++){vec4 b=uWebBox[g];if(any(lessThan(p.xy,b.xy))||any(greaterThan(p.xy,b.zw)))continue;
  int e=int(uWebRange[g].y);vec4 a=uWeb[int(uWebRange[g].x)];
  for(int i=int(uWebRange[g].x)+1;i<e;i++){vec4 c=uWeb[i];
   if(c.w>.5){vec2 pa=p.xy-a.xy,ba=c.xy-a.xy;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-4),0.,1.);
    d=min(d,length(vec3(pa-ba*h,p.z))-mix(a.z,c.z,h));}
   a=c;}}
 if(uSecBead.w>.5)d=smin(d,length(p-vec3(uSecBead.xy,0.))-uSecBead.z,5.);
 // The baby crawler: a head and a tail inching along the web.
 if(uCrawl[0].w>.5)d=smin(d,smin(length(p-vec3(uCrawl[0].xy,0.))-uCrawl[0].z,length(p-vec3(uCrawl[1].xy,0.))-uCrawl[1].z,5.),4.);
 return fallDrop(p,d,uFall);}
#ifdef SEARCH
// The search bar (search.js): the ball pulled wide like taffy, eyes at the front end, a neck that thins till the bar fills
// in, and a sheet that runs down from it with the results. uSearch: stretched, filled, the sheet's height, the "no" shake.
float slabS(vec3 p,vec2 c,vec2 b,float r){float dp=max(6.,min(b.y,r));return sdRBox(p-vec3(c,0.),vec3(b,dp),min(min(b.x,b.y),min(r,dp)))+.9*wob(p);}
float searchS(vec3 p){float k=uSearch.x,g=min(k,1.),fl=uSearch.y,sh=uSearch.z;p.x-=uSearch.w;
 float ra=mix(${f(ballR)},HEAD.y,g),rb=mix(${f(ballR)},TAIL.y,g);vec3 a=vec3(HEAD.x*k,0.,0.),b=vec3(TAIL.x*k,0.,0.),pa=p-a,ba=b-a;
 float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-4),0.,1.),neck=length(pa-ba*h)-mix(ra*.8,rb*.95,h)*(1.-2.48*g*(1.-fl)*h*(1.-h));
 float d=smin(smin(length(pa)-ra,neck,24.*g+.01),length(p-b)-rb,20.*g+.01);
 if(fl>.02)d=smin(d,slabS(p,vec2(SLAB.x,0.),vec2(SLAB.y*g,mix(6.,SLAB.z,fl)),99.),18.);
 if(sh>1.)d=smin(d,slabS(p,vec2(SHEET.x,SHEET.y+.5*sh),vec2(SHEET.z*mix(.7,1.,min(sh/50.,1.)),.5*sh),24.),16.);
 return d+.8*wob(p);}
#endif
#ifdef DOCK
vec2 dockUV(vec2 xy){vec2 q=xy-uDockO;return vec2(dot(q,abs(uDockN.yx)),dot(q,uDockN));}
float dockS(vec3 p){vec2 q=dockUV(p.xy);float u=q.x,v=q.y,pull=max(uDockA.x,0.),o=max(uDockA.z,0.),sl=uDockC.z,L=mix(uDockA.w,uDockB.x+62.,smoothstep(0.,.5,o))+.5*abs(sl),g=uDockB.w; // open, the line runs out past the drawer: its shoulders
 float lie=max(-uDockN.y,0.),sag=abs(uDockN.x); // gravity: at the top it hangs, on the taskbar it lies in a puddle, on the sides it sags (u runs down there)
 // The line: a flat meniscus of goo, uneven, thinning to nothing at its ends.
 float th=mix(5.-2.5*smoothstep(0.,14.,-uDockA.x),-5.,smoothstep(.68,1.,abs(u-.5*sl)/max(L,1.)))+1.1*sin(u*.085+.8)+.8*sin(u*.19+2.)-30.*(1.-smoothstep(0.,30.,L))
  +uDockC.y*sin(u*.12+1.)*sin(u*.05-uTime*5.)+lie*(1.5+1.6*sin(u*.047+.6))+sag*2.6*clamp(u/max(L,1.),-1.,1.);
 float d=sdRBox(vec3(u-.5*sl,v-(th-24.)*.5,p.z),vec3(L,(th+24.)*.5,10.),5.);
 // The taffy: a wide foot on the edge, a neck that thins the farther it is pulled, a heavy drop at the end.
 if(pull>.5){float k=smoothstep(.5,14.,pull),h=clamp(v/pull,0.,1.),rt=mix(min(30.,10.+pull*.25),36.,g);
  float n=mix(max(6.,28.-.13*pull),3.,g),w=n+(34.+22.*lie-n)*exp(-h*4.5)+(rt*.85-n)*smoothstep(.5,1.,h);
  float uc=mix(uDockA.y*.45,uDockA.y,h)+sag*min(.6*pull,60.)*h*(1.-h);
  float tf=smin((length(vec3(u-uc,max(v-pull,0.),p.z))-w*k)*.8,length(vec3(u-uDockA.y,v-pull,p.z))-rt*k,10.*k+.01);
  d=smin(d,tf,(10.+20.*smoothstep(0.,60.,pull))*k+.01);}
 // The drawer: a slab hanging from wide shoulders, drops gathering under it, a low bulb where the eyes sit.
 if(o>.004){float W=uDockB.x*mix(.16,1.,smoothstep(-.12,.85,o))+3.*max(o-1.,0.),D=uDockB.y*o,R=34.*min(o*1.6,1.);
  float d2=sdBox2(vec2(u,v-(D-40.)*.5),vec2(W,(D+40.)*.5)-R)-R;vec2 w=vec2(d2+14.,abs(p.z)-4.);
  float dr=min(max(w.x,w.y),0.)+length(max(w,0.))-14.+(.4+1.6*smoothstep(-24.,0.,d2))*wob(p);
  for(int i=0;i<3;i++){vec3 c=i==0?vec3(-.61,2.,10.):i==1?vec3(.46,4.,12.):vec3(.65,0.,8.5); // share of its lower side, px below it, radius
   float dy=c.y+2.5*sin(uTime*.7+float(i)*2.1);
   vec2 at=lie>.5?vec2(sign(c.x)*(W+30.+c.z*2.2),2.):sag>.5?vec2(W+dy,(.5+.5*c.x)*D):vec2(c.x*W,D+dy); // on the taskbar: puddles at its feet
   dr=smin(dr,length(vec3(u-at.x-.35*sl,v-at.y,p.z))-c.z*min(o,1.),12.);}
  dr=smin(dr,length(p-uFaceC.xyw)-uFaceC.z*.85*min(o,1.),10.);
  d=smin(d,dr,.5+29.5*smoothstep(0.,.12,o));}
 return d;}
#endif
float scene(vec3 p){float d=0.;
#ifdef DOCK
 // Only the ball and the dock live in this copy: going to the edge the ball sinks into the line, coming off it swells
 // out of the drop at the end of the pull.
 d=dockS(p);if(uWBall>.001)d=smin(ballS(p)+sq(1.-uWBall)*${f(ballR + 6)},d,22.);
 if(uWobble>.001)d+=uWobble*7.*wob(p*.8);
#elif defined(SEARCH)
 // The light copy: only the bar, and what it comes from and goes back to. No web, lava, ripples or finger dent. The
 // menu and the ball sit in loops that run once or not at all: behind a plain if the compiler would run them always.
 d=uWSearch*searchS(p);
 for(int i=ZERO;i<int(uWMenu>.001);i++)d+=uWMenu*menuS(p);
 for(int i=ZERO;i<int(uWBall>.001);i++)d+=uWBall*ballS(p);
 return d+uWobble*7.*wob(p*.8);
#else
 // The ball and the clock's puddle trade volume like a drop and its pool: one shrinks as the other grows, joined
 // by a neck, instead of averaging into in-between shapes (a cone, a bell). Each is gone by the time its share is.
 float wbc=uWBall+uWClock;
 if(wbc>.001){float sb=uWBall/wbc;
  // The pool also narrows toward the middle with the ball's share: it spreads out from where the drop lands, and
  // drains in under the drop that rises out of it.
  // The ball holds its size at first and goes last, so the pool spreads out from under it.
  float sx=1.-.8*sb,db=sb>.001?ballS(p)+sq(1.-sb)*${f(ballR + 6)}:1e3,dc=sb<.999?puddleS(vec3(p.x/sx,p.yz))*sx+sb*28.:1e3;
  d+=wbc*smin(db,dc,22.);}
 if(uWMenu>.001)d+=uWMenu*menuS(p);if(uWMusic>.001)d+=uWMusic*musicS(p);
 if(uWobble>.001)d+=uWobble*7.*wob(p*.8);
 // The clock's strands sit outside the blend, so they weave in on their own time. A loop that runs once or not at all,
 // so the other forms don't pay for them (the last group's range ends at the number of points there are).
 for(int i=ZERO;i<int(uWebRange[${web.ng - 1}].y>.5||(uFall.w>0.&&uFall.w<1.));i++)d=smin(d,webS(p),7.);
#endif
 // The cursor is a fingertip: the goo shies away from it and the pushed-aside volume swells into a lip.
 if(uFinger.w>.001){float fr=24.*uFinger.w;float dent=smax(d,fr-length(p-uFinger.xyz),14.);
  dent-=5.*uFinger.w*exp(-sq((length(p.xy-uFinger.xy)-fr-14.)/10.));d=mix(d,dent,smoothstep(0.,.12,uFinger.w));}
 // Ripples run out from pokes, clicks and kicks, and die down as they travel.
 float rp=0.;for(int i=0;i<4;i++){vec4 r=uRip[i];float age=uTime-r.z;
  if(age>0.&&age<2.6){float rr=length(p.xy-r.xy);rp+=r.w*exp(-age*2.)*sin(rr*.085-age*15.)*exp(-sq((rr-age*240.)/70.));}}
 return d-3.5*rp;}

// One eye in face space (units of the ball radius): a white teardrop sweeping up and out, cut flat along the brow.
float sdTear(vec2 p,float r1,float r2,float h){p.x=abs(p.x);float b=(r1-r2)/h,a=sqrt(1.-b*b),k=dot(p,vec2(-b,a));
 if(k<0.)return length(p)-r1;if(k>a*h)return length(p-vec2(0.,h))-r2;return dot(p,vec2(a,b))-r1;}
// The brow cuts its top flat; a blink is the brow's goo sliding down over it (lid 0 open, 1 shut).
// Asleep (uSleep), the shut eye's slit droops into an arc, its ends lifted.
vec2 eyeL(vec2 e,float open){vec2 l=e-vec2(.27,.03);l.y+=uSleep*(1.6*l.x*l.x-.03);l.y/=max(open,.05);return l;}
float eyeSD(vec2 e,float open,float lid){vec2 l=eyeL(e,open);
 vec2 r=mat2(-.743,.669,-.669,-.743)*l;r.x-=.28*r.y*r.y;
 return max(sdTear(r,.23,.04,.66),dot(l,vec2(-.743,-.669))-.11+.52*lid);}
// How far below the brow (or the sliding lid) a point of the eye sits, in face units.
float lidDist(vec2 e,float open,float lid){vec2 l=eyeL(e,open);return .11-.52*lid-dot(l,vec2(-.743,-.669));}
// Surface point to face space: the face turns toward the cursor, so the eyes slide over the sphere.
vec2 faceUV(vec3 p,out float front){vec3 q=(p-uFaceC.xyw)/uFaceC.z; // w: the face's depth (the music bulb sits forward)
 float cy=cos(uFace.x),sy=sin(uFace.x),cp=cos(uFace.y),sp=sin(uFace.y);
 q=vec3(cy*q.x-sy*q.z,q.y,sy*q.x+cy*q.z);q=vec3(q.x,cp*q.y-sp*q.z,sp*q.y+cp*q.z);
 front=smoothstep(.2,.5,q.z/max(length(q),1e-3));
 // On the ball a revolving blob swinging past in front carries no face: only the body's own skin does.
 if(uWBall>.01){float nb=1e3;for(int i=ZERO;i<${BLOBS};i++){vec4 b=uBlob[i];if(b.w<.5)continue;
  nb=min(nb,min(length(p-b.xyz)-b.w,length(p-b.xyz+uBlobV[i]*b.w*1.2)-b.w*.6));}
  front*=mix(1.,smoothstep(2.,5.,nb),uWBall);}
 return q.xy;}
vec3 rimColor(vec2 xy){float a=atan(xy.y,xy.x);vec3 iri=.55+.45*cos(6.2831*(vec3(0.,.33,.67)+a*.159+uTime*.03));
 return mix(iri*vec3(.7,.85,1.),uAccent,uAccentMix);}
vec3 env(vec3 r,vec3 rim){vec3 lt=normalize(vec3(-.2,-.9,.5)),ls=normalize(vec3(.95,.1,.3)),lf=normalize(vec3(-.7,.6,.4));float dt=dot(r,lt);
 // A softbox above and to the left: the crisp window you see on wet black things in studio shots.
 float box=smoothstep(.035,0.,max(abs(r.x+.16)-.26,abs(r.y+.8)-.12));
 return vec3(7.)*pow(max(dt,0.),60.)+vec3(2.4)*box+vec3(.9)*smoothstep(.3,.9,dt)+vec3(3.)*pow(max(dot(r,ls),0.),25.)
  +rim*1.8*pow(max(dot(r,lf),0.),5.)+vec3(.02,.03,.045);}
// The same lights seen off the dull, semi-dry patches: broad and dim instead of crisp.
vec3 envDry(vec3 r,vec3 rim){float dt=smoothstep(-.1,1.,dot(r,normalize(vec3(-.2,-.9,.5))));
 return vec3(.5)*dt*dt+vec3(.3)*smoothstep(.2,1.,dot(r,normalize(vec3(.95,.1,.3))))
  +rim*.9*pow(max(dot(r,normalize(vec3(-.7,.6,.4))),0.),2.)+vec3(.02,.03,.045);}
// The room around the ball, seen in its skin: a cool sky above, the desktop's light bouncing up from below, and a
// broad soft panel over the brow. Without it the front of a black body mirrors nothing and reads as a hole (the
// films' VFX note on oil). The middle stays near black: at a straight-on view the skin reflects only 4%.
vec3 room(vec3 r,float wet){float sky=smoothstep(.2,-.8,r.y),flo=smoothstep(0.,.8,r.y);
 float pd=sdBox2(r.xy-vec2(-.12,-.62),vec2(.3,.14))-.08,front=step(0.,r.z);
 // Wet streaks mirror the panel crisply; the semi-dry skin between only scatters it, broad and dim.
 vec3 wetC=vec3(1.3,1.4,1.6)*sky*sky+vec3(.4,.46,.55)*flo+vec3(3.2)*smoothstep(.05,0.,pd)*front;
 vec3 dryC=vec3(.5,.55,.62)*sky*sky+vec3(.22,.25,.3)*flo+vec3(.7)*smoothstep(.2,0.,pd)*front;
 return mix(dryC,wetC,wet);}
void main(){vec2 s=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uScale;vec2 xy=s-uAnchor;
 float wc=min(uWClock*4.,1.),wb=ROUND*(1.-wc),wf=min(1.,wb+uWMusic); // wf: the ball's wet look, which the music face shares
 float sr=mix(mix(50.,76.,wb),18.,wc); // sr: how far the shadow reaches
 // The shadow is the scene a little up and left: a pixel farther than that (plus the reach) from everything gets none.
 // The clock's web hangs just off the desktop, so its shadow sits close, short and light instead of a dark copy.
 // The ball floats higher: its shadow falls farther and spreads wider, with a tight dark core (sn) under it.
 vec2 so=mix(mix(vec2(16.,26.),vec2(22.,34.),wb),vec2(6.,10.),wc);
#ifdef DOCK
 bool dk=uWDock>.99&&uWBall<.001; // resting on the edge: thin, close to the screen, and only lit while awake
 wf=min(1.,wf+uWDock);sr=mix(sr,mix(9.,26.,uDockB.z),uWDock);so=mix(so,vec2(4.,9.),uWDock);
#endif
 // The flat samples share one call site: the compiler pastes a whole copy of scene() at every call (ZERO keeps the
 // loop from being unrolled into three), and each copy costs it many seconds at startup.
 float d0=1e3,sh=1e3,sn=1e3;
 for(int i=ZERO;i<3;i++){if(i==1&&d0>sr+40.)break;if(i==2&&(wb<=.01||d0>=36.))break;
  float v=scene(vec3(xy-(i==0?vec2(0.):i==1?so:vec2(5.,9.)),0.));if(i==0)d0=v;else if(i==1)sh=v;else sn=v;}
 bool clock=uWClock>.99;
 // Nothing shows this far out: the clock's haze ends within the pad and its shadow within sr.
 // The revolving blobs swing far in front of and behind z=0, where the flat shadow sample can't see them: each
 // casts its own round shadow instead.
#ifdef DOCK
 float shBody=sh;
#endif
#ifdef SEARCH
 if(uWBall>.01) // no blobs revolve round the bar
#else
 if(wb>.01)
#endif
 for(int i=ZERO;i<${BLOBS};i++){vec4 b=uBlob[i];if(b.w>.5)sh=min(sh,length(xy-so-b.xy)-b.w*1.1);}
#ifdef DOCK
 sh=mix(shBody,sh,smoothstep(.75,1.,uWBall)); // the blobs sink in with the ball, and so do their shadows
#endif
 if(clock?d0>sr+40.:d0>170.&&sh>70.){outColor=vec4(0.);return;}
#ifdef DOCK
 if(dk&&d0>60.&&sh>30.){outColor=vec4(0.);return;}
#endif
 // All of the clock lies within 40 px of z=0 (the peeking head is the deepest): its rays start just above that,
 // and a pixel this far from it at z=0 can't hit it at all, so it skips the march.
 // Nothing of the music form stands more than about 45 px in front of z=0 or behind it (the face bulb is the
 // farthest forward), so its rays start at z=80 and end at z=-80: far out, every part's distance bound is too loose to
 // skip anything, and the lava's loops would run on every ray's first steps.
#ifdef SEARCH
 bool mus=uWSearch>.99&&uSearch.y>.9; // the filled bar is as flat
#else
 bool mus=uWMusic>.99;
#endif
 vec3 ro=vec3(xy,240.),rd=vec3(0.,0.,-1.);float t=clock?200.:mus?160.:0.,tEnd=clock?280.:mus?320.:480.,dmin=1e3,tm=t;
#ifdef DOCK
 if(dk){t=tm=190.;tEnd=290.;} // nothing of it stands more than 45 px in front of z=0 or behind it
#endif
 // Nor can one more than 70 px from everything (plus what a wobble adds), except round the ball: its blobs swing out
 // of the plane, a nap's floor tips back and a sound hit's peaks stand out.
 bool far=d0>70.+10.*uWobble&&uNap<.001&&uShock.x<.01&&length(xy-ballC().xy)>uBlobReach;
 if((clock&&d0>6.)||far)dmin=d0;
 else for(int i=ZERO;i<80;i++){float d=scene(ro+rd*t);if(d<dmin){dmin=d;tm=t;}if(d<.25)break;t+=max(d*.7,.35);if(t>tEnd)break;}
 float cov=1.-smoothstep(.25,1.6,dmin);vec3 col=vec3(0.);vec3 rim=rimColor(xy);
#ifdef MUSIC_FX
 rim=mix(rim,mix(palAt(xy.x),magma(.62),smoothstep(-30.,-95.,xy.y)),uWMusic*uAccentMix); // the album's colors along the card, lava orange along its top
#endif
#ifdef DOCK
 rim*=mix(1.,uDockB.z,uWDock);
#endif
 if(cov>0.){vec3 p=ro+rd*tm;vec2 e=vec2(.8,-.8);
  // The tetrahedron normal (e.xyy, e.yyx, e.yxy, e.xxx) as a loop, again so scene() is pasted once, not four times.
  vec3 n=vec3(0.);for(int i=ZERO;i<4;i++){vec3 v=2.*vec3(((i+3)>>1)&1,(i>>1)&1,i&1)-1.;n+=v*scene(p+v*e.x);}n=normalize(n);
  // Oily flow: slow currents under the skin keep the reflections crawling even when the goo sits still.
  n=normalize(n+vec3(.05*sin(p.y*.09+uTime*.7+sin(p.x*.05)),.05*sin(p.x*.08-uTime*.55+sin(p.y*.06)),0.));
  float fr=0.,ed=1.;vec2 f=vec2(0.);
  if(uFace.w>.01){f=faceUV(p,fr);vec2 fa=vec2(abs(f.x),f.y);ed=eyeSD(fa,uFace.z,uLid);
   // The ball's eyes sit in the skin, not on it: a raised lip of goo rings each one (it follows the lid down in a
   // blink) and the membrane dips a little inside, so the room's reflections bend round them.
   if(wf>.01&&ed<.12&&fr>0.){vec2 g=vec2(eyeSD(fa+vec2(.01,0.),uFace.z,uLid),eyeSD(fa+vec2(0.,.01),uFace.z,uLid))-ed;
    g=g/max(length(g),1e-4)*vec2(sign(f.x),1.);float u=(ed-.04)/.035;
    float tilt=.02*2.*u*exp(-u*u)/.035-.25*exp(-sq((ed+.06)/.05));
    n=normalize(n+vec3(tilt*g,0.)*fr*uFace.w*wf);}}
  vec3 r=reflect(rd,n);float fre=.04+.96*pow(1.-max(dot(n,-rd),0.),5.);
  float wet=wetness(p);
  float rb=.3+.9*uWClock; // how bright the aura's edge is on the skin
#ifdef MUSIC_FX
  rb*=1.-.45*uWMusic; // the music card's edge stays dark under its colored glow
#endif
  col=vec3(.004,.004,.008)+(mix(envDry(r,rim),env(r,rim),wet)+wf*room(r,wet))*fre+rim*pow(1.-n.z,3.)*rb;
#ifdef MUSIC_FX
  if(uWMusic>.01){float bm=smoothstep(uBulb.z+2.,uBulb.z-6.,length(p.xy-uBulb.xy)); // the face stays black goo
   col*=1.-.6*uWMusic*musicCrease(p); // before the light inside: only the reflections dim in a join
   col+=uWMusic*((1.-fre)*waveLight(p.xy)*(1.-bm)+lavaLight(p,n) // the crust along the card's top, brightest at the rim, flaring with the bass
    +crackGlow(p.xy/15.,sq(smoothstep(-62.,-104.,p.y))*(1.-smoothstep(1.,6.,cardS(p)))*uHeat*(.55+.8*uBass)
     *(.35+.65*smoothstep(-.4,1.,sin(p.x*.031+uTime*.7)*sin(p.x*.013-uTime*.45+p.y*.05))),.88)); // hot patches drift along under it
   col*=1.-uWMusic*musicShade(p);} // after the light: the bulb's shadow falls across the waves too
#endif
#ifdef DOCK
  if(uDockC.x>.01){vec2 q=dockUV(p.xy);float D=uDockB.y*uDockA.z; // the music card's waves, sized to the drawer, along its lower side
   vec3 r=uDockN.y>.5?vec3(q.x,D-q.y,uDockB.x):uDockN.y<-.5?vec3(q.x,q.y,uDockB.x):vec3(q.y-D*.5,uDockB.x-q.x,D*.5); // from that side's middle, up from it, half its length
   col+=(1.-fre)*waveLight(vec2(r.x*MUSIC.x/r.z,MUSIC.y-r.y*2.2))*uDockC.x*smoothstep(4.,34.,r.z-abs(r.x));}
#endif
  col=1.-exp(-col*1.4);
  if(uFace.w>.01){float px=1.3/(uFaceC.z*uScale);
   float m=smoothstep(px,-px,ed)*fr*uFace.w;
   vec3 ec=vec3(.9,.93,.98)*mix(.68,1.,smoothstep(0.,-.06,ed))+env(r,rim)*fre*.35;
   // On the ball they are wet membranes: milky in the middle, cool grey toward the lip, shaded under the brow's goo,
   // and mirroring the room like the skin round them, so its highlights cross the eyes too.
   if(wf>.01){float ld=lidDist(vec2(abs(f.x),f.y),uFace.z,uLid);
    vec3 mem=mix(vec3(.5,.54,.62),vec3(.86,.88,.92),smoothstep(0.,-.13,ed))*mix(.45,1.,smoothstep(0.,.09,ld));
    ec=mix(ec,mem+(env(r,rim)*.3+room(r,1.)*.6)*fre,wf);}
   col=mix(col,min(ec,vec3(1.)),m);}
  // The baby crawler's two little slanted eyes.
  if(uCrawl[0].w>.5){vec2 e=(p.xy-uCrawl[0].xy)/uCrawl[0].z;float m=0.;
   for(int i=0;i<2;i++){float sd=float(i)*2.-1.;vec2 q=e-vec2(sd*.36,-.18);q=mat2(cos(.5*sd),-sin(.5*sd),sin(.5*sd),cos(.5*sd))*q;
    m=max(m,smoothstep(1.,.75,length(q/vec2(.24,.14))));}
   col=mix(col,vec3(.9,.93,.98),m*smoothstep(4.,7.,uCrawl[0].z));}}
 // Chromatic halo: red hugs the edge and blue spreads widest, like light split by a prism.
 // The clock adds a crisp neon edge that hugs every strand, over a softer haze.
 float dm=max(dmin,0.),win=1.-smoothstep(16.,${f(web.pad)},dm)*wc; // the clock's haze ends inside the web's culling pad
 vec3 halo=rim*(vec3(exp(-dm/12.01),exp(-dm/16.),exp(-dm/21.))*(.26-.15*uWClock)*win+exp(-dm/3.5)*.6*(uWClock+.5*ROUND)); // the ball and the search bar wear the aura edge too. 12.01, not 12: the graphics driver kept a slow build of that text (NEXT-SESSION.md)
#ifdef MUSIC_FX
 if(uWMusic>.01){vec3 pc=palAt(xy.x);float bg=0.; // a wider glow below the card, and round hot bubbles
  for(int i=ZERO;i<${BUB_N};i++){vec4 b=uBub[i];if(b.y<.5||abs(xy.x-b.x)>b.y+80.)continue;bg+=(b.z*(1.-b.w)+4.*b.w*(1.-b.w))*exp(-max(length(xy-vec2(b.x,-MUSIC.y))-b.y,0.)/14.);} // and flashes as it bursts
  if(sdBox2(xy-uLavaBox.xy,uLavaBox.zw)<40.)for(int i=ZERO;i<${LAVA_N};i++){vec4 o=uLava[i];float e=length(xy-o.xy)-o.z;if(o.z<.5||e>40.)continue;bg+=.5*uLavaH[i]*exp(-max(e,0.)/7.);} // hot blobs light the air
  halo+=uWMusic*uHeat*(pc*.12*exp(-dm/18.)*smoothstep(MUSIC.y-30.,MUSIC.y+10.,xy.y)+magma(.6)*.3*bg);} // the waves' glow below, the lava's above
#endif
#ifdef DOCK
 halo=(halo+rim*exp(-dm/3.5)*.35*uWDock)*(1.-uWDock*smoothstep(14.,48.,dm)); // no haze over the app behind it, and none cut off by dockBounds()
#endif
 float ga=max(halo.r,max(halo.g,halo.b));
 float shadow=(1.-smoothstep(mix(-20.,-34.,wb),sr,sh))*mix(mix(.5,.36,wb),.3,wc);
 // Under the ball, a tight dark core inside the soft spread: light blocked by a round body, not a pasted copy.
 shadow=1.-(1.-shadow)*(1.-.34*wb*(1.-smoothstep(-6.,16.,sn))); // sn stays 1e3 (no core) off the ball
#ifdef DOCK
 shadow*=mix(1.,.35+.5*uDockB.z,uWDock);
#endif
 outColor=vec4(col*cov+halo*(1.-cov),clamp(cov+(shadow+ga)*(1.-cov),0.,1.));}`;

  // The burst when the goo changes form: white sparks fly out, twinkle, and stream into the new shape.
  const PART_VS = `#version 300 es
uniform float uT;uniform vec2 uRes;uniform float uScale;uniform vec2 uAnchor;uniform vec2 uHalf;uniform float uSeed;out float vA;
float h1(float n){return fract(sin(n)*43758.5453);}
void main(){float id=float(gl_VertexID)+uSeed*1931.;float a=h1(id)*6.2831;float r1=sqrt(h1(id+1.3));
 vec2 start=vec2(cos(a),sin(a))*82.*r1;float ang=a+(h1(id+2.7)-.5)*1.2;float spd=140.+320.*h1(id+4.1);
 vec2 fly=vec2(cos(ang),sin(ang))*spd*(1.-exp(-uT*3.))+vec2(-sin(ang),cos(ang))*40.*sin(uT*3.+id);
 vec2 target=(vec2(h1(id+5.),h1(id+6.))*2.-1.)*uHalf;float back=smoothstep(.6,${f(PARTICLE_LIFE - 0.2)},uT);
 vec2 pos=mix(start+fly,target,back*back*(3.-2.*back));vec2 s=(uAnchor+pos)*uScale;
 gl_Position=vec4(s.x/uRes.x*2.-1.,1.-s.y/uRes.y*2.,0.,1.);gl_PointSize=(3.+4.*h1(id+7.))*uScale;
 vA=(1.-back)*smoothstep(0.,.06,uT)*(.6+.4*h1(id+8.))*(.75+.25*sin(uT*22.+id));}`;

  const PART_FS = `#version 300 es
precision highp float;in float vA;uniform vec3 uAccent;out vec4 o;
void main(){float r=length(gl_PointCoord-.5);float m=smoothstep(.5,.0,r);m=m*m+.9*smoothstep(.16,.04,r); // glow plus a hot core
 vec3 c=mix(vec3(1.),uAccent,.25);o=vec4(c*m*vA,min(m*vA,1.));}`;

  // The music form's mist and smoke rings (music.js): soft puffs in the album's colors fading to white as they rise,
  // and flat rings rising off big eruptions. One point each; a dead one is size 0.
  const MIST_VS = `#version 300 es
uniform vec4 uMist[${MIST_N}];uniform vec4 uMistC[${MIST_N}];uniform vec2 uRes;uniform float uScale;uniform vec2 uAnchor;
out vec4 vC;out float vSize;out float vKind;
void main(){vec4 m=uMist[gl_VertexID];vC=vec4(uMistC[gl_VertexID].rgb,m.w);vSize=m.z;vKind=uMistC[gl_VertexID].w; // 0 puff, 1 ring, 2 ember
 vec2 s=(uAnchor+m.xy)*uScale;gl_Position=vec4(s.x/uRes.x*2.-1.,1.-s.y/uRes.y*2.,0.,1.);
 gl_PointSize=m.w>.001?(m.z*2.+8.)*uScale:0.;}`;

  const MIST_FS = `#version 300 es
precision highp float;in vec4 vC;in float vSize;in float vKind;out vec4 o;
void main(){float sz=vSize,hw=sz+4.;vec2 q=(gl_PointCoord-.5)*2.*hw;float m; // q: px from the middle
 if(vKind>1.5){float d=length(q);m=exp(-d*d/(sz*sz))+.45*exp(-d/(sz+1.5));o=vec4(vC.rgb*m*vC.a*1.5,min(m,1.)*vC.a*.6);return;} // an ember: a hot core in its own glow
 if(vKind>.5){float d=(length(q/vec2(1.,.33))-sz)*.5,th=1.6+.08*sz;m=exp(-d*d/(th*th));} // a ring seen from the side
 else{m=smoothstep(sz,0.,length(q));m*=m;}
 float a=m*vC.a;o=vec4(vC.rgb*a,a);}`;

  const withDef = (name) => GOO_FS.replace('precision highp float;', '#define ' + name + '\nprecision highp float;');
  const GOO_MIMIC_FS = withDef('MIMIC'), GOO_SHOCK_FS = withDef('SHOCK'), GOO_MUSIC_FS = withDef('MUSIC_FX'), GOO_DOCK_FS = withDef('DOCK'), GOO_SEARCH_FS = withDef('SEARCH');
  return { QUAD_VS, GOO_FS, GOO_MIMIC_FS, GOO_SHOCK_FS, GOO_MUSIC_FS, GOO_DOCK_FS, GOO_SEARCH_FS, PART_VS, PART_FS, MIST_VS, MIST_FS };
}
