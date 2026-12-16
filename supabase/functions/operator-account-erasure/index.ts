import { createClient } from "npm:@supabase/supabase-js@2.49.8";
const allowed=new Set(["https://ennstal-connect.com","https://www.ennstal-connect.com"]);
const phrase="KONTO ENDGÜLTIG LÖSCHEN";
Deno.serve(async (req:Request)=>{
  const origin=req.headers.get("origin")||"";
  const headers={"Content-Type":"application/json","Access-Control-Allow-Origin":allowed.has(origin)?origin:"https://ennstal-connect.com","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
  const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&!allowed.has(origin))return reply({error:"Nicht erlaubte Herkunft."},403);
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return reply({error:"Nur POST erlaubt."},405);
  try{
    const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if(!token)return reply({error:"Bitte erneut anmelden."},401);
    const service=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:{user},error:authError}=await service.auth.getUser(token);
    if(authError||!user)return reply({error:"Bitte erneut anmelden."},401);
    const body=await req.json();
    if(!["preview","erase"].includes(body.action)||typeof body.targetId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.targetId))return reply({error:"Ungültige Anfrage."},400);
    if(body.action==="erase"&&(body.verifiedRequest!==true||body.confirmation!==phrase))return reply({error:"Sicherheitsbestätigung fehlt."},400);
    const params={p_actor:user.id,p_target:body.targetId};
    const {data:plan,error:planError}=await service.rpc("ec_operator_erasure_plan",params);
    if(planError||!plan)return reply({error:planError?.message||"Prüfung fehlgeschlagen."},403);
    if(body.action==="preview")return reply({eligible:plan.eligible,blockers:plan.blockers,fileCount:plan.files.length});
    if(!plan.eligible)return reply({error:"Löschung gesperrt: "+plan.blockers.join(" ")},409);
    const grouped=new Map<string,string[]>();
    for(const file of plan.files)grouped.set(file.bucket,[...(grouped.get(file.bucket)||[]),file.path]);
    for(const [bucket,paths] of grouped){
      for(let i=0;i<paths.length;i+=100){
        const {error}=await service.storage.from(bucket).remove(paths.slice(i,i+100));
        if(error)return reply({error:"Dateibereinigung nicht vollständig. Bitte erneut prüfen; das Konto wurde nicht gelöscht."},409);
      }
    }
    const {data,error}=await service.rpc("ec_operator_erase_account",{...params,p_confirmation:phrase});
    if(error||data?.completed!==true)return reply({error:"Kontolöschung nicht vollständig bestätigt. Dateien können bereits entfernt sein. Bitte erneut prüfen."},409);
    return reply({completed:true});
  }catch{return reply({error:"Vorgang fehlgeschlagen. Keine vollständige Löschung bestätigt."},500);}
});
