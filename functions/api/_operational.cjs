'use strict';
// Payload is a fixed operational classification. Never inspect bodies, cookies,
// authorization, URLs with customer codes, exception messages or stack traces.
const ENDPOINT='https://avitalik-portal-alerts.avitalhp.workers.dev/report';
async function reportIncident({origin,area='backend',status=500},fetcher=globalThis.fetch){
 if(!Number.isInteger(status)||status<500||status>599)return;
 try{await fetcher(ENDPOINT,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({kind:'server',area,status}),signal:AbortSignal.timeout(2500)});}catch{}
}
function observeNode(handler,{origin,area='backend',enabled=()=>process.env.VERCEL_ENV==='production',report=reportIncident}={}){
 const observed=async function(req,res){
  if(!enabled())return handler(req,res);
  const end=res.end;let pending=null;
  const source=typeof origin==='function'?origin(req):origin;
  const region=typeof area==='function'?area(req):area;
  res.end=function(...args){
   if(res.statusCode>=500&&!pending){
    pending=Promise.resolve().then(()=>report({origin:source,area:region,status:res.statusCode})).catch(()=>{}).then(()=>end.apply(res,args));
    return res;
   }
   return end.apply(this,args);
  };
  try{const result=await handler(req,res);if(pending)await pending;return result;}
  catch(error){if(pending)await pending;else{const status=Number(error.status||error.statusCode)||500;if(status>=500)await Promise.resolve(report({origin:source,area:region,status})).catch(()=>{});}throw error;}
  finally{res.end=end;}
 };
 return Object.assign(observed,handler);
}
module.exports={reportIncident,observeNode};
