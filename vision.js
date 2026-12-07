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
 function valid(p){return p[2]>8&&p[5]>8&&Math.abs(p[6])+Math.abs(p[7])<.63&&p[2]*p[5]-p[3]*p[4]>180&&Math.abs(p[4])<p[5]*.9&&Math.abs(p[3])<p[2]*.9}
 function score(p){if(!valid(p))return -99;let a=0,b=0,c=0,nb=0,nc=0,na=0;for(let [x,y,k] of pairs){let [u,v]=map(p,x,y);if(k===2){c+=sample(ss,u,v);nc++}else{let right=sample(k?sg:sr,u,v),wrong=sample(k?sr:sg,u,v);a+=Math.max(right,wrong);b+=right-wrong;na++;nb++}}
 // The center should contain red, the bull surround green. Outer ring and triple ring must align together.
 let [u,v]=map(p,0,0),bull=sample(red,u,v);let gr=0;for(let i=0;i<8;i++){let t=i*Math.PI/4;let [x,y]=map(p,.067*Math.cos(t),.067*Math.sin(t));gr+=sample(green,x,y)}
 return a/na + .48*b/nb - .48*c/nc + .13*bull + .13*gr/8;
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
root.DartBoardVision={detect};if(typeof module!=='undefined')module.exports={detect};
})(typeof window==='undefined'?globalThis:window);
