import type { ReactNode } from "react";
import styles from "./landing.module.css";
import legal from "./legal.module.css";
import { SiteFooter, SiteHeader } from "./site-kit";

export type LegalSection = [title: string, paragraphs: string[]];

/** Reading page shared by the terms, the privacy policy and account deletion. */
export function LegalPage({ title, updated, sections = [], children }: { title: string; updated?: string; sections?: LegalSection[]; children?: ReactNode }) {
  return (
    <div className={styles.site}>
      <SiteHeader />
      <main className={legal.page}>
        <h1>{title}</h1>
        {updated ? <p className={legal.updated}>Atualizado em {updated}</p> : null}
        {children}
        {sections.map(([heading, paragraphs]) => (
          <section key={heading}>
            <h2>{heading}</h2>
            {paragraphs.map((text) => <p key={text}>{text}</p>)}
          </section>
        ))}
      </main>
      <SiteFooter />
    </div>
  );
}
