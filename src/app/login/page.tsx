import Link from "next/link";
import { redirect } from "next/navigation";
import { Compass, Moon } from "lucide-react";
import { OPEN_MODE } from "@/lib/auth";

// The sign-in form is kept in ./AuthForm.tsx but dormant. Set OPEN_MODE=0 to
// re-enable real sign-in and account creation (see PREMIUM_AND_AUTH.md).
export default async function LoginPage() {
  if (OPEN_MODE) redirect("/");
  const { default: AuthForm } = await import("./AuthForm");
  return <AuthForm />;
}

export function DormantNotice() {
  return (
    <main className="gx-auth">
      <section className="gx-auth-intro">
        <div className="gx-auth-brand"><span className="gx-brand-mark">✳</span>gr0tr1x<span>.</span></div>
        <h1>Sign-in is <em>dormant.</em></h1>
        <p>gr0tr1x is running in open mode for testing: every browser gets its own guest workspace automatically, with no account required.</p>
        <ul className="gx-auth-list">
          <li><strong>Your work is still saved</strong> — to this device&apos;s guest workspace.</li>
          <li><strong>The real sign-in form is preserved</strong> in <code>src/app/login/AuthForm.tsx</code>.</li>
          <li><strong>Re-enable it</strong> by setting <code>OPEN_MODE=0</code> and restarting.</li>
        </ul>
      </section>
      <section className="gx-auth-card">
        <div className="gx-auth-tabs"><button className="active" type="button">Open mode</button></div>
        <h2>No account needed right now</h2>
        <p className="gx-auth-note"><Compass size={14} /> Head straight into your workspace. Provider keys, sessions and settings persist as usual.</p>
        <Link className="gx-btn gx-btn-primary gx-btn-wide" href="/"><Moon size={16} /> Continue to gr0tr1x</Link>
      </section>
    </main>
  );
}
