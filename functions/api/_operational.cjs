'use strict';
// Payload is a fixed operational classification. Never inspect bodies, cookies,
// authorization, URLs with customer codes, exception messages or stack traces.
const failures=new Map();
const ENDPOINT='https://avitalik-portal-alerts.avitalhp.workers.dev/report';
async function reportIncident({origin,area='backend',status=500,assessment={}},fetcher=globalThis.fetch){
 if(!Number.isInteger(status)||status<500||status>599)return;
 const safe={};if(['record','actionable'].includes(assessment.notification))safe.notification=assessment.notification;if(assessment.activity==='server')safe.activity='server';for(const k of ['failures','duration'])if(Number.isInteger(assessment[k])&&assessment[k]>=0&&assessment[k]<=86400)safe[k]=assessment[k];if(assessment.recovered===true)safe.recovered=true;
 try{await fetcher(ENDPOINT,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({kind:'server',area,status,...safe}),signal:AbortSignal.timeout(2500)});}catch{}
}
function observeNode(handler,{origin,area='backend',enabled=()=>process.env.VERCEL_ENV==='production',report=reportIncident,log=record=>console.info(JSON.stringify(record))}={}){
 const observed=async function(req,res){
  if(!enabled())return handler(req,res);
  let traceId='';try{const value=req.headers?.['x-portal-trace'];if(typeof value==='string'&&/^tr-[a-f0-9]{32}$/.test(value))traceId=value;}catch{}
  const started=Date.now();let tracedEnd=false;
  const trace=(phase,status)=>{if(!traceId)return;try{log({service:'portal-request',traceId,phase,...(Number.isInteger(status)?{status}:{}),...(phase==='end'?{elapsedMs:Math.max(0,Date.now()-started)}:{})});}catch{}};
  const finishTrace=status=>{if(!tracedEnd){tracedEnd=true;trace('end',status);}};
  trace('start');
  const end=res.end;let pending=null;
  const source=typeof origin==='function'?origin(req):origin;
  const region=typeof area==='function'?area(req):area;
  const failureKey=source+':'+region;
  const assessment=()=>{const now=Date.now(),prior=failures.get(failureKey),row=prior&&now-prior.last<900000?prior:{first:now,count:0};row.last=now;row.count++;row.status=res.statusCode>=500?res.statusCode:500;failures.delete(failureKey);failures.set(failureKey,row);if(failures.size>64)failures.delete(failures.keys().next().value);const duration=Math.min(86400,Math.floor((now-row.first)/1000));return {activity:'server',notification:row.count>=3&&duration>=300?'actionable':'record',failures:Math.min(86400,row.count),duration};};
  res.end=function(...args){
   finishTrace(res.statusCode);
   if(res.statusCode>=500&&!pending){
    pending=Promise.resolve().then(()=>report({origin:source,area:region,status:res.statusCode,assessment:assessment()})).catch(()=>{}).then(()=>end.apply(res,args));
    return res;
   }
   if(res.statusCode>=200&&res.statusCode<400&&failures.has(failureKey)){const previous=failures.get(failureKey);failures.delete(failureKey);void Promise.resolve(report({origin:source,area:region,status:previous.status,assessment:{notification:'record',recovered:true}})).catch(()=>{});}
   return end.apply(this,args);
  };
  try{const result=await handler(req,res);if(pending)await pending;return result;}
  catch(error){finishTrace(Number(error.status||error.statusCode)||500);if(pending)await pending;else{const status=Number(error.status||error.statusCode)||500;if(status>=500)await Promise.resolve(report({origin:source,area:region,status,assessment:assessment()})).catch(()=>{});}throw error;}
  finally{res.end=end;}
 };
 return Object.assign(observed,handler);
}
module.exports={reportIncident,observeNode};
