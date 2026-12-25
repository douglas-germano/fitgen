"use client";

/**
 * fitgen.pro/assinar — web checkout through Stripe: card subscription (7-day trial) or a
 * prepaid Pix payment for 30 days (Pix Automático is not enabled on the Stripe account yet).
 *
 * 1. The visitor signs in or creates a FitGen account (same API as the app).
 * 2. The backend creates a Stripe Checkout session for that user (`/subscriptions/stripe/checkout`)
 *    and we redirect to it. The session survives the round trip in sessionStorage.
 * 3. Stripe sends the visitor to /assinatura-confirmada; the Stripe webhook updates the backend.
 *
 * The app itself never links here (App Store rule 3.1.1); this page is reached from the site.
 */
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import site from "../landing.module.css";
import { SiteFooter, SiteHeader } from "../site-kit";
import styles from "./assinar.module.css";

const API_URL = (process.env.NEXT_PUBLIC_API_URL || "https://dev-api.fitgen.pro/api").replace(/\/$/, "");
const ENABLED = process.env.NEXT_PUBLIC_WEB_CHECKOUT === "1";
type Plan = "monthly" | "yearly";
const PLANS: Record<Plan, { label: string; price: string; per: string; note: string; pix: string }> = {
  monthly: { label: "Mensal", price: "R$ 29,90", per: " por mês", note: "", pix: "Pagar 30 dias com Pix · R$ 29,90" },
  yearly: { label: "Anual", price: "R$ 299,00", per: " por ano", note: "Equivale a R$ 24,92 por mês: 2 meses grátis.", pix: "Pagar 1 ano com Pix · R$ 299,00" },
};
const TRIAL = "7 dias";
const SUPPORT = "mailto:suporte@fitgen.pro?subject=Assinatura%20FitGen";
const SESSION_KEY = "fitgen.assinar.session";

type Session = { token: string; email: string };
type Step = "account" | "offer" | "done";

class ApiError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers });
  } catch {
    throw new ApiError("Não foi possível conectar. Verifique sua internet e tente de novo.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fieldErrors = data?.errors && Object.values(data.errors).flat().filter(Boolean);
    throw new ApiError(String(fieldErrors?.[0] || data?.msg || data?.message || "Algo deu errado. Tente de novo."), res.status);
  }
  return data as T;
}

function passwordError(password: string) {
  if (password.length < 8) return "Use pelo menos 8 caracteres.";
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    return "Inclua uma letra maiúscula, uma minúscula e um número.";
  }
  return "";
}

function storeSession(s: Session | null) {
  try {
    if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* private mode: the user just signs in again after checkout */
  }
}

function readSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export default function SubscribeFlow() {
  const [step, setStep] = useState<Step>("account");
  const [plan, setPlan] = useState<Plan>("yearly");
  const [mode, setMode] = useState<"register" | "login">("register");
  const [form, setForm] = useState({ name: "", email: "", password: "", referral: "" });
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const change = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  async function loadOffer(s: Session) {
    // `has_access` is always true since logging became free: only `is_premium` says who already pays.
    const me = await call<{ is_premium?: boolean }>("/profile/me", { token: s.token });
    if (me.is_premium) {
      setStep("done");
    } else {
      setStep("offer");
    }
  }

  // Coming back from Stripe Checkout.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const referral = params.get("ref");
    if (referral) setForm((current) => ({ ...current, referral: referral.slice(0, 24) }));
    const result = params.get("checkout");
    // Older success URLs: the confirmation page doesn't depend on the stored session.
    if (result === "sucesso") {
      window.location.replace("/assinatura-confirmada");
      return;
    }
    const saved = readSession();
    if (!result || !saved) return;
    window.history.replaceState(null, "", window.location.pathname);
    setSession(saved);
    setNotice("Pagamento não concluído. Você pode tentar de novo quando quiser.");
    loadOffer(saved).catch(() => {
      storeSession(null);
      setSession(null);
      setStep("account");
    });
  }, []);

  async function submitAccount(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const email = form.email.trim().toLowerCase();
    if (mode === "register") {
      if (!form.name.trim()) return setError("Informe seu nome.");
      const pwd = passwordError(form.password);
      if (pwd) return setError(pwd);
    }
    setBusy(true);
    try {
      if (mode === "register") {
        await call("/auth/register", { method: "POST", body: JSON.stringify({ name: form.name.trim(), email, password: form.password, referral_code: form.referral.trim() }) });
      }
      const login = await call<{ access_token: string; user: { email: string } }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password: form.password }),
      });
      const s = { token: login.access_token, email: login.user.email };
      setNotice("");
      setSession(s);
      storeSession(s);
      await loadOffer(s);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo deu errado. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  async function forgotPassword() {
    const email = form.email.trim().toLowerCase();
    setError("");
    if (!email) return setError("Escreva seu email acima para receber o link.");
    setBusy(true);
    try {
      await call("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) });
      setNotice("Se houver uma conta com esse email, enviamos um link para criar uma nova senha.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Algo deu errado. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  async function subscribe(method: "card" | "pix" = "card") {
    if (!session) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const { checkout_url } = await call<{ checkout_url: string }>(method === "pix" ? "/subscriptions/stripe/pix" : "/subscriptions/stripe/checkout", { method: "POST", token: session.token, body: JSON.stringify({ plan }) });
      window.location.assign(checkout_url);
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.status === 409) {
        setStep("done");
        return;
      }
      if (err instanceof ApiError && err.status === 401) {
        storeSession(null);
        setSession(null);
        setStep("account");
        setMode("login");
        setError("Sua sessão expirou. Entre de novo para continuar.");
        return;
      }
      setError(err instanceof Error ? err.message : "Não foi possível iniciar o pagamento.");
    }
  }

  async function manage() {
    if (!session) return;
    setBusy(true);
    try {
      const { portal_url } = await call<{ portal_url: string }>("/subscriptions/stripe/portal", { method: "POST", token: session.token });
      window.location.assign(portal_url);
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : "Não foi possível abrir o gerenciamento.");
    }
  }

  const current = { account: 0, offer: 1, confirming: 1, done: 2 }[step];

  return (
    <div className={site.site}>
      <div className={styles.layout}>
      <div className={styles.photo}><Image src="/landing/assinar.webp" alt="" fill priority sizes="50vw" unoptimized /></div>
      <div className={styles.side}>
      <SiteHeader><Link href="/" className={styles.back}>Voltar</Link></SiteHeader>

      <main className={styles.main}>
        <ol className={styles.steps} aria-label="Etapas">
          {["Conta", "Pagamento", "Pronto"].map((label, i) => (
            <li key={label} data-state={i < current ? "done" : i === current ? "current" : "todo"}>{label}</li>
          ))}
        </ol>

        {!ENABLED && (
          <section className={styles.card}>
            <h1>Assinatura pelo site em breve</h1>
            <p>Enquanto isso, fale com a gente para assinar o FitGen.</p>
            <a className={site.button} href={SUPPORT} style={{ marginTop: 20 }}>Falar com o suporte</a>
          </section>
        )}

        {ENABLED && step === "account" && (
          <section className={styles.card}>
            <h1>{mode === "register" ? "Crie sua conta" : "Entre na sua conta"}</h1>
            <p>Use o mesmo email e senha para entrar no app FitGen depois.</p>
            <form onSubmit={submitAccount} className={styles.form} noValidate>
              {mode === "register" && (
                <label>Nome<input value={form.name} onChange={change("name")} autoComplete="name" required /></label>
              )}
              <label>Email<input type="email" value={form.email} onChange={change("email")} autoComplete="email" inputMode="email" required /></label>
              <label>
                Senha
                <input type="password" value={form.password} onChange={change("password")} autoComplete={mode === "register" ? "new-password" : "current-password"} required />
                {mode === "register" && <small>Mínimo de 8 caracteres, com maiúscula, minúscula e número.</small>}
              </label>
              {mode === "register" && <label>Código de indicação (opcional)<input value={form.referral} onChange={change("referral")} maxLength={24} /></label>}
              {error && <p className={styles.error} role="alert">{error}</p>}
              <button className={site.button} type="submit" disabled={busy}>
                {busy && <Loader2 size={16} className={styles.spin} aria-hidden="true" />}
                {mode === "register" ? "Criar conta e continuar" : "Entrar e continuar"}
              </button>
            </form>
            {notice && <p className={styles.notice} role="status">{notice}</p>}
            {mode === "login" && (
              <button type="button" className={styles.switch} onClick={forgotPassword} disabled={busy}>Esqueci a senha</button>
            )}
            <button type="button" className={styles.switch} onClick={() => { setNotice(""); setMode(mode === "register" ? "login" : "register"); setError(""); }}>
              {mode === "register" ? "Já tenho conta" : "Ainda não tenho conta"}
            </button>
          </section>
        )}

        {ENABLED && step === "offer" && (
          <section className={`${styles.card} ${styles.offer}`}>
            <h1>FitGen Premium</h1>
            <div className={styles.toggle} role="radiogroup" aria-label="Plano">
              {(Object.keys(PLANS) as Plan[]).map((key) => (
                <button key={key} type="button" role="radio" aria-checked={plan === key} data-active={plan === key}
                  onClick={() => setPlan(key)}>
                  {PLANS[key].label}
                </button>
              ))}
            </div>
            <p className={styles.price}>{PLANS[plan].price}<span>{PLANS[plan].per}</span></p>
            {PLANS[plan].note && <p className={styles.save}>{PLANS[plan].note}</p>}
            <p className={styles.trial}><strong>{TRIAL} grátis</strong> para quem assina pela primeira vez. A primeira cobrança só acontece depois do teste, e você pode cancelar antes.</p>
            <ul className={styles.benefits}>
              {["O Otto sempre por perto para ajustar o plano", "Cardápio da semana, receitas e lista de compras", "Refeição registrada pela foto", "Planos de treino novos a cada fase"].map((b) => (
                <li key={b}><Check size={18} strokeWidth={1.4} aria-hidden="true" />{b}</li>
              ))}
            </ul>
            <p className={styles.account}>Conta: <strong>{session?.email}</strong></p>
            {notice && <p className={styles.notice} role="status">{notice}</p>}
            {error && <p className={styles.error} role="alert">{error}</p>}
            <button className={site.button} type="button" onClick={() => subscribe("card")} disabled={busy}>
              {busy && <Loader2 size={16} className={styles.spin} aria-hidden="true" />}
              {`Começar ${TRIAL} grátis no cartão`}
            </button>
            <div className={styles.or}><span>ou</span></div>
            <button className={`${site.button} ${site.buttonLine}`} type="button" onClick={() => subscribe("pix")} disabled={busy}>
              {PLANS[plan].pix}
            </button>
            <p className={styles.fine}>O Pix libera {plan === "yearly" ? "1 ano" : "30 dias"} de acesso, sem renovação automática.</p>
            <p className={styles.fine}>Pagamento seguro processado pela Stripe.</p>
          </section>
        )}

        {step === "done" && (
          <section className={`${styles.card} ${styles.done}`}>
            <h1>Você já é Premium</h1>
            <p>
              Abra o app FitGen no celular, ou web.fitgen.pro no navegador, e entre com <strong>{session?.email}</strong>. Tudo já está liberado.
            </p>
            {error && <p className={styles.error} role="alert">{error}</p>}
            <button type="button" className={styles.switch} onClick={manage} disabled={busy}>Gerenciar assinatura</button>
            <a className={styles.switch} href={SUPPORT}>Precisa de ajuda? Fale com o suporte</a>
          </section>
        )}
      </main>
      </div>
      </div>
      <SiteFooter />
    </div>
  );
}
