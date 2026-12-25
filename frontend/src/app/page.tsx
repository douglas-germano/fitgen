import Image from "next/image";
import { Plus } from "lucide-react";
import styles from "./landing.module.css";
import { SiteFooter, SiteHeader, SUPPORT_EMAIL } from "./site-kit";

const pillars = [
  { image: "movimento", alt: "Mulher treinando com halteres em um espaço claro", title: "Movimento", text: "Treino em casa ou na academia, com yoga, pilates e meditação nos dias mais leves." },
  { image: "nutricao", alt: "Tigela com salmão, arroz integral, abacate e folhas", title: "Nutrição", text: "Um cardápio para a semana com o que você gosta, receitas simples e lista de compras." },
  { image: "calma", alt: "Homem meditando em um jardim interno", title: "Calma", text: "Seu sono e seu estresse contam. Eles ajudam a dosar o esforço e o descanso do plano." },
];

const steps = [
  ["Conte como é a sua vida", "Objetivo, dias livres, onde você se move, o que gosta de comer, como anda o sono. Leva uns dois minutos."],
  ["Receba a sua semana", "O Otto, coach do FitGen, monta os treinos e o cardápio a partir das suas respostas."],
  ["Mude quando a vida mudar", "Uma viagem, uma dor no joelho, um equipamento ocupado: fale com o Otto e ajuste o plano."],
];

const free = ["Seu primeiro plano de treino", "Sessões guiadas de yoga, pilates e meditação", "Registro de treinos, refeições, água e medidas", "Clubes e desafios"];
const premium = ["Tudo o que é grátis", "O Otto sempre por perto", "Cardápio da semana, receitas e lista de compras", "Refeição registrada pela foto", "Planos de treino novos a cada fase"];

const questions = [
  ["Preciso ir à academia?", "Não. Você diz onde se move e o que tem por perto, de uma academia completa a só o peso do corpo, e o plano parte daí."],
  ["Serve para quem está começando?", "Sim. O plano considera a sua experiência, e cada exercício vem com instruções e imagens."],
  ["O cardápio respeita minhas restrições?", "Ele é montado a partir das preferências, alergias e restrições que você informa. Se você tem uma alergia grave, confira sempre os ingredientes."],
  ["Substitui médico ou nutricionista?", "Não. O FitGen oferece orientações gerais. Se você tem alguma condição de saúde, converse antes com quem cuida de você."],
  ["Posso cancelar quando quiser?", "Pode. Assinando com cartão, os 7 primeiros dias são grátis e, se cancelar nesse período, você não paga nada. O Pix libera o período escolhido, sem renovação automática."],
];

export default function LandingPage() {
  // Web checkout (Stripe: card + Pix) lives at /assinar once NEXT_PUBLIC_WEB_CHECKOUT=1.
  const checkoutUrl = process.env.NEXT_PUBLIC_WEB_CHECKOUT === "1" ? "/assinar" : process.env.NEXT_PUBLIC_FITGEN_CHECKOUT_URL?.trim();
  const subscriptionUrl = checkoutUrl || `mailto:${SUPPORT_EMAIL}?subject=Assinatura%20FitGen`;

  return (
    <div className={styles.site}>
      <section className={styles.hero}>
        <Image src="/landing/hero.webp" alt="Uma mulher e um homem caminhando lado a lado ao sol" fill priority sizes="100vw" unoptimized className={styles.heroPhoto} />
        <SiteHeader overPhoto><a className={styles.headerLink} href="#planos">Planos</a></SiteHeader>
        <div className={styles.heroCopy}>
          <p className={styles.accent}>No ritmo da sua semana</p>
          <h1>Movimento, comida e calma</h1>
          <a className={`${styles.button} ${styles.buttonLight}`} href="#planos">Começar</a>
        </div>
      </section>

      <main>
        <section className={`${styles.wrap} ${styles.statement}`}>
          <h2>Um plano feito a partir da sua rotina, não da rotina de outra pessoa.</h2>
          <p>O FitGen reúne treino, yoga, pilates, meditação e alimentação em um só lugar, no ritmo que você consegue manter.</p>
        </section>

        <section className={`${styles.wide} ${styles.pillars}`} aria-label="O que há no FitGen">
          {pillars.map(({ image, alt, title, text }) => (
            <article key={title}>
              <div className={styles.photo}><Image src={`/landing/${image}.webp`} alt={alt} fill sizes="(max-width: 800px) 85vw, 33vw" unoptimized /></div>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </section>

        <section className={`${styles.wrap} ${styles.split}`}>
          <h2>Como funciona</h2>
          <ol className={styles.steps}>
            {steps.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}
          </ol>
        </section>

        <section className={styles.otto}>
          <div className={styles.ottoPhoto}><Image src="/landing/otto.webp" alt="Homem se alongando na sala de casa pela manhã" fill sizes="(max-width: 800px) 100vw, 50vw" unoptimized /></div>
          <div className={styles.ottoCopy}>
            <p className={styles.accent}>Conheça o Otto</p>
            <h2>Alguém que conhece a sua rotina</h2>
            <figure className={styles.chat}>
              <p className={styles.chatUser}>Dormi mal e tenho só 30 minutos hoje.</p>
              <p className={styles.chatOtto}>Então vamos com calma. Faça só os três primeiros exercícios, com menos peso. Se preferir, a sessão de yoga leva 14 minutos.</p>
              <figcaption>Exemplo de conversa</figcaption>
            </figure>
          </div>
        </section>

        <section className={styles.wrap} id="planos">
          <h2>Comece grátis. Fique com o que fizer sentido.</h2>
          <div className={styles.plans}>
            <div>
              <h3>Grátis</h3>
              <p className={styles.price}>R$ 0</p>
              <p className={styles.per}>para sempre</p>
              <ul>{free.map((item) => <li key={item}>{item}</li>)}</ul>
              <a className={`${styles.button} ${styles.buttonLine}`} href="https://web.fitgen.pro">Criar conta grátis</a>
            </div>
            <div>
              <h3>FitGen Premium</h3>
              <p className={styles.price}>R$ 29,90<span> por mês</span></p>
              <p className={styles.per}>ou R$ 299 por ano, com 2 meses grátis</p>
              <ul>{premium.map((item) => <li key={item}>{item}</li>)}</ul>
              <a className={styles.button} href={subscriptionUrl}>{checkoutUrl ? "Começar 7 dias grátis" : "Pedir link de assinatura"}</a>
              <p className={styles.fine}>7 dias grátis no cartão. Também aceitamos Pix, sem renovação automática.</p>
            </div>
          </div>
        </section>

        <section className={`${styles.wrap} ${styles.split}`}>
          <h2>Perguntas frequentes</h2>
          <div className={styles.faq}>
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}<Plus size={20} strokeWidth={1.4} aria-hidden="true" /></summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
