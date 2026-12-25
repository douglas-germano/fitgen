import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./landing.module.css";

export const SUPPORT_EMAIL = "suporte@fitgen.pro";

/** Black wordmark; `light` turns it white over a photo. */
export function Wordmark({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className={styles.logo} aria-label="FitGen, página inicial">
      <Image src="/brand/fitgen-wordmark.png" alt="FitGen" width={100} height={28} unoptimized className={light ? styles.logoLight : undefined} />
    </Link>
  );
}

export function SiteHeader({ children, overPhoto = false }: { children?: ReactNode; overPhoto?: boolean }) {
  return (
    <header className={`${styles.header} ${overPhoto ? styles.headerOver : ""}`}>
      <Wordmark light={overPhoto} />
      {children}
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <Wordmark />
      <nav aria-label="Informações do FitGen">
        <Link href="/termos">Termos de uso</Link>
        <Link href="/privacidade">Privacidade</Link>
        <Link href="/excluir-conta">Excluir conta</Link>
        <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
      </nav>
      <small>© 2026 FitGen</small>
    </footer>
  );
}
