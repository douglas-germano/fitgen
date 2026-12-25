import type { Metadata } from "next";
import { LegalPage } from "../legal";
import legal from "../legal.module.css";
import { SUPPORT_EMAIL } from "../site-kit";

export const metadata: Metadata = { title: "Excluir conta | FitGen", description: "Como apagar sua conta do FitGen e todos os seus dados." };

export default function DeleteAccountPage() {
  return (
    <LegalPage title="Excluir sua conta">
      <section>
        <h2>Pelo app</h2>
        <ol>
          <li>Abra a sua Conta, tocando na sua foto.</li>
          <li>Role até o fim e toque em Excluir minha conta.</li>
          <li>Confirme com a sua senha. A exclusão acontece na hora.</li>
        </ol>
      </section>
      <section>
        <h2>Sem acesso ao app</h2>
        <p>
          Escreva para <a href={`mailto:${SUPPORT_EMAIL}?subject=Exclus%C3%A3o%20de%20Conta`}>{SUPPORT_EMAIL}</a> usando o email da sua conta, com o
          assunto Exclusão de Conta. Respondemos em até 2 dias úteis.
        </p>
      </section>
      <section>
        <h2>O que é apagado</h2>
        <p>
          Perfil, foto e respostas do cadastro, incluindo sono e estresse; treinos, atividades ao ar livre e sessões de yoga, pilates e meditação;
          refeições, água, cardápios, medidas e fotos de progresso; conversas com o Otto, publicações, comentários e mensagens.
        </p>
        <p>Registros de pagamento que a lei manda guardar são mantidos pelo prazo legal. Não dá para recuperar a conta depois.</p>
      </section>
      <section>
        <h2>Assinatura</h2>
        <p>Se você assinou pela Google Play ou pela App Store, cancele também na loja. A assinatura feita no nosso site é cancelada junto com a conta.</p>
      </section>
    </LegalPage>
  );
}
