/* V0.23: one new score per independently observed board change.
   AI model predicts tips only; changed pixels are corroboration, not location. */
'use strict';
const aiTracker=new DartAITipTracker();
let aiGeneration=0,aiMotionEpoch=0,aiBusy=false,aiLastRequest=0,aiEmptySetup=0,aiSetupAt=0,aiEmptyRun=0,aiEmptySince=0,aiLastTips=[],aiLastMs=0,aiFailAt=0,aiLastFrameTime=-1,aiSetupMessage='',aiStatic=[],aiConfirmEmpty=false,aiQuiet=0,aiGate=false,aiPendingSince=0,aiRef=null;
function aiReset(){aiGeneration++;aiMotionEpoch++;aiTracker.reset();aiEmptySetup=aiSetupAt=aiEmptyRun=aiEmptySince=0;aiLastTips=[];aiLastFrameTime=-1;aiGate=false;aiQuiet=aiPendingSince=0;aiRef=null;aiSetupMessage='';}
function aiInterrupt(){aiMotionEpoch++;aiTracker.interrupt();aiEmptySetup=aiSetupAt=aiEmptyRun=aiEmptySince=0;aiQuiet=0;}
async function aiCheckReady(){await DartBrowserModel.ready(msg=>{guide(msg,'Eerste keer wordt het model geladen. Beelden blijven lokaal.');hint(msg);});}
function aiSetupReset(){aiStatic=[];aiConfirmEmpty=false;const b=$('aiEmptyConfirm');if(b)b.hidden=true;}
// Corroboration in a small image-plane neighbourhood of the predicted tip.
// This never moves the model's coordinates, unlike the former barrel algorithm.
function localEvidence(f,ref,x,y){const o=exposure(f,ref);let count=0,total=0;const r=Math.max(9,Math.round(Math.min(W,HH)*.022));for(let yy=Math.max(0,Math.round(y-r));yy<=Math.min(HH-1,Math.round(y+r));yy++)for(let xx=Math.max(0,Math.round(x-r));xx<=Math.min(W-1,Math.round(x+r));xx++){if((xx-x)**2+(yy-y)**2>r*r)continue;let j=(yy*W+xx)*3;total++;if(Math.max(...[0,1,2].map(k=>Math.abs(f[j+k]-ref[j+k]-o[k])))>=24)count++;}return {count,total};}
function aiSubmit(f,phase){
 const now=Date.now(),vt=$('video').currentTime;if(aiBusy||now-aiLastRequest<300||vt===aiLastFrameTime)return;
 aiBusy=true;aiLastRequest=now;aiLastFrameTime=vt;
 const generation=aiGeneration,motion=aiMotionEpoch,epoch=cameraEpoch,turn=s?.turn,shot=s?.darts.length,ref=H,w=W,h=HH;
 const valid=()=>generation===aiGeneration&&motion===aiMotionEpoch&&epoch===cameraEpoch&&stream&&ref===H&&!editDraft&&!lensBusy&&!emergency&&!recovery&&turn===s?.turn&&shot===s?.darts.length;
 (async()=>{const data=await DartBrowserModel.infer(f,w,h);if(!valid()||data.width!==W||data.height!==HH)return;aiLastMs=data.ms;
 const detections=data.tips.map(p=>{const [u,v]=project(ref,p.x,p.y);return {...p,u,v,label:classify(u,v).label};}).filter(p=>Number.isFinite(p.u)&&Number.isFinite(p.v)&&Math.hypot(p.u,p.v)<=225);
 aiLastTips=detections;aiSetupMessage='';
 if(phase==='setup'){if(!baselinePending)return;const seen=detections.filter(p=>p.conf>=.40);if(seen.length&&!aiConfirmEmpty){aiEmptySetup=0;aiSetupAt=0;aiSetupMessage='AI ziet '+seen.length+' mogelijk(e) punt(en). Is het bord echt leeg?';$('aiEmptyConfirm').hidden=false;return;}
 if(aiConfirmEmpty)for(const p of seen)if(!aiStatic.some(q=>Math.hypot(p.u-q.u,p.v-q.v)<5))aiStatic.push(p);
 aiEmptySetup++;aiSetupAt=Date.now();$('aiEmptyConfirm').hidden=true;return;}
 if(!cameraArmed||!gameStarted||isBot()||locked||s.match||!$('auto').checked||tapMode)return;aiProcess(f,detections,data);
 })().catch(e=>{if(valid()){aiEmptySetup=aiSetupAt=aiEmptyRun=0;aiTracker.interrupt();aiSetupMessage='AI-fout: '+e.message;hint(aiSetupMessage+' · score blijft bewaard');if(Date.now()-aiFailAt>3000){eventLog('ai-error',{message:e.message});aiFailAt=Date.now();}}}).finally(()=>{aiBusy=false;});
}
function aiSetupGate(f,moving){const limit=Math.max(75,mask.length*.012);if(moving>limit){aiInterrupt();return false;}aiSubmit(f,'setup');return aiEmptySetup>=2&&Date.now()-aiSetupAt<15000;}
function aiProcess(f,detections,data){
 const th=+$('sensitivity').value,min=Math.max(12,mask.length*.000085),e=diff(f,emptyRef,th).count;
 const visible=detections.filter(p=>p.conf>=.35&&localEvidence(f,emptyRef,p.x,p.y).count>=6);
 const waiting=manualTurnPending||s.done||s.won||needsEmpty;
 const before=aiRef||stableRef||emptyRef,delta=diff(f,before,th,true),novel=delta.count;
 // Never credit a point that was already present on the confirmed empty board,
 // unless independent local change now supports a real new dart at that point.
 const eligible=visible.filter(p=>{if(!aiGate||p.conf<.48||Math.hypot(p.u,p.v)>170)return false;const ev=localEvidence(f,before,p.x,p.y);p.evidence=ev.count;const staticPoint=aiStatic.some(q=>Math.hypot(p.u-q.u,p.v-q.v)<5);return ev.count>=Math.max(staticPoint?18:8,Math.round(ev.total*.018));});
 const tracked=aiTracker.update(eligible);
 if(!waiting&&!guardPending&&aiGate&&novel>=Math.max(35,mask.length*.00018)){
 const good=tracked.filter(p=>!marks.some(q=>Math.hypot(p.u-q.u,p.v-q.v)<3.5)&&p.streak>=3&&p.conf>=.48&&classify(p.u,p.v).n!==0).sort((a,b)=>b.conf-a.conf);
 // At most one score for one physical change. Ambiguous new points stay pending.
 if(good.length&&(!good[1]||good[0].conf-good[1].conf>=.12)){
 const p=good[0],d=classify(p.u,p.v),edge=boundaryDistance(p.u,p.v);if(edge>=1.8||p.streak>=4){
 rememberDart(f,before,delta.arr,p,'normal');aiTracker.claim(p.id);hadBoardDarts=true;accepted++;lastEvent=d.label+' (AI '+Math.round(p.conf*100)+'%)';marks.push({x:p.x,y:p.y,u:p.u,v:p.v,label:d.label,confidence:p.conf});eventLog('ai-tip',{x:p.x,y:p.y,u:p.u,v:p.v,label:d.label,confidence:p.conf,frames:p.streak,inferenceMs:data.ms,wireDistance:edge,evidence:p.evidence,novel});
 if($('exportImages').checked){try{diagnosticThrows.push({label:d.label,x:p.x,y:p.y,confidence:p.conf,previous:diagnosticImage(before),current:diagnosticImage(f),empty:diagnosticImage(emptyRef)});if(diagnosticThrows.length>6)diagnosticThrows.shift();}catch(e){eventLog('diagnostic-image-error',{message:String(e)});}}
 stableRef=f.slice();aiRef=stableRef;aiGate=false;aiQuiet=0;aiTracker.reset();overlayDraw();record(d,'camera');hint('Dart '+s.darts.length+'/3: '+d.label+' · AI '+Math.round(p.conf*100)+'%');return;
 }}
 if(Date.now()-aiPendingSince>2200)hint('Nieuwe worp gezien · AI zoekt betrouwbaar inslagpunt');
 }
 // Empty-board confirmation uses independently measured image difference. A
 // static false positive must not keep the match stuck on removal.
 const wantsClear=hadBoardDarts||manualTurnPending||needsEmpty;
 if(wantsClear){const nearEmpty=e<=Math.max(18,mask.length*.00085);const check=removalCheck(f,th,min);const clear=nearEmpty||(!visible.length&&(check.clear||(postEditCheck||manualTurnPending?correctedBoardClear(f,min).clear:false)));
 if(clear){if(!aiEmptyRun)aiEmptySince=Date.now();aiEmptyRun++;if(aiEmptyRun>=2&&Date.now()-aiEmptySince>=500){if(manualTurnPending&&!hadBoardDarts)hadBoardDarts=true;confirmEmpty(f);return;}hint('Leeg bord bevestigen…');}else{aiEmptyRun=aiEmptySince=0;}}
 else if(!s.darts.length&&!aiGate)hint('GO! Wacht op dart.');
 if(waiting&&wantsClear&&!aiEmptyRun)hint('Beurt klaar · haal alle darts uit het bord');
 debug(0,e,novel,'Dartscribe: '+visible.length+' punt(en) · '+data.ms+' ms · '+detections.map(p=>p.label+' '+Math.round(p.conf*100)+'%').join(' / ')+(aiGate?' · worp actief':''));
}
function aiTick(f,moving){const limit=Math.max(45,mask.length*.005);
 if(moving>limit){stableCount=0;aiInterrupt();debug(moving,'–','–','Beweging · AI wacht op stilstaand beeld');return;}
 if(++stableCount<3)return;
 if(!gameStarted||!cameraArmed||s.match||isBot()||locked||!$('auto').checked||tapMode)return;
 if(guardPending||(!s.done&&!manualTurnPending&&!needsEmpty)){if(checkAlignment(f)){aiInterrupt();return;}}else if(checkRemovalGeometry(f)){aiInterrupt();return;}
 if(!aiRef)aiRef=stableRef||emptyRef;
 if(!s.done&&!manualTurnPending&&!needsEmpty){let d=diff(f,aiRef,+$('sensitivity').value).count;const threshold=Math.max(55,mask.length*.00030);if(!aiGate&&d>=threshold){if(++aiQuiet>=2){aiGate=true;aiPendingSince=Date.now();aiTracker.reset();eventLog('ai-throw-open',{newPixels:d});}}else if(d<threshold){aiQuiet=0;if(aiGate){aiGate=false;aiTracker.reset();}}}
 aiSubmit(f,'play');
}
