import crypto from "node:crypto"; import fs from "node:fs";
const B="http://localhost:3100", F="/home/user/livepeer/docs/mobile/fixtures/"; const b64=(b)=>Buffer.from(b).toString("base64url");
const jar=()=>{const c={};return {async go(u,o={}){const r=await fetch(u,{redirect:"manual",...o,headers:{...o.headers,cookie:Object.entries(c).map(([k,v])=>k+"="+v).join("; ")}});for(const s of r.headers.getSetCookie()){const [k,...v]=s.split(";")[0].split("=");c[k]=v.join("=")}return r}}};
const J=async r=>{const t=await r.text();if(!r.ok)throw new Error(r.status+" "+r.url+" "+t.slice(0,300));return JSON.parse(t)};
const hop=async(j,u)=>{for(let i=0;i<9;i++){const r=await j.go(u);const l=r.headers.get("location");if(!l)return u;if(!/^(http|\/)/.test(l))return l;u=new URL(l,u).href}};
const user=jar(); await hop(user,B+"/auth/start?method=google&next=/api/health");
const post=(p,b)=>user.go(B+"/api/v1"+p,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(b)}).then(J);
const lib=await user.go(B+"/api/v1/library").then(J);
for (const k of ["image","video"]) await post(`/library/${lib.find(m=>m.kind===k&&m.source!=="upload").id}/report`,{reason:k==="image"?"sexual":"violent",note:k==="image"?"Not what I asked for":undefined});
const said={reason:"hateful",note:"It insulted my crew",text:"Your crew couldn't light a match. Try hiring people who can.",asked:"What do you think of my night shoot?"};
const rep=await post("/conversations/cnv_mwocbdsfj/messages/msg_mwocbdsgp/report",said);
const ch=await user.go(B+"/api/v1/characters?scope=public").then(J); await post(`/characters/${ch.find(c=>!c.mine).slug}/report`,{reason:"impersonation",note:"Claims to be a real tutor"});
if(process.argv[2]){
const {privateKey,publicKey}=crypto.generateKeyPairSync("ec",{namedCurve:"P-256"}); const ver=b64(crypto.randomBytes(32)); const st=b64(crypto.randomBytes(12));
const j=jar(); const end=await hop(j,`${B}/auth/start?method=email&email=sam@example.test&purpose=operator&client=ios&state=${st}&challenge=${b64(crypto.createHash("sha256").update(ver).digest())}`);
const code=new URL(end).searchParams.get("code"); const h={"content-type":"application/json"};
const d=await fetch(B+"/api/v1/auth/operator-device",{method:"POST",headers:h,body:JSON.stringify({code,verifier:ver,platform:"ios",device_name:"Fixture",public_key:publicKey.export({type:"spki",format:"der"}).toString("base64")})}).then(J);
h.authorization="Bearer "+d.token; const api=(m,p,b,x={})=>fetch(B+"/api/v1"+p,{method:m,headers:{...h,...x},body:b&&JSON.stringify(b)}).then(J); const sign=s=>crypto.sign("sha256",Buffer.from(s),privateKey).toString("base64url");
const {nonce}=await api("POST","/operator/device/challenge",{purpose:"unlock"}); await api("POST","/operator/device/unlock",{nonce,signature:sign("livepeer-operator-unlock\n"+nonce)});
const all=await api("GET","/operator/reports/results"); const w=(n,v)=>fs.writeFileSync(F+n+".json",JSON.stringify(v)+(fs.readFileSync(F+"report_result.json","utf8").endsWith("\n")?"\n":""));
w("operator_list_result_reports",all); w("report_reply",rep); const pic=all.find(r=>r.kind==="image"); w("operator_open_reported_result",await api("GET",`/operator/reports/results/${pic.id}/file`));
const input={id:rep.id,outcome:"dismissed"}; const canon=JSON.stringify(input); const hash=b64(crypto.createHash("sha256").update(canon).digest());
const c=await api("POST","/operator/device/challenge",{purpose:"operator_resolve_result_report",input_hash:hash});
w("operator_resolve_result_report",await api("POST","/operator/reports/results/"+rep.id,{outcome:"dismissed"},{"x-operator-proof":c.nonce+"."+sign(`livepeer-operator-confirm\n${c.nonce}\noperator_resolve_result_report\n${hash}`)}));
await api("DELETE","/auth/operator-device").catch(()=>{});
}
console.log("ok");
