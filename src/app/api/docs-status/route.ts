import {publicDocs} from "../../docs/store";
export const dynamic="force-dynamic";
export async function GET(){
  const headers={"Cache-Control":"private, no-store"};
  try{
    const page=await publicDocs();
    if(page){
      const {stats,version,ttl}=page;
      return Response.json({stats,version,ttl},{headers});
    }
  }catch {}
  return new Response(null,{status:403,headers});
}
