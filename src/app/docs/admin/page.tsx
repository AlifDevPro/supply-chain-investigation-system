import {notFound} from "next/navigation";
import {editor,readDocs} from "../store";
import Editor from "./editor";
import "../docs.css";

export default async function Page(){
  const user=await editor();
  if(!user) notFound();
  const {draft,policy,revision,version}=await readDocs(user.tenantId);
  return <Editor configured={Boolean(process.env.DOCS_TENANT_ID?.trim())} initial={draft} policy={policy} revision={revision} version={version}/>;
}
