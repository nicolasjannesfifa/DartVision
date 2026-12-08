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
function blueObject(f,w,h,region){const arr=[];for(let i of region)if(bluePixel(f,i))arr.push(i);if(arr.length<Math.max(18,region.length*.00013))return false;return connected(arr,w,h,1).some(g=>g.length>=Math.max(18,region.length*.00013));}
const quant=(a,q)=>{a.sort((x,y)=>x-y);return a[Math.floor((a.length-1)*q)];};
// V0.20: strong object seeds and weak, directional steel-tip evidence are separate.
// A flight is a positive cue, never a prerequisite. Coordinates remain in the camera plane.
function physical({frame:f,previous:ref,empty,w,h,region,previousAlignment:a,emptyAlignment:b,threshold:th,min,direction,preferBlue=false}){
 const scale=Math.max(.65,Math.min(w,h)/540),t=Math.max(11,th*.66),weak=Math.max(5,th*.30),size=w*h;
 const raw=[],color=[],strength=new Uint8Array(size),support=new Uint8Array(size),isBlue=new Uint8Array(size);
 function dist(i,r,al,rad=0){let x=i%w-al.dx,y=(i/w|0)-al.dy,j=i*3,best=255;if(x<0||x>=w||y<0||y>=h)return 0;for(let dy=-rad;dy<=rad;dy++)for(let dx=-rad;dx<=rad;dx++){let xx=x+dx,yy=y+dy;if(xx<0||xx>=w||yy<0||yy>=h)continue;let k=(yy*w+xx)*3;best=Math.min(best,Math.max(Math.abs(f[j]-r[k]-al.o[0]),Math.abs(f[j+1]-r[k+1]-al.o[1]),Math.abs(f[j+2]-r[k+2]-al.o[2])));}return best;}
 for(let i of region){let d=Math.min(dist(i,ref,a),dist(i,empty,b));if(d<weak)continue;strength[i]=d;let blue=bluePixel(f,i);if(blue){isBlue[i]=1;let x=i%w-a.dx,y=(i/w|0)-a.dy;if(x>=0&&x<w&&y>=0&&y<h&&bluePixel(ref,y*w+x))blue=false;}
  if(d<t&&!blue)continue;let n=Math.min(dist(i,ref,a,1),dist(i,empty,b,1));support[i]=n;
  if(n>=Math.max(7,t*.52)||blue&&d>=t){raw.push(i);if(blue&&d>=t)color.push(i);}
 }
 const hasBlue=color.length>=Math.max(5,5*scale*scale),candidates=[];
 if(raw.length<Math.max(8,min*.33))return {candidates,hasBlue,note:'Geen nieuw fysiek silhouet'};
 if(raw.length>region.length*.12)return {candidates,hasBlue,note:'Te veel verspreide beeldverandering'};
 const gap=Math.max(2,Math.round(3*scale)),groups=connected(raw,w,h,gap),blueGroups=connected(color,w,h,Math.max(1,Math.round(scale)));
 const pt=i=>({i,x:i%w,y:i/w|0});
 const center=ps=>[ps.reduce((s,p)=>s+p.x,0)/ps.length,ps.reduce((s,p)=>s+p.y,0)/ps.length];
 function axis(ps){let [x,y]=center(ps),xx=0,yy=0,xy=0;for(let p of ps){xx+=(p.x-x)**2;yy+=(p.y-y)**2;xy+=(p.x-x)*(p.y-y);}let ang=.5*Math.atan2(2*xy,xx-yy);return {x,y,ux:Math.cos(ang),uy:Math.sin(ang),shape:Math.hypot(xx-yy,2*xy)/Math.max(1,xx+yy)};}
 const width=ps=>ps.length>3?quant(ps.map(p=>p.n),.9)-quant(ps.map(p=>p.n),.1):0;
 function evaluate(group,flight=null){
  if(group.length<Math.max(9,min*.38))return;
  let pts=group.map(pt),colored=flight?flight.map(pt):pts.filter(p=>isBlue[p.i]),shaft=pts.filter(p=>!isBlue[p.i]),hasColor=colored.length>=Math.max(5,4*scale*scale);
  if(shaft.length<Math.max(7,min*.25))return;
  let ax=axis(shaft),all=axis(pts),ux=ax.ux,uy=ax.uy;if(ax.shape<.30){ux=all.ux;uy=all.uy;}if(Math.max(ax.shape,all.shape)<.25)return;
  let fc=hasColor?center(colored):null,sc=center(shaft);
  if(fc){let vx=fc[0]-sc[0],vy=fc[1]-sc[1],l=Math.hypot(vx,vy);if(l<5*scale)return;if(vx*ux+vy*uy<0){ux=-ux;uy=-uy;}
   if((vx*ux+vy*uy)/l<.58){ux=vx/l;uy=vy/l;}
  }
  let projected=shaft.map(p=>({...p,t:p.x*ux+p.y*uy,n:-p.x*uy+p.y*ux}));let lo=quant(projected.map(p=>p.t),.015),hi=quant(projected.map(p=>p.t),.985),len=hi-lo;
  if(len<Math.max(7,8*scale))return;
  if(!fc){let front=projected.filter(p=>p.t<lo+len*.28),rear=projected.filter(p=>p.t>hi-len*.28),fw=width(front),rw=width(rear);
   let shapeKnown=Math.abs(fw-rw)>1.3*scale&&Math.max(fw,rw)>Math.min(fw,rw)*1.3;
   if(!shapeKnown&&(!direction||Math.abs(ux*direction[0]+uy*direction[1])<.28))return;
   if(direction&&Math.abs(ux*direction[0]+uy*direction[1])>=.55?ux*direction[0]+uy*direction[1]<0:fw>rw){ux=-ux;uy=-uy;for(let q of projected){q.t=-q.t;q.n=-q.n;}[lo,hi]=[-hi,-lo];}
  }
  // Fit the center line to non-blue shaft/barrel, avoiding a displaced broad flight.
  let n0=quant(projected.map(p=>p.n),.5),near=projected.filter(p=>Math.abs(p.n-n0)<=Math.max(3*scale,len*.13));if(near.length<7)return;
  lo=quant(near.map(p=>p.t),.01);hi=quant(near.map(p=>p.t),.99);len=hi-lo;if(len<7*scale)return;
  let bins=new Set(near.map(p=>Math.floor((p.t-lo)/Math.max(1,scale))));if(bins.size<Math.max(5,len/scale*.28))return;
  let bw=width(near.filter(p=>p.t>lo+len*.20&&p.t<lo+len*.85));
  if(!fc&&bw<Math.max(2.4*scale,2.1))return; // reject uniform thin wires without flight or barrel
  if(width(projected)>Math.max(12*scale,len*.70))return;
  let end=near.filter(p=>p.t<=lo+Math.max(2.2*scale,len*.10));if(!end.length)return;
  let nt=quant(end.map(p=>p.n),.5),baseT=quant(end.map(p=>p.t),.15),tipT=baseT,tipN=nt;
  // Walk past the barrel along the projected shaft. Thin steel pixels are not required
  // to survive the neighbourhood filter. Require consecutive local evidence, never
  // an unconditional length offset. Stop after a short gap or at the search limit.
  let trace=[],last=0,miss=0,run=0,maxRun=0,limit=Math.min(48*scale,Math.max(7*scale,len*.70)),half=Math.max(1,Math.round(scale*1.5));
  for(let k=1;k<=limit;k++){let tt=baseT-k,best=0,bn=nt,bi=-1;
   for(let j=-half;j<=half;j++){let nn=nt+j,x=Math.round(ux*tt-uy*nn),y=Math.round(uy*tt+ux*nn);if(x<0||x>=w||y<0||y>=h)continue;let i=y*w+x,v=strength[i];if(isBlue[i])continue;if(v>best){best=v;bn=nn;bi=i;}}
   if(best>=weak&&bi>=0){trace.push(bi);last=k;tipN=bn;run++;maxRun=Math.max(run,maxRun);miss=0;}else{run=0;if(++miss>Math.max(2,Math.round(2*scale)))break;}
  }
  if(last>=2&&maxRun>=2&&trace.length>=Math.max(2,last*.62)){tipT=baseT-last;tipN=nt;}else{trace=[];tipN=nt;}
  let x=ux*tipT-uy*tipN,y=uy*tipT+ux*tipN,baseX=ux*baseT-uy*nt,baseY=uy*baseT+ux*nt;
  let score=(fc?3+(preferBlue?.5:0):0)+Math.max(ax.shape,all.shape)+Math.min(1.5,bins.size/(len/scale*.60))+.35*Math.min(2,len/(20*scale))+(trace.length?.4:0);
  candidates.push({x,y,baseX,baseY,flightX:fc?.[0]??null,flightY:fc?.[1]??null,group:[...new Set([...group,...trace])],blue:colored.length,score,shaft:near.length,trace:trace.length,shift:[b.dx,b.dy]});
 }
 for(let g of groups.slice(0,14))evaluate(g);
 // Reconnect a new flight with a nearby separate barrel/shaft. This also helps
 // clustered darts where the temporal difference exposes only part of the dart.
 for(let bg of blueGroups.slice(0,8)){if(bg.length<Math.max(5,4*scale*scale))continue;let fc=center(bg.map(pt));if(candidates.some(c=>c.flightX!==null&&Math.hypot(c.flightX-fc[0],c.flightY-fc[1])<7*scale))continue;
  let options=groups.filter(g=>g.length>=8).map(g=>{let non=g.filter(i=>!isBlue[i]);if(non.length<7)return null;let ps=non.map(pt),ax=axis(ps),c=center(ps),d=Math.hypot(c[0]-fc[0],c[1]-fc[1]),perp=Math.abs((fc[0]-c[0])*ax.uy-(fc[1]-c[1])*ax.ux);return {g,non,d,perp,shape:ax.shape};}).filter(q=>q&&q.d>=5*scale&&q.d<=100*scale&&q.perp<=Math.max(5*scale,q.d*.28)&&q.shape>.38).sort((a,b)=>a.d+a.perp*3-b.d-b.perp*3);
  if(options.length)evaluate([...new Set([...options[0].non,...bg])],bg);
 }
 candidates.sort((a,b)=>b.score-a.score||b.group.length-a.group.length);
 return {candidates,hasBlue,note:candidates.length?'Dartvorm + puntspoor gevonden':hasBlue?'Flight gezien · zoek naar schacht/punt':'Geen overtuigende fysieke dartvorm'};
}
root.DartBoardVision={detect,physical,blueObject};if(typeof module!=='undefined')module.exports={detect,physical,blueObject};
})(typeof window==='undefined'?globalThis:window);
