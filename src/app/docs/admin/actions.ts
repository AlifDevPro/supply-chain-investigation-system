"use server";
import {writeDocs} from "../store";
import { z } from "zod";

export async function save(revision:number,operation:"draft"|"publish"|"visibility",input:unknown){
  try {
    return await writeDocs(z.number().int().nonnegative().parse(revision),z.enum(["draft","publish","visibility"]).parse(operation),input);
  } catch {return -1;}
}
