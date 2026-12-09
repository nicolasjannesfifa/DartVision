/* Local, experimental calibration from standard red/green double and triple rings.
   Board must be upright (20 at top); no number OCR. No network dependencies. */
(function(root){
'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function detect(f,w,h){
 const size=w*h, red=new Float32Array(size),green=new Float32Array(size), sum=new Float32Array(size);
 let xs=[],ys=[],bright=0;
 for(let i=0;i<size;i++){let r=f[i*3],g=f[i*3+1],b=f[i*3+2];bright+=(r+g+b)/3;let rr=clamp((r-g-14)/40,0,1)*clamp((r-b-8)/28,0,1)*clamp((r-40)/35,0,1),gg=clamp((g-r-5)/27,0,1)*clamp((g-b-3)/24,0,1)*clamp((g-35)/35,0,1);red[i]=rr;green[i]=gg;sum[i]=Math.max(rr,gg);if(gg>.55){xs.push(i%w);ys.push((i/w)|0)}}
 if(bright/size<28)return {ok:false,message:'Te donker — zet de verlichting aan.'};
 if(xs.length<90)return {ok:false,message:'Geen dartbord gevonden — richt de camera op het volledige bord.'};
 xs.sort((a,b)=>a-b);ys.sort((a,b)=>a-b);let quant=(a,q)=>a[Math.floor((a.length-1)*q)];
 let x0=quant(xs,.012),x1=quant(xs,.988),y0=quant(ys,.012),y1=quant(ys,.988),rx=(x1-x0)/2,ry=(y1-y0)/2,cx=(x0+x1)/2,cy=(y0+y1)/2;
 if(Math.min(rx,ry)<22)return {ok:false,message:'Bord te klein — kom dichterbij of zoom in.'};
 // Smooth confidence field at approximately 1.5 pixels, to keep the fitting objective continuous.
 function smooth(a){let o=new Float32Array(size);for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){let i=y*w+x;o[i]=(a[i]*4+(a[i-1]+a[i+1]+a[i-w]+a[i+w])*2+a[i-w-1]+a[i-w+1]+a[i+w-1]+a[i+w+1])/16}return o}
 let sr=smooth(red),sg=smooth(green),ss=smooth(sum);
 function sample(a,x,y){if(x<0||y<0||x>=w-1||y>=h-1)return 0;let ix=x|0,iy=y|0,t=x-ix,u=y-iy,i=iy*w+ix;return (a[i]*(1-t)+a[i+1]*t)*(1-u)+(a[i+w]*(1-t)+a[i+w+1]*t)*u}
 // p=[center x,y, image vector for board x, image vector for board y, perspective x,y].
 function map(p,x,y){let d=1+p[6]*x+p[7]*y;return [p[0]+(p[2]*x+p[4]*y)/d,p[1]+(p[3]*x+p[5]*y)/d]}
 const pairs=[];for(let i=0;i<20;i++)for(let offset of [-.22,0,.22]){let a=(i+offset)*Math.PI/10;let x=Math.sin(a),y=-Math.cos(a);for(let r of [.976,.606])pairs.push([x*r,y*r,i%2]);for(let r of [.91,.70,.52])pairs.push([x*r,y*r,2]);}
 const edges=[];for(let i=0;i<20;i++){let a=(i+.5)*Math.PI/10;for(let r of [.976,.606])for(let sign of [-1,1]){let t=a+sign*.055;edges.push([Math.sin(t)*r,-Math.cos(t)*r,sign<0?i%2:(i+1)%2]);}}
 function valid(p){return p[2]>8&&p[5]>8&&Math.abs(p[6])+Math.abs(p[7])<.63&&p[2]*p[5]-p[3]*p[4]>180&&Math.abs(p[4])<p[5]*.9&&Math.abs(p[3])<p[2]*.9}
 function score(p){if(!valid(p))return -99;let a=0,b=0,c=0,nb=0,nc=0,na=0;for(let [x,y,k] of pairs){let [u,v]=map(p,x,y);if(k===2){c+=sample(ss,u,v);nc++}else{let right=sample(k?sg:sr,u,v),wrong=sample(k?sr:sg,u,v);a+=Math.max(right,wrong);b+=right-wrong;na++;nb++}}
 // The center should contain red, the bull surround green. Outer ring and triple ring must align together.
 let [u,v]=map(p,0,0),bull=sample(red,u,v);let gr=0;for(let i=0;i<8;i++){let t=i*Math.PI/4;let [x,y]=map(p,.067*Math.cos(t),.067*Math.sin(t));gr+=sample(green,x,y)}
 let edge=0;for(let [x,y,k] of edges){let [u,v]=map(p,x,y);edge+=sample(k?sg:sr,u,v)-sample(k?sr:sg,u,v);}
 return a/na + .48*b/nb - .48*c/nc + .13*bull + .13*gr/8 + .20*edge/edges.length;
 }
 function optimize(seed,scales){let p=seed.slice(),best=score(p);for(let scale of scales){let steps=[Math.max(1,rx*.12)*scale,Math.max(1,ry*.12)*scale,Math.max(1,rx*.12)*scale,Math.max(1,ry*.12)*scale,Math.max(1,rx*.12)*scale,Math.max(1,ry*.12)*scale,.12*scale,.12*scale];for(let pass=0;pass<5;pass++){let improved=false;for(let j=0;j<8;j++){let base=p[j],bv=base,bs=best;for(let sign of [-1,1]){p[j]=base+steps[j]*sign;let s=score(p);if(s>bs+.00015){bs=s;bv=p[j]}}p[j]=bv;if(bs>best){best=bs;improved=true}}if(!improved)break}}return {p,best}}
 let candidates=[];for(let size of [1.02,1.12])for(let angle of [-.16,0,.16]){let p=[cx,cy,rx*size*Math.cos(angle),ry*size*Math.sin(angle),-rx*size*Math.sin(angle),ry*size*Math.cos(angle),0,0];candidates.push(optimize(p,[1,.55,.3]))}candidates.sort((a,b)=>b.best-a.best);let {p,best}=optimize(candidates[0].p,[.3,.16,.08,.04]);
 let quality=0,parity=0,outer=0,inner=0,coverage=0,ext=[];
 for(let i=0;i<80;i++){let a=i*Math.PI/40,xx=Math.sin(a),yy=-Math.cos(a),[x,y]=map(p,xx,yy);ext.push([x,y]);if(x>=5&&y>=5&&x<w-5&&y<h-5)coverage++;}
 for(let i=0;i<20;i++){let a=i*Math.PI/10;for(let [r,isOuter] of [[.976,true],[.606,false]]){let [x,y]=map(p,r*Math.sin(a),-r*Math.cos(a)),v=sample(sum,x,y),right=sample(i%2?green:red,x,y),wrong=sample(i%2?red:green,x,y);if(isOuter)outer+=v;else inner+=v;parity+=right-wrong;}}
 outer/=20;inner/=20;parity/=40;quality=Math.min(outer,inner);let minX=Math.min(...ext.map(q=>q[0])),maxX=Math.max(...ext.map(q=>q[0])),minY=Math.min(...ext.map(q=>q[1])),maxY=Math.max(...ext.map(q=>q[1]));let bw=maxX-minX,bh=maxY-minY;
 let short=Math.min(w,h),fill=Math.max(bw/w,bh/h),ratio=Math.min(bw,bh)/Math.max(bw,bh);let metrics={quality,parity,outer,inner,ratio,fill,fit:best};
 let [top,right,bottom,left]=[[0,-1],[1,0],[0,1],[-1,0]].map(q=>map(p,...q));let result={p,points:[top,right,bottom,left],outline:ext,metrics,map:(x,y)=>map(p,x,y)};
 if(quality<.58||parity<.45||best<.80){return {...result,ok:false,message:'Bord nog niet betrouwbaar herkend — richt op het hele bord, zet de ringverlichting aan en houd stil.'}}
 if(coverage<80||fill>.94)return {...result,ok:false,message:'Bord past niet helemaal in beeld — zoom uit of ga verder weg.'};
 if(ratio<.48)return {...result,ok:false,message:'Hoek te scherp — plaats de camera meer voor het bord.'};
 if(Math.min(bw,bh)<short*.40)return {...result,ok:false,message:'Bord te klein — zoom in of ga dichterbij.'};
 if(ratio>.96&&Math.hypot(p[6],p[7])<.025)return {...result,ok:false,message:'Bijna recht voor het bord — gebruik een lichte zijhoek zodat de dartpunten zichtbaar zijn.'};
 if(Math.abs(p[4]/p[5])>.32)return {...result,ok:false,message:'Houd de telefoon rechter — het cijfer 20 moet bovenaan staan.'};
 return {...result,ok:true,message:'Bord herkend — houd de telefoon stil.'};
}
// V0.19: foreground validation for scoring only. No model or cloud service.
const bluePixel=(f,i)=>{const j=i*3,r=f[j],g=f[j+1],b=f[j+2];return b>65&&b-r>28&&b-g>16;};
function connected(arr,w,h,gap=2){const set=new Set(arr),out=[];while(set.size){const first=set.values().next().value,q=[first];set.delete(first);for(let n=0;n<q.length;n++){const i=q[n],x=i%w,y=(i/w)|0;for(let dy=-gap;dy<=gap;dy++)for(let dx=-gap;dx<=gap;dx++){if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h)continue;const j=i+dx+dy*w;if(set.delete(j))q.push(j);}}if(q.length>=5)out.push(q);}return out.sort((a,b)=>b.length-a.length);}
function blueObject(f,w,h,region,ref=null,alignment={dx:0,dy:0}){const arr=[];for(let i of region){if(!bluePixel(f,i))continue;if(ref){let x=i%w-alignment.dx,y=(i/w|0)-alignment.dy;if(x>=0&&x<w&&y>=0&&y<h&&bluePixel(ref,y*w+x))continue;}arr.push(i);}if(arr.length<Math.max(18,region.length*.00013))return false;return connected(arr,w,h,1).some(g=>g.length>=Math.max(18,region.length*.00013));}
const quant=(a,q)=>{a.sort((x,y)=>x-y);return a[Math.floor((a.length-1)*q)];};
// V0.21: line-first foreground analysis. Flight colour locates a possible tail,
// never substitutes for independent, elongated non-flight evidence.
function photometric(f,ref,w,h,region,alignment){
 const dx=alignment.dx||0,dy=alignment.dy||0,gain=[],offset=[];
 for(let c=0;c<3;c++){
  const buckets=Array.from({length:8},()=>[]),stride=Math.max(1,Math.floor(region.length/3000));
  for(let k=0;k<region.length;k+=stride){let i=region[k],x=i%w-dx,y=(i/w|0)-dy;if(x<0||x>=w||y<0||y>=h)continue;let a=ref[(y*w+x)*3+c],b=f[i*3+c];if(a<12||a>242||b<5||b>250)continue;buckets[a>>5].push([a,b]);}
  const med=a=>quant(a,.5),knots=buckets.filter(q=>q.length>=18).map(q=>[med(q.map(p=>p[0])),med(q.map(p=>p[1]))]);
  let slopes=[];for(let i=0;i<knots.length;i++)for(let j=i+1;j<knots.length;j++)if(knots[j][0]-knots[i][0]>=55)slopes.push((knots[j][1]-knots[i][1])/(knots[j][0]-knots[i][0]));
  let g=slopes.length?clamp(med(slopes),.70,1.35):1, o=knots.length?clamp(med(knots.map(p=>p[1]-g*p[0])),-55,55):(alignment.o?.[c]||0);gain.push(g);offset.push(o);
 }return {...alignment,dx,dy,gain,o:offset};
}
function physical({frame:f,previous:ref,empty,w,h,region,previousAlignment:a,emptyAlignment:b,threshold:th,min,direction,preferBlue=false}){
 const s=Math.max(.65,Math.min(w,h)/540),size=w*h,weak=Math.max(7,th*.38),strong=Math.max(14,th*.78);
 a=photometric(f,ref,w,h,region,a);b=photometric(f,empty,w,h,region,b);
 const delta=new Uint8Array(size),solid=new Uint8Array(size),blue=new Uint8Array(size),newBlue=[],non=[],raw=[];
 function dist(i,r,al,rad=0){let x=i%w-al.dx,y=(i/w|0)-al.dy,j=i*3,best=255;if(x<0||x>=w||y<0||y>=h)return 0;for(let v=-rad;v<=rad;v++)for(let u=-rad;u<=rad;u++){let xx=x+u,yy=y+v;if(xx<0||xx>=w||yy<0||yy>=h)continue;let k=(yy*w+xx)*3;best=Math.min(best,Math.max(Math.abs(f[j]-clamp(r[k]*al.gain[0]+al.o[0],0,255)),Math.abs(f[j+1]-clamp(r[k+1]*al.gain[1]+al.o[1],0,255)),Math.abs(f[j+2]-clamp(r[k+2]*al.gain[2]+al.o[2],0,255))));}return best;}
 for(let i of region){let d=Math.min(dist(i,ref,a),dist(i,empty,b));if(d<weak)continue;delta[i]=d;let c=bluePixel(f,i);if(c)blue[i]=1;let x=i%w-a.dx,y=(i/w|0)-a.dy,oldBlue=x>=0&&x<w&&y>=0&&y<h&&bluePixel(ref,y*w+x);if(d<strong)continue;
  if(c){if(!oldBlue){newBlue.push(i);raw.push(i);}continue;}if(oldBlue)continue;
  let n=Math.min(dist(i,ref,a,1),dist(i,empty,b,1));if(n>=Math.max(7,strong*.48)){solid[i]=n;non.push(i);raw.push(i);}
 }
 const candidates=[],hasBlue=newBlue.length>=8*s*s;
 if(raw.length>region.length*.10)return {candidates,hasBlue,note:'Verspreide verandering · wacht op stabiel beeld'};
 const pt=i=>({i,x:i%w,y:i/w|0}),center=ps=>[ps.reduce((t,p)=>t+p.x,0)/ps.length,ps.reduce((t,p)=>t+p.y,0)/ps.length];
 const gap=Math.max(2,Math.round(3*s)),clusters=connected(non,w,h,gap),flights=connected(newBlue,w,h,Math.max(1,Math.round(s))).filter(g=>g.length>=8*s*s).slice(0,12).map(g=>({g,c:center(g.map(pt))}));
 function pca(ps){let [x,y]=center(ps),xx=0,yy=0,xy=0;for(let p of ps){xx+=(p.x-x)**2;yy+=(p.y-y)**2;xy+=(p.x-x)*(p.y-y);}let ang=.5*Math.atan2(2*xy,xx-yy);return {x,y,ux:Math.cos(ang),uy:Math.sin(ang),shape:Math.hypot(xx-yy,2*xy)/Math.max(1,xx+yy)};}
 const bin=Math.max(1.5,2*s), minLen=Math.max(15,19*s), minCore=Math.max(30,Math.round(36*s*s),min*.65);
 function fit(g,flight=null){
  let ps=g.map(pt);if(ps.length<minCore)return;
  let ax=pca(ps);if(ax.shape<.50)return;
  let {ux,uy}=ax,fc=flight?.c||null;
  // Project actual non-blue pixels, not a vector from the centre of a flight.
  const project=()=>ps.map(p=>({...p,t:p.x*ux+p.y*uy,n:-p.x*uy+p.y*ux}));
  let q=project(),n0=quant(q.map(p=>p.n),.5),lo=quant(q.map(p=>p.t),.02),hi=quant(q.map(p=>p.t),.98),len=hi-lo;
  if(len<minLen)return;
  // Choose only an aligned flight at the shaft end, never an arbitrary nearby blob.
  function flightFit(z){let t=z.c[0]*ux+z.c[1]*uy,n=-z.c[0]*uy+z.c[1]*ux,near=Math.min(Math.abs(t-lo),Math.abs(t-hi));return Math.abs(n-n0)<=Math.max(8*s,len*.13)&&near<=Math.max(24*s,len*.60)&&Math.min(t-lo,hi-t)<=len*.23;}
  if(flight&&!flightFit(flight))return;
  if(!flight){flight=flights.filter(flightFit).sort((a,b)=>Math.hypot(a.c[0]-ax.x,a.c[1]-ax.y)-Math.hypot(b.c[0]-ax.x,b.c[1]-ax.y))[0]||null;fc=flight?.c||null;}
  const width=z=>z.length>=4?quant(z.map(p=>p.n),.90)-quant(z.map(p=>p.n),.10):0;
  let flip=false;if(fc){flip=fc[0]*ux+fc[1]*uy<(lo+hi)/2;}else{let fw=width(q.filter(p=>p.t<lo+Math.min(len*.14,8*s))),rw=width(q.filter(p=>p.t>hi-Math.min(len*.14,8*s)));let taper=Math.abs(fw-rw)>1.4*s&&Math.max(fw,rw)>Math.min(fw,rw)*1.35;if(taper)flip=fw>rw;else if(direction&&Math.abs(ux*direction[0]+uy*direction[1])>.70)flip=ux*direction[0]+uy*direction[1]<0;else return;}
  if(flip){ux=-ux;uy=-uy;q=project();n0=-n0;[lo,hi]=[-hi,-lo];}
  // Robust median centre line, then a second local fit to remove merged off-axis pixels.
  let half=Math.max(3*s,Math.min(8*s,len*.10)),core=q.filter(p=>Math.abs(p.n-n0)<=half);if(core.length<minCore||core.length<ps.length*.48)return;
  lo=quant(core.map(p=>p.t),.01);hi=quant(core.map(p=>p.t),.99);len=hi-lo;if(len<minLen)return;
  let counts=new Map();for(let p of core){let k=Math.floor((p.t-lo)/bin);counts.set(k,(counts.get(k)||0)+1);}let nb=Math.ceil(len/bin),occupied=0,run=0,longest=0;for(let k=0;k<=nb;k++){if((counts.get(k)||0)>=2){occupied++;run++;longest=Math.max(longest,run)}else run=0;}
  let bw=width(core.filter(p=>p.t>lo+len*.20&&p.t<lo+len*.85));if(occupied<nb*.53||longest<Math.min(6,nb*.45)||bw<Math.max(2.1,2.4*s)||width(q)>Math.max(13*s,len*.55))return;
  // Reject flight fragments: core must extend well beyond the flight boundary.
  if(fc){let tail=fc[0]*ux+fc[1]*uy,fp=flight.g.map(i=>(i%w)*ux+(i/w|0)*uy),fstart=quant(fp,.08),outside=core.filter(p=>p.t<fstart-2*s);if(tail-lo<minLen||outside.length<minCore*.70||fstart-lo<minLen*.75)return;}
  // Find the narrow end independently and follow weak but coherent pixels along
  // the measured shaft axis. A small gap is allowed, but never invent a tip.
  let front=core.filter(p=>p.t<=lo+Math.max(3*s,len*.13));let nt=quant(front.map(p=>p.n),.5),baseT=quant(front.map(p=>p.t),.10),tipT=baseT;
  let trace=[],last=0,miss=0,consecutive=0,maxRun=0,limit=Math.min(48*s,Math.max(12*s,len*.8));
  for(let k=1;k<=limit;k++){let tt=baseT-k,bi=-1,best=0;for(let j=-Math.ceil(s);j<=Math.ceil(s);j++){let nn=nt+j,x=Math.round(ux*tt-uy*nn),y=Math.round(uy*tt+ux*nn);if(x<1||x>=w-1||y<1||y>=h-1)continue;let i=y*w+x;if(blue[i])continue;let v=delta[i];if(v>best){best=v;bi=i;}}
   if(best>=weak&&bi>=0){trace.push(bi);last=k;miss=0;consecutive++;maxRun=Math.max(maxRun,consecutive);}else{consecutive=0;if(++miss>Math.max(3,Math.round(3*s)))break;}}
  if(last>=3*s&&maxRun>=3&&trace.length>=last*.65)tipT=baseT-last;else trace=[];
  let x=ux*tipT-uy*nt,y=uy*tipT+ux*nt,baseX=ux*baseT-uy*nt,baseY=uy*baseT+ux*nt;
  let shaft=core.length,blueCount=flight?.g.length||0;
  // Score independent evidence first. A colour cue contributes at most 0.35.
  let score=ax.shape+2*occupied/(nb+1)+Math.min(2,len/(30*s))+Math.min(1,shaft/(100*s*s))+(trace.length?.45:0)+(fc?.35:0);
  let group=[...new Set([...core.map(p=>p.i),...(flight?.g||[]),...trace])];
  candidates.push({x,y,baseX,baseY,flightX:fc?.[0]??null,flightY:fc?.[1]??null,group,blue:blueCount,shaft,score,trace:trace.length,axisSpan:len,axisCoverage:occupied/(nb+1),shift:[b.dx,b.dy]});
 }
 // Independent non-blue components are the primary hypotheses. Additional joined
 // fragments are considered only when the line fit, coverage and tail tests pass.
 for(let g of clusters.slice(0,24))fit(g);
 for(let g of connected(raw,w,h,gap).slice(0,14)){let n=g.filter(i=>solid[i]);if(n.length>=minCore)fit(n);}
 // Split merged clusters by testing narrow strips between real shaft components
 // and nearby flight centres; reject strips that don't have a real shaft.
 for(let fl of flights){for(let g of clusters.slice(0,16)){if(g.length<minCore*.6)continue;let ps=g.map(pt),c=center(ps),dx=fl.c[0]-c[0],dy=fl.c[1]-c[1],d=Math.hypot(dx,dy);if(d<12*s||d>145*s)continue;let ux=dx/d,uy=dy/d,ax=pca(ps);if(ax.shape>.45&&Math.abs(ux*ax.ux+uy*ax.uy)<.82)continue;let strip=non.filter(i=>{let x=i%w-fl.c[0],y=(i/w|0)-fl.c[1],t=-(x*ux+y*uy);return t>=0&&t<Math.min(240*s,d*2.7+28*s)&&Math.abs(-x*uy+y*ux)<=Math.max(5*s,d*.065);});if(strip.length>=minCore)fit(strip,fl);}}
 candidates.sort((a,b)=>b.score-a.score||b.shaft-a.shaft);let unique=[];for(let p of candidates){if(unique.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<4*s&&(p.flightX==null||q.flightX==null||Math.hypot(p.flightX-q.flightX,p.flightY-q.flightY)<9*s)))continue;unique.push(p);}
 return {candidates:unique,hasBlue,note:unique.length?'Onafhankelijke dartas + punt gevonden':hasBlue?'Flight gezien · onvoldoende bewijs voor dartas':'Geen nieuwe overtuigende dartas'};
}
root.DartBoardVision={detect,physical,blueObject,photometric};if(typeof module!=='undefined')module.exports={detect,physical,blueObject,photometric};
})(typeof window==='undefined'?globalThis:window);
