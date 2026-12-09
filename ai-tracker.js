/* DartVision V0.22: temporal association of independently predicted dart tips.
   No image-shape or flight-colour scoring. Units: board-plane millimetres. */
(function(root){
'use strict';
class TipTracker {
 constructor(){this.reset();}
 reset(){this.tracks=[];this.next=1;this.frame=0;}
 interrupt(){for(const t of this.tracks)if(!t.claimed){t.streak=0;t.labels=[];}}
 update(points){
  this.frame++;
  const obs=points.filter(p=>Number.isFinite(p.u)&&Number.isFinite(p.v)&&p.conf>=.22&&Math.hypot(p.u,p.v)<=230).sort((a,b)=>b.conf-a.conf).slice(0,6);
  const tracks=this.tracks.filter(t=>t.claimed||this.frame-t.last<=3);
  // Small bipartite assignment: maximise matched identities, then minimise distance.
  // Distinct neighbouring darts may be observed in the same frame and get distinct IDs.
  const memo=new Map();
  const solve=(i,used)=>{if(i===tracks.length)return {n:0,cost:0,pairs:[]};const key=i+':'+used;if(memo.has(key))return memo.get(key);
   let best=solve(i+1,used),t=tracks[i];for(let j=0;j<obs.length;j++){if(used&(1<<j))continue;let p=obs[j],d=Math.hypot(t.u-p.u,t.v-p.v);if(d>(t.claimed?10:7))continue;
    const sub=solve(i+1,used|(1<<j)),candidate={n:sub.n+1,cost:sub.cost+d+(t.claimed?0:1.5),pairs:[[i,j],...sub.pairs]};if(candidate.n>best.n||(candidate.n===best.n&&candidate.cost<best.cost))best=candidate;
   }memo.set(key,best);return best;
  };const best=solve(0,0);
  const used=new Set();for(const [i,j] of best.pairs){let t=tracks[i],p=obs[j];used.add(j);if(!t.claimed){t.streak=t.last===this.frame-1?t.streak+1:1;t.labels=t.streak===1?[p.label]:[...t.labels,p.label].slice(-5);t.samples=t.streak===1?[p]:[...t.samples,p].slice(-5);}t.last=this.frame;Object.assign(t,{u:p.u,v:p.v,x:p.x,y:p.y,conf:p.conf,label:p.label});}
  for(let j=0;j<obs.length;j++)if(!used.has(j)){const p=obs[j];tracks.push({...p,id:this.next++,last:this.frame,streak:1,labels:[p.label],samples:[p],claimed:false});}
  this.tracks=tracks;
  return tracks.filter(t=>!t.claimed&&t.last===this.frame&&t.streak>=2&&t.conf>=.30).map(t=>{
   const last=t.labels.slice(-3),consistent=last.filter(l=>l===t.label).length===last.length;
   if(!consistent)return null;
   const samples=t.samples.filter(p=>p.label===t.label),med=k=>samples.map(p=>p[k]).sort((a,b)=>a-b)[Math.floor(samples.length/2)];
   return {...t,u:med('u'),v:med('v'),x:med('x'),y:med('y')};
  }).filter(Boolean).sort((a,b)=>a.id-b.id);
 }
 claim(id){const t=this.tracks.find(t=>t.id===id);if(t)t.claimed=true;}
}
root.DartAITipTracker=TipTracker;if(typeof module!=='undefined')module.exports=TipTracker;
})(typeof globalThis!=='undefined'?globalThis:this);
