import {expect,it,vi} from "vitest";
import {createPgliteClient} from "@/test/pglite-client";
import {loadMigrationFiles,runMigrations} from "@/lib/db/migrate";
import {defaults,initial,visible,bookSchema} from "./content";
import {editor,readDocs,publicDocs,writeDocs} from "./store";

const auth=vi.hoisted(()=>({currentMember:vi.fn(),getRuntime:vi.fn()}));
vi.mock("@/lib/runtime",()=>auth);
it("includes the whole last day and fails closed",()=>{
  const policy={...defaults,enabled:true};
  expect(visible(defaults,Date.parse(defaults.start))).toBe(false);
  expect(visible(policy,Date.parse(defaults.start)-1)).toBe(false);
  expect(visible(policy,Date.parse(defaults.start))).toBe(true);
  expect(visible(policy,Date.parse(defaults.end)-1)).toBe(true);
  expect(visible(policy,Date.parse(defaults.end))).toBe(false);
});
it("rejects duplicate chapters and external image tracking",()=>{
  expect(bookSchema.safeParse({...initial,sections:initial.sections.map(()=>initial.sections[0])}).success).toBe(false);
  expect(bookSchema.safeParse({...initial,members:[{name:"Test",role:"QA",email:"test@example.org",photo:"https://example.org/image"}]}).success).toBe(false);
});
it("protects the studio, keeps drafts private, and checks revisions and revocation on Postgres",async()=>{
  const sql=await createPgliteClient();
  try{
    await runMigrations(sql,loadMigrationFiles("supabase/migrations"));
    await sql.query("insert into tenants (id,name) values ('factory','Sample')");
    vi.stubEnv("DOCS_TENANT_ID","factory");
    auth.getRuntime.mockResolvedValue({sql,mode:"database",ai:{provider:null}});
    const manager={tenantId:"factory",role:"manager",userId:"test"};
    for(const user of [null,{...manager,role:"reviewer"},{...manager,tenantId:"other"}]){
      auth.currentMember.mockResolvedValue(user);
      expect(await editor()).toBeNull();
      await expect(writeDocs(0,"publish",initial)).rejects.toThrow("Forbidden");
    }
    auth.currentMember.mockResolvedValue(manager);
    const window={enabled:true,start:"2001-01-01T00:00:00Z",end:"2090-01-01T00:00:00Z"};
    await expect(writeDocs(0,"visibility",window)).rejects.toThrow("Publish first");
    expect(await writeDocs(0,"publish",initial)).toBe(1);
    expect(await publicDocs()).toBeNull();
    expect(await writeDocs(1,"visibility",window)).toBe(2);
    expect(await writeDocs(2,"draft",{...initial,team:"hidden"})).toBe(3);
    expect(await writeDocs(2,"publish",initial)).toBeNull();
    expect((await readDocs("factory")).draft.team).toBe("hidden");
    expect(await publicDocs()).toMatchObject({book:{team:""},stats:{users:0,events:0,cases:0}});
    expect(await writeDocs(3,"visibility",defaults)).toBe(4);
    expect(await publicDocs()).toBeNull();
  } finally {vi.unstubAllEnvs();await sql.close();}
});
