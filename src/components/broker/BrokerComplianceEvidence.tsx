import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, FileUp, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';

const DOCUMENT_TYPES = [
  ['GOVERNMENT_IDENTITY','Government-issued identity'],
  ['COMPANY_REGISTRATION','Company registration'],
  ['DIRECTOR_OR_UBO_DISCLOSURE','Directors / beneficial ownership'],
  ['BROKERAGE_AUTHORITY','Brokerage authorisation (where applicable)'],
  ['PRINCIPAL_MANDATE','Principal / operator mandate'],
  ['BANK_ACCOUNT_OWNERSHIP','Bank account ownership'],
  ['SIGNED_DECLARATION','Signed declarations and agreements'],
  ['OTHER_COMPLIANCE','Other compliance evidence'],
] as const;

export default function BrokerComplianceEvidence({ accountType }: { accountType?: string }) {
  const availableTypes = DOCUMENT_TYPES.filter(([value]) => accountType === 'ORGANIZATION' || !['COMPANY_REGISTRATION','DIRECTOR_OR_UBO_DISCLOSURE'].includes(value));
  const [documentType,setDocumentType]=useState<string>('GOVERNMENT_IDENTITY');
  const [file,setFile]=useState<File|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState<any>(null);

  async function submit(event:FormEvent){
    event.preventDefault();setError('');setResult(null);
    if(!file){setError('Select a PDF or image before submitting.');return;}
    setBusy(true);
    try{
      const {data,error:sessionError}=await supabase.auth.getSession();
      if(sessionError||!data.session?.access_token)throw new Error('Your broker session has expired. Sign in again.');
      const form=new FormData();form.append('file',file);form.append('document_type',documentType);
      const response=await fetch('/api/broker/compliance/documents',{method:'POST',headers:{Authorization:`Bearer ${data.session.access_token}`},body:form});
      const payload=await response.json();
      if(!response.ok)throw new Error(payload.error||'Evidence submission failed.');
      setResult(payload);setFile(null);
      const input=document.getElementById('broker-compliance-file') as HTMLInputElement|null;if(input)input.value='';
    }catch(cause){setError(cause instanceof Error?cause.message:'Evidence submission failed.');}
    finally{setBusy(false);}
  }

  return <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex items-start gap-3">
      <div className="rounded-xl bg-blue-50 p-3 text-blue-700"><ShieldCheck className="h-5 w-5"/></div>
      <div><div className="text-[10px] font-bold uppercase tracking-[.18em] text-blue-700">BROKER COMPLIANCE</div><h3 className="mt-1 text-lg font-semibold text-slate-900">Submit verification evidence</h3><p className="mt-1 max-w-2xl text-sm text-slate-500">Documents are stored privately and routed to ICC for human verification. Uploading evidence does not activate your account or clear Mission Integrity.</p></div>
    </div>
    {error&&<div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertCircle className="h-4 w-4"/>{error}</div>}
    {result&&<div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 className="mt-0.5 h-4 w-4"/><div><strong>Evidence received by 15D Wings.</strong><p className="mt-1">Case {result.case_id} · {result.status}. Document Intelligence extraction: {result.extraction_status || 'INCONCLUSIVE'}. ICC manual verification is mandatory regardless of extraction outcome.</p></div></div>}
    <form onSubmit={submit} className="mt-5 grid gap-4 md:grid-cols-2">
      <label className="grid gap-2 text-xs font-semibold text-slate-700">Evidence category<select value={documentType} onChange={e=>setDocumentType(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-3 text-sm">{availableTypes.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <label className="grid gap-2 text-xs font-semibold text-slate-700">Original document (PDF, JPEG, PNG, WEBP, HEIC or HEIF)<input id="broker-compliance-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif" onChange={e=>setFile(e.target.files?.[0]||null)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal" required/></label>
      <div className="flex items-center justify-between gap-3 md:col-span-2"><p className="text-[11px] text-slate-500">Maximum 20 MB. Organisation evidence can be submitted by the organisation principal or an active team administrator.</p><button type="submit" disabled={busy||!file} className="inline-flex items-center gap-2 rounded-lg bg-[#1877F2] px-4 py-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"><FileUp className="h-4 w-4"/>{busy?'Submitting securely…':'Submit evidence'}</button></div>
    </form>
  </section>;
}
