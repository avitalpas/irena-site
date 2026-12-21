import operational from './_operational.cjs';
const origins=["https://irenapasternak.com", "https://www.irenapasternak.com", "https://irena-site.pages.dev"];
export async function onRequest(context){
 const origin=new URL(context.request.url).origin;if(!origins.includes(origin))return context.next();
 const report=status=>{const pending=operational.reportIncident({origin,area:'forms',status});if(context.waitUntil)context.waitUntil(pending);return pending;};
 try{const response=await context.next();if(response.status>=500)report(response.status);return response;}catch(error){if(!error.status||error.status>=500)report(Number(error.status)||500);throw error;}
}
