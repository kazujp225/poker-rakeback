import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import sharp from 'sharp'
const transaction = vi.hoisted(() => vi.fn())
vi.mock('@/lib/auth/require-role', () => ({ AuthError: class extends Error {}, requirePlayer: vi.fn(async () => ({id:'qa-player',role:'player'})), requireRole: vi.fn(async () => ({id:'qa-player',role:'player'})), requireAdmin: vi.fn(async () => ({id:'qa-admin',role:'admin'})) }))
vi.mock('@/lib/security/upload-rate-limit', () => ({ UploadRateLimitError: class extends Error {}, enforceUploadRateLimit: vi.fn(async () => undefined) }))
// 利用規約への同意は本テストの対象外（同意済みの会員として扱う）
vi.mock("@/lib/terms/consent", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/terms/consent")>()),
  hasCurrentKeyConsent: async () => true,
  recordTermsConsent: async () => true,
}));
vi.mock('@/lib/db', () => ({db: { $transaction: transaction, kycVerification:{findFirst:vi.fn(async()=>null)}, country:{findFirst:vi.fn(async()=>({id:'qa-country'}))}, contentItem:{findFirst:vi.fn(async()=>({id:'qa-promo',targetAllRooms:true,targetRoomIds:[]}))},promoApplication:{findFirst:vi.fn(async()=>null)} } }))
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined) })
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })
for (const failure of ['disconnect', 'server-error', 'duplicate-400', 'duplicate-409', 'cleanup-error'] as const)
for(const [kind,failedUpload] of [['kyc',1],['kyc',2],['promo',1],['promo',2],['content',1]] as const) test(kind+' '+failure+' on upload '+failedUpload,async()=>{
 vi.resetModules();transaction.mockClear();const stored=new Map<string, string>();let uploads=0;const deletes:string[]=[];
 const server=createServer((req,res)=>{let body='';req.on('data',chunk=>body+=chunk.toString());req.on('end',()=>{
  if(req.method==='POST'&&req.url?.startsWith('/storage/v1/object/kyc/')){
   const key=decodeURIComponent(req.url.slice('/storage/v1/object/kyc/'.length));uploads++;
   if (uploads === failedUpload && failure.startsWith('duplicate-')) {
    stored.set(key, 'preexisting-object');
    const status = failure === 'duplicate-400' ? 400 : 409;
    res.writeHead(status, {'content-type':'application/json'});res.end(JSON.stringify({statusCode:String(status),error:'Duplicate',message:'The resource already exists'}));return;
   }
   stored.set(key, 'new-upload');
   if(uploads===failedUpload){
    if (failure === 'server-error') {res.writeHead(503,{'content-type':'application/json'});res.end(JSON.stringify({statusCode:'503',message:'Unavailable'}));}
    else req.socket.destroy();
    return;
   }
   res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({Key:'kyc/'+key,Id:'qa'}));return;
  }
  if(req.method==='DELETE'&&req.url==='/storage/v1/object/kyc'){
   if (failure === 'cleanup-error') {res.writeHead(503,{'content-type':'application/json'});res.end(JSON.stringify({statusCode:'503',message:'Cleanup unavailable'}));return;}
   for(const key of JSON.parse(body).prefixes){deletes.push(key);stored.delete(key);}
   res.writeHead(200,{'content-type':'application/json'});res.end('[]');return;
  }
  res.writeHead(404);res.end();
 });});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','http://127.0.0.1:'+(server.address() as AddressInfo).port);vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','qa-local-only');
 try{
  const form=new FormData();const buffer=await sharp({create:{width:2,height:2,channels:3,background:'blue'}}).png().toBuffer();const image=()=>new File([new Uint8Array(buffer)],'qa.png',{type:'image/png'});
  if(kind==='content')form.set('image',image());else{form.set('passport',image());form.set(kind==='kyc'?'selfie':'flight',image());}
  if(kind==='promo') {form.set('realName','QA PLAYER');form.set('countryId','qa-country');form.set('promotionId','qa-promo');form.set('consents',JSON.stringify(['promo_terms']));form.set('visitStartDate','2090-01-01');form.set('visitEndDate','2090-01-02');}
  const {POST}=kind==='kyc'?await import('@/app/api/kyc/upload/route'):kind==='promo'?await import('@/app/api/promo/submit/route'):await import('@/app/api/content/upload/route');
  const response=await POST(new Request('http://localhost/api/upload',{method:'POST',body:form}) as never);
  expect(response.status).toBe(500);expect(transaction).not.toHaveBeenCalled();expect(uploads).toBe(failedUpload);
  if (failure.startsWith('duplicate-')) {
   expect([...stored.values()]).toEqual(['preexisting-object']);
   expect(deletes).toHaveLength(failedUpload - 1);
  } else if (failure === 'cleanup-error') expect(stored.size).toBe(failedUpload);
  else expect(stored.size).toBe(0);
  if (failure === 'cleanup-error') expect(console.error).toHaveBeenCalledTimes(failedUpload);
  else expect(console.error).not.toHaveBeenCalled();
 }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}
},20000)
