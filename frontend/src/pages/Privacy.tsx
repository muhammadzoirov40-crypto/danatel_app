import { Link } from "react-router-dom";

export default function Privacy() {
  return <main className="min-h-[100dvh] bg-slate-950 px-5 py-10 text-slate-100"><article className="mx-auto max-w-2xl rounded-2xl border border-white/10 bg-white/5 p-6"><Link to="/login" className="text-sm text-blue-300">← Back to sign in</Link><h1 className="mt-8 text-2xl font-bold">Privacy policy</h1><p className="mt-4 text-sm leading-6 text-slate-300">This placeholder explains how Donatshop may process account and order information to provide sign-in and digital delivery services. The final wording, retention periods, user rights and contact details must be reviewed and approved by a qualified lawyer before publication.</p></article></main>;
}
