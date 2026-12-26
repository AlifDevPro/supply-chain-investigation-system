"use client";
import {useState} from "react";
import {chapters,type Book,type Policy} from "../content";
import Story from "../story";
import {save} from "./actions";

async function portrait(file:File){
  if(!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size>5000000) throw Error();
  const bitmap=await createImageBitmap(file);
  const side=Math.min(bitmap.width,bitmap.height);
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=224;
  canvas.getContext("2d")!.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,224,224);
  bitmap.close();
  for(const quality of [0.82,0.7,0.5,0.35]){
    const data=canvas.toDataURL("image/jpeg",quality);
    if(data.length<=38000)return data;
  }
  throw Error("Portrait too large");
}

export default function Editor(props:{configured:boolean;initial:Book;policy:Policy;revision:number;version:number}){
  const [book,edit]=useState(props.initial);
  const [policy,schedule]=useState(props.policy);
  const [saved,remember]=useState(props.policy);
  const [revision,setRevision]=useState(props.revision);
  const [version,setVersion]=useState(props.version);
  const [busy,setBusy]=useState(false);
  const [message,report]=useState("");
  const [preview,show]=useState(false);
  const [selected,pick]=useState("problem");
  const [drag,grab]=useState("");

  const row=book.sections.find(s=>s.id===selected)!;
  function change(fields:Partial<typeof row>){
    edit({...book,sections:book.sections.map(s=>s.id===selected?{...s,...fields}:s)});
  }
  function move(from:string,to:number){
    const list=[...book.sections];
    const index=list.findIndex(x=>x.id===from);
    if(index<0||to<0||to>=list.length)return;
    list.splice(to,0,...list.splice(index,1));
    edit({...book,sections:list});
  }
  async function submit(op:"draft"|"publish"|"visibility",value:Book|Policy){
    setBusy(true);
    try{
      const result=await save(revision,op,value);
      if(result===null){report("A newer edit exists. Reload before saving.");return;}
      if(result<0){report("Save failed. Check access, dates, required fields, photos and member emails. Publish before enabling.");return;}
      setRevision(result);
      if(op==="publish")setVersion(version+1);
      if(op==="visibility"){schedule(value as Policy);remember(value as Policy);}
      report(op==="visibility"?"Access settings saved.":op==="publish"?"Published. The saved access schedule applies.":"Draft saved.");
    }catch{report("Save failed. Check the connection and reload.");}finally{setBusy(false);}
  }
  if(preview)return <><button className="backEdit" onClick={()=>show(false)}>Return to editing</button><Story book={book} ttl={0} version={version} stats={null} preview/></>;
  return <main className="studio">
    <h1>Documentation studio</h1>
    <p>Public edition {version || "unpublished"} · <a href="/docs">Open /docs ↗</a></p>
    {!props.configured && <p role="status">Preview and draft mode. The public guide is available. Set DOCS_TENANT_ID to your organization ID in Settings and restart the server to publish organization-specific edits.</p>}
    <p>Saved access · {saved.enabled?"Enabled":"Off"} · {saved.start.slice(0,16)} to {saved.end.slice(0,16)} UTC</p>
    <fieldset disabled={busy || !props.configured}>
      <legend>Public access · UTC · End exclusive</legend>
      {(["start","end"] as const).map(key=><label key={key}>{key==="start"?"Start":"End"}
        <input type="datetime-local" value={policy[key].slice(0,16)} onChange={e=>schedule({...policy,[key]:e.target.value?e.target.value+":00.000Z":""})}/>
      </label>)}
      <label>Duration in minutes from start<input type="number" min="1" max="525600" value={Math.max(0,(Date.parse(policy.end)-Date.parse(policy.start))/60000)||""}
        onChange={e=>{const n=Number(e.target.value);if(policy.start && Number.isInteger(n)&&n>=0&&n<=525600)schedule({...policy,end:new Date(Date.parse(policy.start)+n*60000).toISOString()});}}/></label>
      <button onClick={()=>submit("visibility",{...policy,enabled:true})}>Enable schedule</button>
      <button onClick={()=>submit("visibility",{enabled:true,start:new Date().toISOString(),end:new Date(Date.now()+3600000).toISOString()})}>Open now for 1 hour</button>
      <button onClick={()=>submit("visibility",{...saved,enabled:false})}>Turn off</button>
    </fieldset>
    <div className="controls"><button onClick={()=>{show(true);}}>Preview</button><button disabled={busy} onClick={()=>submit("draft",book)}>Save draft</button>
      <button disabled={busy || !props.configured} className="pill" onClick={()=>submit("publish",book)}>Publish edition {version+1}</button>
      <span role="status">{message}</span></div>
    <p>Publishing shares the team’s contact details, photos, provider type and organization totals during the enabled window. Include only consenting contributors.</p>
    <fieldset disabled={busy}>
      <legend>Opening slide</legend>
      <label>Title<input maxLength={80} value={book.headline} onChange={e=>edit({...book,headline:e.target.value})}/></label>
      <label>Introduction<input maxLength={300} value={book.intro} onChange={e=>edit({...book,intro:e.target.value})}/></label>
    </fieldset>
    <div className="desk"><aside>{book.sections.map((s,i)=><div key={s.id} draggable onDragStart={()=>grab(s.id)} onDragOver={e=>e.preventDefault()} onDrop={()=>move(drag,i)} onDragEnd={()=>grab("")}>
      <button aria-pressed={selected===s.id} onClick={()=>pick(s.id)}>{chapters.find(c=>c[0]===s.id)?.[1]}</button>
      <button aria-label={"Move up "+s.id} disabled={!i} onClick={()=>move(s.id,i-1)}>↑</button>
      <button aria-label={"Move down "+s.id} disabled={i===book.sections.length-1} onClick={()=>move(s.id,i+1)}>↓</button>
    </div>)}</aside>
    <fieldset disabled={busy} key={selected}>
      <legend>Edit chapter</legend>
      <TextField value={row.title} label="Headline" update={title=>change({title})}/>
      <TextField value={row.body} label="Chapter text" update={body=>change({body})}/>
      {(selected==="architecture"||selected==="flow")&&book[selected].map((text,i)=>{
        const key=selected as "architecture"|"flow";
        return <label key={i}>Step {i+1}<input value={text} onChange={e=>edit({...book,[key]:book[key].map((x,j)=>j===i?e.target.value:x)})}/></label>;
      })}
      {selected==="team"&&<>
        <label>Team name<input value={book.team} onChange={e=>edit({...book,team:e.target.value})}/></label>
        {book.members.map((m,i)=>{
          const update=(changes:Partial<typeof m>)=>edit({...book,members:book.members.map((x,j)=>i===j?{...x,...changes}:x)});
          return <article key={i}>
            {(["name","role","email"] as const).map(k=><label key={k}>{k}<input value={m[k]} onChange={e=>update({[k]:e.target.value})}/></label>)}
            <label>Portrait<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
              const file=e.target.files?.[0];
              if(!file)return;
              setBusy(true);
              try{update({photo:await portrait(file)});}catch{report("Select a JPEG, PNG or WebP under 5 MB.");}finally{setBusy(false);}
            }}/></label>
            <button onClick={()=>update({photo:""})}>Use initials</button>
            <button onClick={()=>edit({...book,members:book.members.filter((_,j)=>i!==j)})}>Remove member</button>
          </article>;
        })}
        <button disabled={book.members.length>=12} onClick={()=>edit({...book,members:[...book.members,{name:"",role:"",email:"",photo:""}]})}>Add member</button>
      </>}
    </fieldset></div>
  </main>;
}

// Keep React from moving the caret when an input updates the preview.
function TextField({value,label,update}:{value:string;label:string;update:(value:string)=>void}){
  const [original]=useState(value);
  const Tag=label==="Headline"?"h2":"p";
  return <Tag contentEditable="plaintext-only" suppressContentEditableWarning role="textbox"
    aria-label={label} onInput={e=>update(e.currentTarget.innerText)}>{original}</Tag>;
}
