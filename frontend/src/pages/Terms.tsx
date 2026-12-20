import { Link } from "react-router-dom";

export default function Terms() {
  return <main className="min-h-[100dvh] bg-slate-950 px-5 py-10 text-slate-100"><article className="mx-auto max-w-2xl rounded-2xl border border-white/10 bg-white/5 p-6"><Link to="/login" className="text-sm text-blue-300">← Back to sign in</Link><h1 className="mt-8 text-2xl font-bold">Terms of service</h1><p className="mt-4 text-sm leading-6 text-slate-300">This placeholder describes access to Donatshop, account security, digital orders and acceptable use. The final terms, liability limits, refunds and jurisdiction must be reviewed and approved by a qualified lawyer before publication.</p></article></main>;
}
