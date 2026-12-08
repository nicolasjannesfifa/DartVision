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
function physical({frame:f,previous:ref,empty,w,h,region,previousAlignment:a,emptyAlignment:b,threshold:th,min,direction,strictBlue=false}){
 const raw=[],strong=new Set(),blues=new Set(),scale=Math.max(.65,Math.min(w,h)/540),t=Math.max(12,Math.round(th*.70)),rad=scale>1.3?2:1;
 function distance(i,ref,al,neighbour=false){const x=i%w,y=(i/w)|0,j=i*3,px=x-al.dx,py=y-al.dy;if(px<0||px>=w||py<0||py>=h)return 0;let best=255,rr=neighbour?rad:0;for(let dy=-rr;dy<=rr;dy++)for(let dx=-rr;dx<=rr;dx++){const xx=px+dx,yy=py+dy;if(xx<0||xx>=w||yy<0||yy>=h)continue;const k=(yy*w+xx)*3,v=Math.max(Math.abs(f[j]-ref[k]-al.o[0]),Math.abs(f[j+1]-ref[k+1]-al.o[1]),Math.abs(f[j+2]-ref[k+2]-al.o[2]));if(v<best)best=v;}return best;}
 // Only pixels not explained by the old board or the previous occupied board.
 for(let i of region){const d=distance(i,ref,a);if(d<t)continue;const e=distance(i,empty,b);if(e<t)continue;const n=distance(i,ref,a,true),ne=distance(i,empty,b,true);if(n>=Math.max(9,t*.63)&&ne>=Math.max(9,t*.63)){raw.push(i);if(n>=Math.max(15,t)&&ne>=Math.max(15,t))strong.add(i);if(bluePixel(f,i))blues.add(i);}}
 const minBlue=Math.max(5,Math.round(5*scale*scale)),hasBlue=blues.size>=minBlue;
 if(raw.length<Math.max(10,min*.55))return {candidates:[],hasBlue,note:'Geen nieuw fysiek silhouet'};
 if(raw.length>region.length*.10)return {candidates:[],hasBlue,note:'Te veel verspreide beeldverandering'};
 const groups=connected(raw,w,h,Math.max(2,Math.round(2*scale))),candidates=[];
 for(const group of groups.slice(0,12)){
  if(group.length<Math.max(12,min*.55))continue;
  const pts=group.map(i=>({i,x:i%w,y:(i/w)|0})), solid=pts.filter(p=>strong.has(p.i)), colored=pts.filter(p=>blues.has(p.i));
  if(solid.length<Math.max(8,min*.36,group.length*.23))continue;
  const hasColor=colored.length>=minBlue;if(strictBlue&&!hasColor)continue;
  let mx=0,my=0;for(let p of pts){mx+=p.x;my+=p.y;}mx/=pts.length;my/=pts.length;
  let xx=0,yy=0,xy=0;for(let p of pts){xx+=(p.x-mx)**2;yy+=(p.y-my)**2;xy+=(p.x-mx)*(p.y-my);}
  if(xx+yy<1)continue;let angle=.5*Math.atan2(2*xy,xx-yy),ux=Math.cos(angle),uy=Math.sin(angle),anisotropy=Math.hypot(xx-yy,2*xy)/(xx+yy);
  if(anisotropy<.26)continue;
  if(hasColor){let bx=0,by=0;for(let p of colored){bx+=p.x;by+=p.y;}bx/=colored.length;by/=colored.length;let n=pts.filter(p=>!blues.has(p.i));if(n.length<Math.max(8,min*.3))continue;let sx=n.reduce((v,p)=>v+p.x,0)/n.length,sy=n.reduce((v,p)=>v+p.y,0)/n.length;
   if(Math.hypot(bx-sx,by-sy)<7*scale)continue;
   if((bx-sx)*ux+(by-sy)*uy<0){ux=-ux;uy=-uy;}
   // The blue flight must actually be on the back of this same shaft.
   if(((bx-sx)*ux+(by-sy)*uy)/Math.hypot(bx-sx,by-sy)<.55)continue;
  }else if(direction&&ux*direction[0]+uy*direction[1]<0){ux=-ux;uy=-uy;}
  const coords=pts.map(p=>({...p,t:p.x*ux+p.y*uy,n:-p.x*uy+p.y*ux})).sort((a,b)=>a.t-b.t);
  let lo=quant(coords.map(p=>p.t),.005),hi=quant(coords.map(p=>p.t),.985),len=hi-lo;
  if(len<Math.max(10,12*scale))continue;
  const band=(l,r)=>coords.filter(p=>p.t>=lo+len*l&&p.t<=lo+len*r),width=p=>p.length>3?quant(p.map(q=>q.n),.9)-quant(p.map(q=>q.n),.1):0;
  let front=band(-.04,.24),middle=band(.16,.55),rear=band(.68,1.04),fw=width(front),mw=width(middle),rw=width(rear);
  if(!hasColor&&!direction){if(rw<fw){ux=-ux;uy=-uy;for(let p of coords){p.t=-p.t;p.n=-p.n;}coords.reverse();[lo,hi]=[-hi,-lo];front=band(-.04,.24);middle=band(.16,.55);rear=band(.68,1.04);fw=width(front);mw=width(middle);rw=width(rear);}if(rw<Math.max(4*scale,fw*1.35))continue;}
  if(direction&&ux*direction[0]+uy*direction[1]<.15&&!hasColor)continue;
  if(front.length<4||middle.length<5||rear.length<4)continue;
  const shaft=band(0,.55).filter(p=>!blues.has(p.i));if(shaft.length<Math.max(8,min*.33))continue;
  const bins=new Set(shaft.map(p=>Math.floor((p.t-lo)/Math.max(1,scale))));
  if(bins.size<Math.max(5,len/scale*.23))continue;
  if(fw>Math.max(7*scale,len*.26)||mw>Math.max(9*scale,len*.31))continue;
  if(hasColor){const tail=colored.filter(p=>p.x*ux+p.y*uy>=lo+len*.48).length;if(tail<colored.length*.68)continue;}
  else { // Reject uniform thin wire/edge and shapeless changes.
   if(Math.max(mw,rw)<Math.max(3.2*scale,fw*1.15)||Math.max(mw,rw)<3.2*scale)continue;
   if(rw<Math.max(4*scale,fw*1.25)&&mw<Math.max(4*scale,fw*1.45))continue;
  }
  // Use the narrow forward end, not the centroid of the flight or barrel.
  const tipBand=shaft.filter(p=>p.t<=lo+Math.max(2.4*scale,len*.075));if(tipBand.length<2)continue;
  const tipT=quant(tipBand.map(p=>p.t),.20),tipN=quant(tipBand.map(p=>p.n),.5);
  const x=ux*tipT-uy*tipN,y=uy*tipT+ux*tipN;
  const score=(hasColor?4:0)+anisotropy+Math.min(1.5,solid.length/group.length)+Math.min(1,bins.size/(len/scale*.55))+.2*Math.min(2,len/(20*scale));
  candidates.push({x,y,group,blue:colored.length,score,shaft:shaft.length,shift:[b.dx,b.dy]});
 }
 candidates.sort((a,b)=>b.score-a.score||b.group.length-a.group.length);
 return {candidates,hasBlue,note:candidates.length?'Fysieke dartvorm gevonden':hasBlue?'Flight gezien · dartpunt nog niet betrouwbaar':'Beeldverschil zonder overtuigende dartvorm'};
}
root.DartBoardVision={detect,physical,blueObject};if(typeof module!=='undefined')module.exports={detect,physical,blueObject};
})(typeof window==='undefined'?globalThis:window);
