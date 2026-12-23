import { describe, test, expect } from "bun:test";
import { extractFacts, compareFacts, heroInHtml } from "../scripts/smoke-check.mjs";
const data={snapshot:{asOf:"23 December 2026",odds:{asOf:"23 December 2026",coventry:"10/11"},heroVerdict:"x",table:Array.from({length:20},(_,i)=>({team:i===14?"Coventry City":"T"+i,pos:i+1,points:i===14?16:20,played:16}))}};
describe("smoke-check",()=>{
 test("extract",()=>{const f=extractFacts(data);expect(f.pos).toBe(15);expect(f.points).toBe(16);expect(f.teams).toBe(20);});
 test("match",()=>expect(compareFacts(extractFacts(data),extractFacts(data))).toEqual([]));
 test("mismatch detected",()=>{const live=extractFacts(data);live.points=13;live.asOf="22 December 2026";const d=compareFacts(extractFacts(data),live);expect(d.length).toBe(2);});
 test("hero",()=>{expect(heroInHtml("Coventry City Survival Tracker 15th",extractFacts(data))).toEqual([]);expect(heroInHtml("nope",extractFacts(data)).length).toBe(2);});
});
