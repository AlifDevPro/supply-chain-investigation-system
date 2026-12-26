import "server-only";
import { z } from "zod";
import { currentMember, getRuntime } from "@/lib/runtime";
import { canManageOrganization } from "@/lib/auth/roles";
import { bookSchema, defaults, initial, policySchema, visible, type Stats } from "./content";

const schema = z.strictObject({
  draft:bookSchema, published:bookSchema.nullable(), policy:policySchema, version:z.number().int().nonnegative()
});
const empty = {revision:0, draft:initial, published:null, policy:defaults, version:0};
type State=z.infer<typeof schema> & {revision:number};
// Next compiles pages, API routes and actions separately in development.
const shared=globalThis as typeof globalThis & {docsMemory?:Map<string,State>};
const memory=shared.docsMemory ??=new Map<string,State>();
const tenant=()=>process.env.DOCS_TENANT_ID?.trim();

export async function editor(){
  const user=await currentMember();
  return user && canManageOrganization(user.role) && (!tenant() || tenant()===user.tenantId) ? user : null;
}

export async function readDocs(id:string):Promise<State>{
  const {sql,mode}=await getRuntime();
  if(mode==="memory") return memory.get(id) ?? empty;
  const row=(await sql!.query("select revision,document from docs_publications where tenant_id=$1",[id]))[0];
  return row ? {...schema.parse(row.document),revision:Number(row.revision)} : empty;
}

export async function writeDocs(expected:number, operation:"draft"|"publish"|"visibility", input:unknown){
  const user=await editor();
  if(!user) throw Error("Forbidden");
  const id=user.tenantId;
  if(operation==="visibility" && id!==tenant()) throw Error("No publishing organization");
  const {sql,mode}=await getRuntime();
  const current=await readDocs(id);
  if(expected!==current.revision) return null;
  const {revision,...doc}=current;
  if(operation==="visibility"){
    doc.policy=policySchema.parse(input);
    if(doc.policy.enabled && !doc.published) throw Error("Publish first");
  } else {
    doc.draft=bookSchema.parse(input);
    if(operation==="publish"){
      doc.published=doc.draft;
      doc.version++;
    }
  }
  if(mode==="memory"){
    if((memory.get(id)?.revision ?? 0)!==revision) return null;
    memory.set(id,{...doc,revision:revision+1});
  } else {
    const params=[id,JSON.stringify(doc),user.userId];
    const rows=revision===0
      ? await sql!.query("insert into docs_publications(tenant_id,document,updated_by,revision) values($1,$2::text::jsonb,$3,1) on conflict do nothing returning revision",params)
      : await sql!.query("update docs_publications set document=$2::text::jsonb,updated_by=$3,revision=revision+1,updated_at=now() where tenant_id=$1 and revision=$4 returning revision",[...params,revision]);
    if(!rows.length) return null;
  }
  return revision+1;
}

export async function publicDocs(){
  const id=tenant();
  if(!id) return {book:initial,version:1,ttl:24*60*60*1000,stats:null};
  const state=await readDocs(id);
  if(!state.published || !visible(state.policy)) return null;
  const stats=await counters().catch(()=>null);
  const ttl=Date.parse(state.policy.end)-Date.now();
  return ttl>0 ? {book:state.published,version:state.version,ttl,stats} : null;
}

async function counters():Promise<Stats>{
  const id=tenant()!;
  const app=await getRuntime();
  const row=app.sql ? (await app.sql.query(`select
    (select count(*) from users where tenant_id=$1 and disabled_at is null) as users,
    (select count(*) from signal_events where tenant_id=$1) as events,
    (select count(*) from cases where tenant_id=$1) as cases`,[id]))[0]! : null;
  return {
    users:row?Number(row.users):(await app.organizations.listMembers(id)).filter(m=>!m.disabledAt).length,
    events:row?Number(row.events):await app.repo.latestEventSequence(id),
    cases:row?Number(row.cases):(await app.investigations.listCases(id,{limit:500})).length,
    mode:app.mode,ai:app.ai.provider?.kind ?? "off",
  };
}
