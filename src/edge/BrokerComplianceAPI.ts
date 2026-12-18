import { createClient } from '@supabase/supabase-js';

export type PrivateEvidenceBucket = { put(key:string,value:Uint8Array,options?:{httpMetadata?:{contentType?:string}}):Promise<unknown>; get(key:string):Promise<{body:ReadableStream;httpMetadata?:{contentType?:string}}|null>; delete(key:string):Promise<void> };
export type DocumentIntelligenceBinding = { fetch(request:Request|string,init?:RequestInit):Promise<Response> };
type Env = { SUPABASE_URL:string; SUPABASE_SERVICE_ROLE_KEY:string; OPERATOR_DOCS:PrivateEvidenceBucket; DOCUMENT_INTELLIGENCE?:DocumentIntelligenceBinding; BROKER_PORTAL_ORIGINS?:string; BROKER_COMPLIANCE_SHARED_SECRET?:string };
const MAX_BYTES=20*1024*1024;
const ALLOWED=new Set(['application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif']);
const REVIEW_PURPOSES=['BROKER_ONBOARDING','BROKER_TEAM_ONBOARDING','PERIODIC_REVERIFICATION','AUTHORISED_REPRESENTATIVE'];
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const adminFor=(env:Env)=>createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
async function hash(value:Uint8Array){const d=await crypto.subtle.digest('SHA-256',value);return Array.from(new Uint8Array(d),b=>b.toString(16).padStart(2,'0')).join('');}
async function sign(secret:string,message:string){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const d=await crypto.subtle.sign('HMAC',k,new TextEncoder().encode(message));return Array.from(new Uint8Array(d),b=>b.toString(16).padStart(2,'0')).join('');}
function constantTimeEqual(a:string,b:string){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
function safeName(s:string){return s.split(/[\\/]/).pop()?.replace(/[^a-zA-Z0-9._-]/g,'_').replace(/^\.+/,'').slice(0,120)||'evidence.pdf';}
function magic(b:Uint8Array,m:string){if(m==='application/pdf')return new TextDecoder().decode(b.slice(0,5))==='%PDF-';if(m==='image/jpeg')return b[0]===255&&b[1]===216&&b[2]===255;if(m==='image/png')return b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71;if(m==='image/webp')return new TextDecoder().decode(b.slice(0,4))==='RIFF'&&new TextDecoder().decode(b.slice(8,12))==='WEBP';if(m==='image/heic'||m==='image/heif')return b.length>=12&&new TextDecoder().decode(b.slice(4,8))==='ftyp';return false;}

async function brokerContext(request:Request,env:Env){
 const bearer=(request.headers.get('Authorization')||'').match(/^Bearer\s+(.+)$/i)?.[1];
 if(!bearer)return {response:json({error:'BROKER_AUTH_REQUIRED'},401)} as const;
 const admin=adminFor(env);const {data,error}=await admin.auth.getUser(bearer);const actor=data?.user;
 if(error||!actor?.id||!actor.email_confirmed_at)return {response:json({error:'BROKER_AUTH_INVALID_OR_UNVERIFIED'},401)} as const;
 const {data:members,error:me}=await admin.from('broker_team_members').select('id,broker_id,is_active,member_status,team_admin,password_set_at').eq('auth_user_id',actor.id).limit(2);
 if(me)throw me;if(members&&members.length>1)return {response:json({error:'BROKER_MEMBERSHIP_SELECTION_REQUIRED'},403)} as const;
 let brokerId:string|null=null,memberId:string|null=null;
 if(members?.length){const m=members[0];if(!m.is_active||m.member_status!=='ACTIVE'||!m.password_set_at||!m.team_admin)return {response:json({error:'BROKER_ORGANISATION_ADMIN_REQUIRED'},403)} as const;brokerId=m.broker_id;memberId=m.id;}
 else {const {data:b,error:e}=await admin.from('brokers').select('id,platform_access_status').eq('auth_user_id',actor.id).maybeSingle();if(e)throw e;if(!b)return {response:json({error:'BROKER_IDENTITY_NOT_FOUND'},403)} as const;if(b.platform_access_status!=='ACTIVE')return {response:json({error:'BROKER_ACCOUNT_SUSPENDED'},403)} as const;brokerId=b.id;}
 const {data:broker,error:be}=await admin.from('brokers').select('id,account_type,full_name,company_name,platform_access_status').eq('id',brokerId).maybeSingle();if(be)throw be;if(!broker||broker.platform_access_status!=='ACTIVE')return {response:json({error:'BROKER_ACCOUNT_SUSPENDED'},403)} as const;
 return {admin,actor,broker,memberId} as const;
}
async function analyzeBrokerDocument(env:Env,broker:any,fileBytes:Uint8Array,fileName:string,mimeType:string,documentType:string,caseId:string,evidenceId:string):Promise<Record<string,any>>{
 if(!env.DOCUMENT_INTELLIGENCE)return {extraction_status:'NOT_CONFIGURED',error:'Document Intelligence service binding is not configured.'};
 const form=new FormData();form.append('file',new Blob([fileBytes],{type:mimeType}),fileName);
 form.append('scope','operator');form.append('stakeholder_type','operator');form.append('stakeholder_id',broker.id);form.append('operator_id',broker.id);
 form.append('workflow','broker_onboarding_upload');form.append('doc_type',documentType);
 form.append('entered_details',JSON.stringify({operator_name:broker.account_type==='ORGANIZATION'?broker.company_name:broker.full_name}));
 const requiredFields=documentType==='GOVERNMENT_IDENTITY'?['holder_or_company_name','document_number','issuing_authority']:documentType==='COMPANY_REGISTRATION'?['holder_or_company_name','document_number','issuing_authority']:['holder_or_company_name','document_number'];
 form.append('validation_context',JSON.stringify({expected_document_type:documentType,required_fields:requiredFields,requires_aviation_document:false,workflow:'broker_onboarding_upload'}));
 try{
  const response=await env.DOCUMENT_INTELLIGENCE.fetch(new Request('https://document-api.internal/v1/documents/analyze',{method:'POST',headers:{'X-Request-ID':evidenceId,'Idempotency-Key':`broker:${caseId}:${evidenceId}`},body:form}));
  const raw=await response.text();let payload:any;try{payload=JSON.parse(raw);}catch{throw new Error(`Document Intelligence returned non-JSON HTTP ${response.status}.`);}
  if(!response.ok||payload?.success!==true||String(payload?.api_version||'')!=='3.2.0')throw new Error(String(payload?.error||`Document Intelligence contract failed (HTTP ${response.status}, API ${payload?.api_version||'unknown'}).`));
  const extraction=payload.extraction||{};const fields=extraction.structured_data||{};
  const pick=(...keys:string[])=>{for(const key of keys){const value=fields[key];if(typeof value==='string'&&value.trim())return value.trim();if(typeof value==='number'&&Number.isFinite(value))return String(value);}return null;};
  const number=pick('document_number','certificate_number','registration_number','identity_document_number','passport_number','license_number','licence_number','account_number');
  const fieldsSummary={holder_or_company_name:pick('person_name','company_name','operator_name','holder_or_company_name','account_holder_name'),issuing_authority:pick('issuing_authority','issuer','authority_issuing_body','bank_name'),issue_date:pick('issue_date','issued_at','effective_date'),expiry_date:pick('expiry_date','valid_until','expiration_date'),document_number_last_four:number?number.slice(-4):null};
  const requiredByType:Record<string,string[]>={GOVERNMENT_IDENTITY:['holder_or_company_name','document_number_last_four'],COMPANY_REGISTRATION:['holder_or_company_name','document_number_last_four','issuing_authority'],DIRECTOR_OR_UBO_DISCLOSURE:['holder_or_company_name'],BROKERAGE_AUTHORITY:['holder_or_company_name','issuing_authority'],PRINCIPAL_MANDATE:['holder_or_company_name'],BANK_ACCOUNT_OWNERSHIP:['holder_or_company_name','issuing_authority','document_number_last_four'],SIGNED_DECLARATION:['holder_or_company_name']};
  const required=requiredByType[documentType]||[];const missingRequiredFields=required.filter(key=>!fieldsSummary[key as keyof typeof fieldsSummary]);
  const expectedName=String(broker.account_type==='ORGANIZATION'?broker.company_name:broker.full_name||'').trim();
  const normalize=(value:string)=>value.toUpperCase().replace(/[^A-Z0-9]/g,'');
  const extractedName=fieldsSummary.holder_or_company_name||'';const nameMatch=expectedName&&extractedName?normalize(expectedName)===normalize(extractedName):null;
  const expiryTime=fieldsSummary.expiry_date?Date.parse(fieldsSummary.expiry_date):NaN;const expiryStatus=!fieldsSummary.expiry_date?'NOT_PROVIDED':!Number.isFinite(expiryTime)?'UNREADABLE':expiryTime<Date.now()?'EXPIRED':'CURRENT';
  return {provider:'15D_DOCUMENT_INTELLIGENCE',api_version:payload.api_version,extraction_status:String(extraction.status||'INCONCLUSIVE'),confidence:Number(extraction.confidence||0),extracted_document_type:extraction.document_type||null,is_document:typeof extraction.is_document==='boolean'?extraction.is_document:null,is_expected_document_type:typeof extraction.is_expected_document_type==='boolean'?extraction.is_expected_document_type:null,is_aviation_document:typeof extraction.is_aviation_document==='boolean'?extraction.is_aviation_document:null,fields:fieldsSummary,deterministic_checks:{required_fields_complete:missingRequiredFields.length===0,missing_required_fields:missingRequiredFields,broker_name_match:nameMatch,expiry_status:expiryStatus,file_signature_valid:true},unreadable_or_uncertain:Array.isArray(extraction.unreadable_or_uncertain)?extraction.unreadable_or_uncertain.filter((v:any)=>typeof v==='string'):[]};
 }catch(error){return {provider:'15D_DOCUMENT_INTELLIGENCE',extraction_status:'ERROR',error:error instanceof Error?error.message:'Document Intelligence request failed.'};}
}

async function ensureCase(admin:any,broker:any,actorId:string){
 const {data:link,error}=await admin.from('identity_subject_links').select('subject_id').eq('entity_type','BROKER').eq('entity_id',broker.id).eq('link_status','ACTIVE').maybeSingle();if(error)throw error;
 let subjectId=link?.subject_id;
 if(!subjectId){const name=String(broker.account_type==='ORGANIZATION'?broker.company_name:(broker.full_name||broker.company_name)||'').trim();if(name.length<2)throw new Error('BROKER_CANONICAL_IDENTITY_REQUIRED');
 const {data:s,error:se}=await admin.from('identity_subjects').insert({subject_kind:broker.account_type==='ORGANIZATION'?'LEGAL_ENTITY':'PERSON',canonical_name:name,lifecycle_status:'ACTIVE'}).select('id').single();if(se)throw se;subjectId=s.id;
 const {error:le}=await admin.from('identity_subject_links').insert({subject_id:subjectId,entity_type:'BROKER',entity_id:broker.id,declared_capacity:broker.account_type==='ORGANIZATION'?'BROKERAGE_ORGANISATION':'INDIVIDUAL_BROKER',link_status:'ACTIVE',source_system:'BROKER_15D_WINGS'});if(le)throw le;}
 const {data:existing,error:ce}=await admin.from('identity_verification_cases').select('id').eq('broker_id',broker.id).eq('purpose','BROKER_ONBOARDING').in('status',['PENDING_REVIEW','SUBMITTED','IN_PROGRESS']).order('created_at',{ascending:false}).limit(1).maybeSingle();if(ce)throw ce;if(existing)return existing.id;
 const {data:c,error:ie}=await admin.from('identity_verification_cases').insert({subject_id:subjectId,broker_id:broker.id,capability_code:'DOCUMENT_REVIEW',purpose:'BROKER_ONBOARDING',status:'PENDING_REVIEW',decision:'REFER',risk_level:'UNASSESSED',jurisdiction_code:'NG',idempotency_key:crypto.randomUUID(),created_by_auth_user_id:actorId,created_by_actor_type:'BROKER',created_by_actor_id:broker.id,updated_by_actor_type:'BROKER',updated_by_actor_id:broker.id,normalized_result:{workflow:'BROKER_DOCUMENT_REVIEW',extraction_status:'NOT_CONFIGURED'}}).select('id').single();if(ie)throw ie;return c.id;
}

export async function handleBrokerEvidenceUpload(request:Request,env:Env){
 const origin=request.headers.get('Origin')||'';const allowed=(env.BROKER_PORTAL_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean);if(!origin||!allowed.includes(origin))return json({error:'BROKER_PORTAL_ORIGIN_DENIED'},403);
 if(!env.OPERATOR_DOCS)return json({error:'PRIVATE_EVIDENCE_STORAGE_UNAVAILABLE'},503);
 try{const ctx=await brokerContext(request,env);if('response'in ctx)return ctx.response;
 const form=await request.formData();const file=form.get('file');const type=String(form.get('document_type')||'').toUpperCase();
 const types=new Set(['GOVERNMENT_IDENTITY','COMPANY_REGISTRATION','DIRECTOR_OR_UBO_DISCLOSURE','BROKERAGE_AUTHORITY','PRINCIPAL_MANDATE','BANK_ACCOUNT_OWNERSHIP','SIGNED_DECLARATION','OTHER_COMPLIANCE']);
 if(!(file instanceof File)||!types.has(type))return json({error:'DOCUMENT_FILE_AND_TYPE_REQUIRED'},400);
 if(!ALLOWED.has(file.type)||file.size<1||file.size>MAX_BYTES)return json({error:'DOCUMENT_FILE_TYPE_OR_SIZE_INVALID'},400);
 const bytes=new Uint8Array(await file.arrayBuffer());if(!magic(bytes,file.type))return json({error:'DOCUMENT_FILE_CONTENT_MISMATCH'},400);
 const caseId=await ensureCase(ctx.admin,ctx.broker,ctx.actor.id);const digest=await hash(bytes);const name=safeName(file.name);const evidenceId=crypto.randomUUID();const key=`brokers/${ctx.broker.id}/${caseId}/${evidenceId}-${name}`;
 await env.OPERATOR_DOCS.put(key,bytes,{httpMetadata:{contentType:file.type}});
 const intelligence=await analyzeBrokerDocument(env,ctx.broker,bytes,name,file.type,type,caseId,evidenceId);
 const {error:ev}=await ctx.admin.from('identity_verification_evidence').insert({case_id:caseId,evidence_type:type,storage_provider:'CLOUDFLARE_R2',storage_object_key:key,content_sha256:digest,evidence_status:'RECEIVED',metadata:{file_name:name,mime_type:file.type,file_size:file.size,submitted_by_auth_user_id:ctx.actor.id,extraction_status:intelligence.extraction_status}});
 if(ev){await env.OPERATOR_DOCS.delete(key);throw ev;}
 const checks=intelligence.deterministic_checks||{};const validationReasons:string[]=[];if(intelligence.extraction_status!=='SUCCESS')validationReasons.push('Automated extraction was unavailable or inconclusive; ICC manual verification is mandatory.');if(intelligence.is_document===false)validationReasons.push('The submitted file was not confidently recognised as a document.');if(intelligence.is_expected_document_type===false)validationReasons.push('Extracted document type does not match the declared category.');if(typeof intelligence.confidence==='number'&&intelligence.confidence<0.75)validationReasons.push('Extraction confidence is below the review threshold.');if(checks.missing_required_fields?.length)validationReasons.push('Required visible fields are missing or unreadable: '+checks.missing_required_fields.join(', ')+'.');if(checks.broker_name_match===false)validationReasons.push('The extracted holder/company name differs from the broker identity on record.');if(checks.expiry_status==='EXPIRED')validationReasons.push('The extracted document appears expired.');validationReasons.push('Human verification of document authenticity and authority is mandatory.');
 const now=new Date().toISOString();const {error:up}=await ctx.admin.from('identity_verification_cases').update({status:'PENDING_REVIEW',decision:'REFER',updated_at:now,updated_by_actor_type:'BROKER',updated_by_actor_id:ctx.broker.id,normalized_result:{workflow:'BROKER_DOCUMENT_REVIEW',document_type:type,document_intelligence:intelligence,extraction_status:intelligence.extraction_status,validation_reasons:validationReasons}}).eq('id',caseId);if(up)throw up;
 const {error:au}=await ctx.admin.from('identity_verification_audit_events').insert({case_id:caseId,event_type:'BROKER_EVIDENCE_SUBMITTED',actor_type:'BROKER',actor_id:ctx.broker.id,previous_status:'PENDING_REVIEW',new_status:'PENDING_REVIEW',evidence_reference:evidenceId,event_metadata:{evidence_type:type,sha256:digest,file_name:name}});if(au)throw au;
 await ctx.admin.from('broker_access_audit').insert({broker_id:ctx.broker.id,actor_auth_user_id:ctx.actor.id,subject_auth_user_id:ctx.actor.id,team_member_id:ctx.memberId,event_type:'BROKER_COMPLIANCE_EVIDENCE_SUBMITTED',event_details:{evidence_id:evidenceId,case_id:caseId,document_type:type,sha256:digest}});
 return json({success:true,case_id:caseId,evidence_id:evidenceId,status:'PENDING_REVIEW',extraction_status:intelligence.extraction_status},201);
 }catch(e){return json({error:e instanceof Error&&e.message==='BROKER_CANONICAL_IDENTITY_REQUIRED'?e.message:'BROKER_EVIDENCE_UPLOAD_FAILED'},500);}
}

async function verifyIcc(request:Request,env:Env,raw:string,admin:any){
 const secret=env.BROKER_COMPLIANCE_SHARED_SECRET||'';const ts=request.headers.get('x-15d-icc-timestamp')||'';const nonce=request.headers.get('x-15d-icc-nonce')||'';const sig=request.headers.get('x-15d-icc-signature')||'';const actorId=request.headers.get('x-15d-icc-actor')||'';const seconds=Number(ts);
 if(secret.length<32||!Number.isFinite(seconds)||Math.abs(Date.now()/1000-seconds)>300||!/^[a-f0-9]{32,128}$/i.test(nonce)||!/^[a-f0-9]{64}$/i.test(sig)||!/^[0-9a-f-]{36}$/i.test(actorId))return false;
 const bodyHash=await hash(new TextEncoder().encode(raw));const requestUrl=new URL(request.url);const expected=await sign(secret,`${ts}\n${nonce}\n${actorId}\n${request.method}\n${requestUrl.pathname}${requestUrl.search}\n${bodyHash}`);if(!constantTimeEqual(sig.toLowerCase(),expected))return false;
 const {error}=await admin.from('icc_authority_request_nonces').insert({nonce,expires_at:new Date((seconds+600)*1000).toISOString()});return !error;
}
export async function handleBrokerIccEvidence(request:Request,env:Env){
 if(!env.BROKER_COMPLIANCE_SHARED_SECRET)return json({error:'ICC_COMPLIANCE_BRIDGE_NOT_CONFIGURED'},503);
 const admin=adminFor(env);const raw=request.method==='GET'?'':await request.text();if(!await verifyIcc(request,env,raw,admin))return json({error:'ICC_SERVICE_AUTHENTICATION_FAILED'},401);
 const url=new URL(request.url);
 try{
 if(request.method==='GET'&&url.pathname==='/api/icc/compliance/brokers/queue'){
  const {data:cases,error}=await admin.from('identity_verification_cases').select('id,subject_id,broker_id,status,decision,risk_level,normalized_result,created_at,identity_verification_evidence(id,evidence_type,storage_provider,content_sha256,evidence_status,metadata,created_at)').not('broker_id','is',null).in('purpose',REVIEW_PURPOSES).eq('status','PENDING_REVIEW').order('created_at',{ascending:true}).limit(200);if(error)throw error;
  const bids=[...new Set((cases||[]).map((x:any)=>x.broker_id))];const sids=[...new Set((cases||[]).map((x:any)=>x.subject_id))];const caseIds=(cases||[]).map((x:any)=>x.id);
  const [br,su,au]=await Promise.all([bids.length?admin.from('brokers').select('id,account_type,full_name,company_name').in('id',bids):Promise.resolve({data:[],error:null}),sids.length?admin.from('identity_subjects').select('id,canonical_name,subject_kind,country_code').in('id',sids):Promise.resolve({data:[],error:null}),caseIds.length?admin.from('identity_verification_audit_events').select('id,case_id,event_type,actor_type,actor_id,previous_status,new_status,reason_code,event_metadata,created_at').in('case_id',caseIds).order('created_at',{ascending:true}):Promise.resolve({data:[],error:null})]);if(br.error||su.error||au.error)throw br.error||su.error||au.error;
  const bm=new Map((br.data||[]).map((x:any)=>[x.id,x]));const sm=new Map((su.data||[]).map((x:any)=>[x.id,x]));const auditByCase=new Map<string,any[]>();for(const event of (au.data||[])){const list=auditByCase.get(event.case_id)||[];list.push(event);auditByCase.set(event.case_id,list);}
  const queue=(cases||[]).map((c:any)=>({resource_type:'broker_case',resource_id:c.id,case_id:c.id,broker_id:c.broker_id,broker:bm.get(c.broker_id)||null,subject:sm.get(c.subject_id)||null,status:c.status,decision:c.decision,risk_level:c.risk_level,findings:c.normalized_result,audit_history:auditByCase.get(c.id)||[],submitted_at:c.created_at,evidence:(c.identity_verification_evidence||[]).map((e:any)=>({evidence_id:e.id,evidence_type:e.evidence_type,content_sha256:e.content_sha256,evidence_status:e.evidence_status,file_name:e.metadata?.file_name||'evidence',mime_type:e.metadata?.mime_type||'application/octet-stream',file_size:e.metadata?.file_size||null,submitted_at:e.created_at}))}));
  return json({success:true,queue,count:queue.length});
 }
 const fm=url.pathname.match(/^\/api\/icc\/compliance\/brokers\/evidence\/([0-9a-f-]{36})\/file$/i);
 if(request.method==='GET'&&fm){const {data:e,error}=await admin.from('identity_verification_evidence').select('id,case_id,storage_provider,storage_object_key,content_sha256,metadata,identity_verification_cases!inner(id,broker_id,purpose)').eq('id',fm[1]).maybeSingle();if(error)throw error;const linkedCase=Array.isArray(e?.identity_verification_cases)?e.identity_verification_cases[0]:e?.identity_verification_cases;if(!e||e.storage_provider!=='CLOUDFLARE_R2'||!linkedCase?.broker_id||!REVIEW_PURPOSES.includes(linkedCase.purpose))return json({error:'BROKER_EVIDENCE_NOT_FOUND'},404);
  const object=await env.OPERATOR_DOCS.get(e.storage_object_key);if(!object)return json({error:'BROKER_EVIDENCE_OBJECT_NOT_FOUND'},404);
  const actor=request.headers.get('x-15d-icc-actor')||'ICC';const {error:au}=await admin.from('identity_verification_audit_events').insert({case_id:e.case_id,event_type:'ICC_BROKER_EVIDENCE_VIEWED',actor_type:'ICC_COMPLIANCE',actor_id:actor,previous_status:'PENDING_REVIEW',new_status:'PENDING_REVIEW',evidence_reference:e.id,event_metadata:{sha256:e.content_sha256}});if(au)throw au;
  return new Response(object.body,{headers:{'Content-Type':e.metadata?.mime_type||'application/octet-stream','Content-Disposition':`inline; filename="${safeName(e.metadata?.file_name||'evidence')}"`,'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'}});
 }
 const dm=url.pathname.match(/^\/api\/icc\/compliance\/brokers\/cases\/([0-9a-f-]{36})\/decision$/i);
 if(request.method==='POST'&&dm){const body=JSON.parse(raw) as any;const decision=String(body.decision||'').toUpperCase();const note=String(body.note||'').trim();if(!['APPROVE','REJECT'].includes(decision)||note.length<8)return json({error:'ICC_REVIEW_DECISION_INVALID'},400);
  const {data:c,error}=await admin.from('identity_verification_cases').select('id,broker_id,status,purpose').eq('id',dm[1]).maybeSingle();if(error)throw error;if(!c?.broker_id||!REVIEW_PURPOSES.includes(c.purpose))return json({error:'BROKER_REVIEW_CASE_NOT_FOUND'},404);if(c.status!=='PENDING_REVIEW')return json({error:'BROKER_REVIEW_ALREADY_DECIDED'},409);
  const actor=request.headers.get('x-15d-icc-actor')||'ICC';const now=new Date().toISOString();const status=decision==='APPROVE'?'VERIFIED':'REJECTED';
  const {error:up}=await admin.from('identity_verification_cases').update({status,decision:decision==='APPROVE'?'PASS':'FAIL',updated_at:now,decided_at:now,verified_at:decision==='APPROVE'?now:null,updated_by_actor_type:'ICC_COMPLIANCE',updated_by_actor_id:actor,normalized_result:{manual_review:true,reviewer_note:note,reviewer_actor_id:actor,reviewed_at:now,authenticity_status:decision==='APPROVE'?'MANUALLY_REVIEWED':'NOT_INDEPENDENTLY_VERIFIED'}}).eq('id',dm[1]);if(up)throw up;
  const {error:ev}=await admin.from('identity_verification_evidence').update({evidence_status:decision==='APPROVE'?'VALIDATED':'REJECTED'}).eq('case_id',dm[1]).eq('evidence_status','RECEIVED');if(ev)throw ev;
  const {error:au}=await admin.from('identity_verification_audit_events').insert({case_id:dm[1],event_type:decision==='APPROVE'?'ICC_BROKER_EVIDENCE_APPROVED':'ICC_BROKER_EVIDENCE_REJECTED',actor_type:'ICC_COMPLIANCE',actor_id:actor,previous_status:c.status,new_status:status,reason_code:decision,event_metadata:{reviewer_note:note}});if(au)throw au;
  return json({success:true,case_id:dm[1],status,decision,reviewed_at:now});
 }
 return json({error:'BROKER_ICC_EVIDENCE_ROUTE_NOT_FOUND'},404);
 }catch{return json({error:'BROKER_ICC_EVIDENCE_OPERATION_FAILED'},500);}
}
