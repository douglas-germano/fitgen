import type { Metadata } from "next";
import { LegalPage, type LegalSection } from "../legal";

export const metadata: Metadata = { title: "Termos de uso | FitGen", description: "As regras de uso do FitGen: saúde, assinatura, comunidade e cancelamento." };

const SECTIONS: LegalSection[] = [
  ["O que é o FitGen", [
    "Um app para organizar treinos, alimentação, água, medidas e momentos de calma. Ao criar uma conta, você concorda com estes termos e com a Política de Privacidade.",
  ]],
  ["Saúde em primeiro lugar", [
    "O FitGen não substitui médico, nutricionista ou profissional de educação física. Treinos, cardápios e respostas do Otto são criados com inteligência artificial e podem conter erros.",
    "Converse com um profissional antes de começar se você está grávida, tem alguma doença, lesão, dor, alergia ou histórico de transtorno alimentar. Sentiu dor, tontura ou falta de ar? Pare e procure atendimento.",
  ]],
  ["Sua conta", [
    "É preciso ter 16 anos ou mais e informar dados verdadeiros. Cuide da sua senha: o que acontece na conta é de sua responsabilidade. Avise se perceber um acesso estranho.",
  ]],
  ["Plano gratuito e Premium", [
    "Registrar treinos, refeições, água e medidas é gratuito. O Premium libera o Otto, os cardápios, as estimativas de refeição e novos planos de treino. O preço aparece antes da compra.",
  ]],
  ["Cobrança e cancelamento", [
    "No cartão, a assinatura se renova sozinha a cada mês ou ano até você cancelar. Quando houver período de teste, a cobrança começa no fim dele, a menos que você cancele antes.",
    "No Pix avulso, você paga um período e ele termina sem renovar.",
    "Cancele onde assinou: na Google Play, na App Store ou, se foi pelo nosso site, no link do email de confirmação ou pelo suporte. O acesso segue até o fim do período pago.",
  ]],
  ["Arrependimento", [
    "Em compras feitas no site, você pode desistir em até 7 dias e receber o valor de volta, como prevê o Código de Defesa do Consumidor. Escreva para suporte@fitgen.pro. Compras nas lojas seguem as regras de reembolso de cada loja.",
  ]],
  ["Comunidade", [
    "Trate as pessoas com respeito. Não é permitido publicar ódio, assédio, conteúdo sexual, golpes, propaganda de substâncias, incentivo a transtornos alimentares ou fotos de outras pessoas sem autorização.",
    "Você pode denunciar e bloquear. Podemos ocultar conteúdo e suspender contas que quebrem estas regras.",
  ]],
  ["Seu conteúdo", [
    "O que você publica continua sendo seu. Você nos autoriza a guardar e mostrar esse conteúdo no app para quem você escolheu. Não use o FitGen para copiar o serviço, invadir contas ou atrapalhar o funcionamento.",
  ]],
  ["Disponibilidade e responsabilidade", [
    "Trabalhamos para manter tudo no ar, mas pode haver pausas e falhas. Nada nestes termos tira os direitos que a lei garante a você como consumidor.",
  ]],
  ["Encerramento", [
    "Você pode excluir a conta quando quiser, em Conta, Excluir minha conta. Veja como em fitgen.pro/excluir-conta.",
  ]],
  ["Mudanças, lei e contato", [
    "Se os termos mudarem de forma importante, avisaremos antes. Vale a lei brasileira, no foro da sua cidade. Fale com a gente em suporte@fitgen.pro.",
  ]],
];

export default function TermsPage() {
  return <LegalPage title="Termos de uso" updated="25 de dezembro de 2026" sections={SECTIONS} />;
}
