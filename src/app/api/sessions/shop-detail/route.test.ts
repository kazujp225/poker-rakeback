import { beforeEach, describe, expect, test, vi } from "vitest"
import { NextRequest } from "next/server"

const { staff, sessionRead, tables, ledger } = vi.hoisted(() => ({ staff: vi.fn(), sessionRead: vi.fn(), tables: vi.fn(), ledger: vi.fn() }))
vi.mock("@/lib/auth/require-role", () => ({ requireShopStaff: staff }))
vi.mock("@/lib/db", () => ({ db: { session: { findFirst: sessionRead, findUnique: sessionRead }, pokerTable: { findMany: tables }, pointLedgerEntry: { findMany: ledger } } }))
import { GET } from "./route"
const request = (query="id=session-own") => new NextRequest(`http://localhost/api/sessions/shop-detail?${query}`)
const event = (eventType:string, occurredAt:string) => ({ id: eventType, eventType, occurredAt:new Date(occurredAt), tableId:"table-own", editedAt:null })
function session() {
  return {
    id:"session-own",roomId:"room-own",playerId:"player-own",status:"completed",startedAt:new Date("2026-09-01T00:00:00Z"),endedAt:new Date("2026-09-01T02:00:00Z"),updatedAt:new Date("2026-09-01T02:00:00Z"),totalPlayMinutes:80,totalBreakMinutes:40,
    player:{id:"player-own",screenName:"Own player",dateOfBirth:new Date("1990-01-01T00:00:00Z")},room:{name:"Own room"},currentTable:{name:"Own table"},events:[event("start","2026-09-01T00:00:00Z"),event("break","2026-09-01T01:00:00Z"),event("resume","2026-09-01T01:30:00Z"),event("end","2026-09-01T02:00:00Z")],
  }
}
beforeEach(()=>{vi.clearAllMocks();staff.mockResolvedValue({id:"staff-own",scopeId:"room-own"});sessionRead.mockResolvedValue(session());tables.mockResolvedValue([{id:"table-own",name:"Own table"}]);ledger.mockResolvedValue([])})

describe("shop session detail authorization and responses",()=>{
  test.each([401,403])("auth %s is preserved before processing input",async statusCode=>{
    staff.mockRejectedValue(Object.assign(new Error("private auth message"),{name:"AuthError",statusCode}))
    const response=await GET(request(""));expect(response.status).toBe(statusCode)
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    expect(await response.text()).not.toContain("private auth message")
    expect(sessionRead).not.toHaveBeenCalled();expect(ledger).not.toHaveBeenCalled()
  })
  test.each(["","id=","id=%20%20","id=a&id=b"])("invalid id query %s is rejected before DB",async query=>{
    const response=await GET(request(query));expect(response.status).toBe(400)
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    expect(sessionRead).not.toHaveBeenCalled()
  })
  test("lookup includes the authenticated room before loading player data",async()=>{
    await GET(request("id=session-own&roomId=room-other"))
    expect(sessionRead).toHaveBeenCalledWith(expect.objectContaining({where:{id:"session-own",roomId:"room-own"}}))
  })
  test.each([null,{...session(),roomId:"room-other"}])("missing or mismatched session never loads ledger",async row=>{
    sessionRead.mockResolvedValue(row)
    const response=await GET(request());expect(response.status).toBe(404)
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    expect(tables).not.toHaveBeenCalled();expect(ledger).not.toHaveBeenCalled()
  })
  test("completed totals retain the administrative correction and dates remain date-only",async()=>{
    const response=await GET(request());expect(response.status).toBe(200)
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    expect(await response.json()).toMatchObject({session:{totalPlayMinutes:80,totalBreakMinutes:40,player:{dateOfBirth:"1990-01-01"}},events:[{tableName:"Own table"},{tableName:"Own table"},{tableName:"Own table"},{tableName:"Own table"}]})
    expect(tables).toHaveBeenCalledWith(expect.objectContaining({where:{id:{in:["table-own"]},roomId:"room-own"}}))
    expect(ledger).toHaveBeenNthCalledWith(2,expect.objectContaining({where:{playerId:"player-own",entryType:{in:["grant","grant_bonus","point2_activate"]},OR:[{relatedSession:{is:{roomId:"room-own"}}},{sourceRoomId:"room-own"}]},take:10}))
  })
  test("unfinished session totals come from timeline instead of cached totals",async()=>{
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-09-01T03:00:00Z"))
    try {
      sessionRead.mockResolvedValue({...session(),status:"on_break",endedAt:null,events:session().events.slice(0,2)})
      const response=await GET(request())
      expect(await response.json()).toMatchObject({session:{totalPlayMinutes:60,totalBreakMinutes:120}})
    } finally { vi.useRealTimers() }
  })
  test.each(["session","ledger"])("%s failures return safe 500 and are not cached",async stage=>{
    if(stage==="session")sessionRead.mockRejectedValue(new Error("private database failure"));else ledger.mockRejectedValue(new Error("private database failure"))
    const response=await GET(request());expect(response.status).toBe(500)
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    expect(await response.text()).not.toContain("private database failure")
  })
})
