"use client";
import {useEffect,useState} from "react";
import {ArrowDown,ArrowRight,FileSearch,Layers,Shirt,Truck,Menu,Share2,Printer,Download} from "lucide-react";
import {initial,chapters,type Book,type Stats} from "./content";

const manifest: {available:string[];endpoints:string[]}=JSON.parse(process.env.NEXT_PUBLIC_DOCS_MANIFEST ?? '{"available":[],"endpoints":[]}');
function Demo(){
  const [stock,setStock]=useState(500);
  return <div className="scene">
    <div className="line"><Truck/>Report · 4 days late</div>
    <div className="meter"><div style={{width:stock/60+"%"}}/></div>
    <label>Usable fabric · {stock.toLocaleString("en-US")} m
      <input type="range" min="0" max="6000" step="100" value={stock} onChange={e=>setStock(+e.target.value)}/>
    </label>
    <strong aria-live="polite">{(6000-stock).toLocaleString("en-US")} m</strong>
    <p>Potential gap against 6,000 m required</p>
    <p>{stock===6000?"Confirm release before cutting.":"Check a split delivery and confirm the balance with planning."}</p>
  </div>;
}
function Diagram({labels}:{labels:string[]}){
  return <div className="pathway">{labels.map((name,i)=><div key={i}>
    <svg width="80" height="64" viewBox="0 0 80 64" aria-hidden="true">
      {[2,1,0].map(layer=><path key={layer} d="M6 20 40 4 74 20 40 36Z" transform={`translate(0 ${layer*10})`} fill={layer?"#edeaff":"#fff"} stroke="#6749c8" strokeWidth="1.4"/>)}
      <text x="40" y="24" textAnchor="middle" fontSize="12">{i+1}</text>
    </svg>{name}{i<labels.length-1 && <ArrowRight aria-hidden/>}
  </div>)}</div>;
}
const featureDetails:Record<string,string>={
  Investigations:"Linked signals, findings, uncertainty and impact",
  Evidence:"Source references and claim verification states",
  Review:"Information requests and human review decisions",
  "Live activity":"Persisted events and authenticated WebSocket updates",
  "Ask AI":"Organization-scoped questions with a read-only tool set",
  Reports:"Stored event and outcome metrics",
  Graph:"Derived supplier, material, order and shipment links",
  Integrations:"OAuth connection management for Gmail and Zoho Inventory",
};
function Architecture(){
  const layers=[
    {title:"People & interfaces",items:["Next.js pages","Signed browser sessions","Organization API keys","MCP clients"]},
    {title:"Routes & access",items:["Signal ingestion","Assistant & notifications","OAuth callbacks","WebSocket activity"]},
    {title:"Domain services",items:["Validate · normalize · deduplicate","Triage · retrieve · calculate","AI adapters · review · approve","Audit · reports · graph"]},
    {title:"Tenant data",items:["PostgreSQL repositories","Signals · cases · evidence","Events · decisions · outcomes","Versioned SQL migrations"]},
  ];
  return <div className="architecture">
    {layers.map((layer,i)=><article className="arch-layer" key={layer.title}>
      <div className="arch-title"><span>{String(i+1).padStart(2,"0")}</span><h3>{layer.title}</h3></div>
      <div className="arch-items">{layer.items.map(item=><span key={item}>{item}</span>)}</div>
      {i<layers.length-1&&<ArrowDown className="arch-down" aria-hidden/>}
    </article>)}
    <p>Tenant scope and authorization apply across routes, services, repositories and live updates.</p>
  </div>;
}
function Team({book}:{book:Book}){
  return <><h3>{book.team}</h3><div className="tiles">{book.members.map((m,i)=><article key={i}>
    {m.photo ? <picture><img width="88" height="88" className="portrait" alt={m.name} src={m.photo}/></picture> :
      <span className="portrait">{m.name.split(" ").map(w=>w[0]).join("").slice(0,2)}</span>}
    <b>{m.name}</b><p>{m.role}</p><a href={"mailto:"+m.email}>{m.email}</a>
  </article>)}</div></>;
}
function Pulse({data}:{data:Stats|null}){
  return data ? <><div className="tiles">{Object.entries({Accounts:data.users,Events:data.events,Investigations:data.cases}).map(([label,n])=>
    <article key={label}><strong>{n.toLocaleString("en-US")}</strong>{label}</article>)}</div>
    <small>{data.mode==="memory"?"Development sample · up to 500 cases":"Organization totals · includes any test data"} · Refreshes every 15 seconds</small></> : <p>Metrics unavailable</p>;
}

export default function Story({book,version,stats,ttl,preview=false}:{book:Book;version:number;stats:Stats|null;ttl:number;preview?:boolean}){
  const [live,setLive]=useState(stats);
  const [closed,setClosed]=useState(false);
  const [query,search]=useState("");
  const [open,toggle]=useState(false);
  const [copied,copy]=useState("");
  const [deck,present]=useState(false);
  const [active,select]=useState("intro");
  useEffect(()=>{
    if(preview)return;
    let timer=setTimeout(()=>setClosed(true),Math.min(ttl,2147483647));
    const controller=new AbortController();
    async function refresh(){
      try{
        const response=await fetch("/api/docs-status",{cache:"no-store",signal:controller.signal});
        if(!response.ok){setClosed(true);return;}
        const state=await response.json();
        if(state.version!==version) {location.reload();return;}
        clearTimeout(timer);
        timer=setTimeout(()=>setClosed(true),Math.min(state.ttl,2147483647));
        setLive(state.stats);
      }catch{if(!controller.signal.aborted)setClosed(true);}
    }
    const interval=setInterval(refresh,15000);
    window.addEventListener("pageshow",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{clearTimeout(timer);clearInterval(interval);controller.abort();window.removeEventListener("pageshow",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[ttl,version,preview]);
  useEffect(()=>{
    if(typeof IntersectionObserver==="undefined")return;
    const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting)select(e.target.id);}),{rootMargin:"-15% 0px -60%"});
    document.querySelectorAll(".book section").forEach(e=>observer.observe(e));
    return ()=>observer.disconnect();
  },[book,deck]);
  if(closed)return <main className="book">Not Available</main>;
  const plugins:Record<string,React.ReactNode>={
    problem:<div className="tiles">{[["Supplier","4 days late"],["Warehouse","Stock on hold"],["Production","Cutting Friday"]].map(([a,b])=><article key={a}><small>Example · {a}</small><h3>{b}</h3></article>)}</div>,
    solution:<Diagram labels={["Read report","Check stock","Trace orders","Request review"]}/>,
    demo:<Demo/>,team:<Team book={book}/>,contributors:book.members.length>0 && <a href="#team">View team and contact details →</a>,
    traction:<Pulse data={live}/>,analytics:<Pulse data={live}/>,
    features:<div className="tiles">{manifest.available.map(name=><article key={name}><small className="feature-status"><i/>Available in this build</small><b>{name}</b><p>{featureDetails[name] ?? "Application workspace route"}</p></article>)}
      <article><small>Upcoming</small>Production demand sync</article><article><small>Planned</small>Supplier benchmarking</article></div>,
    architecture:<Architecture/>,flow:<Diagram labels={book.flow}/>,
    overview:<div className="tiles">{[["Buyer","Which promise changed?"],["Planner","Which line is at risk?"],["Manager","What can we approve?"]].map(([role,question])=><article key={role}><small>{role}</small><h3>{question}</h3></article>)}</div>,
    history:<a href="#intro">Back to the opening slide ↑</a>,
    stack:<Diagram labels={["React","Next.js","Node.js","PostgreSQL"]}/>,
    security:<Diagram labels={["Sign in","Check role","Check scope","Record decision"]}/>,
    data:<Diagram labels={["Gmail & Zoho","Normalize","Evidence","Case history"]}/>,
    api:<div>{manifest.endpoints.map(path=><p className="route" key={path}>{path}</p>)}
      <details><summary>Example request · POST /api/signals</summary>
        <pre>{JSON.stringify({sourceType:"supplier_email",sourceSystem:"Mailbox",sourceRecordId:"sample-1",label:"PO-77410 delayed four days",references:{purchaseOrder:"PO-77410"}},null,2)}</pre>
        <p>Use Content-Type application/json and Authorization Bearer with your ingest key. Limit 16 KiB. New submissions return 201. Duplicates return 200.</p>
      </details></div>,
    ai:<h3>Configured provider · {live?.ai ?? "Unavailable"}</h3>,
    roadmap:<div className="tiles">{book.sections.find(s=>s.id==="roadmap")?.body.split("\n").map((item,i)=><article key={i}>{item}</article>)}</div>
  };
  const label=(id:string)=>chapters.find(c=>c[0]===id)?.[1];
  const pitchIds=chapters.slice(0,12).map(([id])=>String(id));
  const sections=book.sections.filter(s=>!deck||pitchIds.includes(s.id));
  const matches=sections.filter(s=>book.members.length || !["team","contributors"].includes(s.id) || s.body).filter(s=>[s.title,s.body,label(s.id),...(s.id==="api"?manifest.endpoints:[]),...(s.id==="features"?manifest.available:[]),...(s.id==="team"?book.members.map(m=>m.name+" "+m.role+" "+m.email):[])].join(" ").toLowerCase().includes(query.toLowerCase()));
  return <main className="book">
    <header>
      <button aria-label="Chapters" aria-expanded={open} className="mobile" onClick={()=>toggle(!open)}><Menu/></button>
      <a href="#intro" className="line"><Layers/> Investigation</a>
      <span>{preview?"Preview":"Docs · v"+version}</span>
      <button aria-label="Copy link" onClick={async()=>{try{await navigator.clipboard.writeText(location.href);copy("Copied");}catch{copy("Copy the address bar");}}}><Share2/>{copied}</button>
      <button aria-label="Download Markdown" onClick={()=>{
        const text=Array.from(document.querySelectorAll<HTMLElement>(".book section")).map(section=>{
          const lines=section.innerText.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").split("\n");
          const heading=section.querySelector("h1,h2")?.textContent ?? "";
          return ["## "+heading.replaceAll("<","&lt;"), ...lines.filter(l=>l && l!==heading)].join("\n\n");
        }).join("\n\n");
        const a=document.createElement("a");
        a.download="investigation.md";a.href=URL.createObjectURL(new Blob([text],{type:"text/markdown"}));a.click();URL.revokeObjectURL(a.href);
      }}><Download/><span>Markdown</span></button>
      <button aria-label="Print or save PDF" onClick={()=>window.print()}><Printer/><span>PDF</span></button>
    </header>
    <nav className={open?"opened":""}>
      <div className="switcher">{["Pitch","Full guide"].map((text,i)=><button key={text} aria-pressed={deck===(i===0)}
        onClick={()=>{present(i===0);toggle(false);search("");location.hash="intro";}}>{text}</button>)}</div>
      <input type="search" aria-label="Search documentation" placeholder="Search chapters" value={query} onChange={e=>search(e.target.value)}
        onKeyDown={e=>{if(e.key==="Enter"&&matches[0]){location.hash=matches[0].id;toggle(false);}}}/>
      {!matches.length && <p>No results</p>}
      {matches.map(s=><a key={s.id} href={"#"+s.id} onClick={()=>toggle(false)} aria-current={active===s.id?"location":undefined}>{label(s.id)}</a>)}
    </nav>
    <div className="pages">
      <section id="intro">
        <small>Supply chain investigation · Garment manufacturing</small>
        <h1>{book.headline===initial.headline?<>Will the fabric<br/>arrive <em>in time?</em></>:book.headline}</h1>
        <p>{book.intro}</p>
        <div className="hero-art">
          <div><Truck/><b>Supplier</b>Delay reported</div><ArrowRight/>
          <div><FileSearch/><b>Investigation</b>Stock checked</div><ArrowRight/>
          <div><Shirt/><b>Factory</b>Plan reviewed</div>
        </div>
        <div className="line"><a className="pill" href="#demo">Try the example <ArrowDown size={16}/></a><a href="#overview" onClick={()=>present(false)}>Technical guide →</a></div>
      </section>
      {sections.filter(s=>book.members.length || !["team","contributors"].includes(s.id) || s.body).map(s=><section key={s.id} id={s.id}>
        <small>{label(s.id)}</small><h2>{s.title}</h2>
        {s.body && s.id!=="roadmap" && <p>{s.body}</p>}
        {plugins[s.id]}
      </section>)}
    </div>
  </main>;
}
