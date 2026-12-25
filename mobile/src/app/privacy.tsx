import { View } from 'react-native';

import { SCREEN_COLUMN } from '@/components/grouped';
import { LargeTitle, Page, Text, TopBar } from '@/components/ui';
import { Spacing } from '@/constants/theme';

// Same text as frontend/src/app/privacidade/page.tsx: change both together.
const SECTIONS: [title: string, paragraphs: string[]][] = [
  ["Quem cuida dos seus dados", [
    "O FitGen (fitgen.pro) é o responsável pelos dados tratados no app e no site. Para qualquer assunto de privacidade, escreva para suporte@fitgen.pro.",
  ]],
  ["O que guardamos", [
    "Conta: nome, email, foto e, se você usar, a identificação do login com Google ou Apple. A senha fica guardada só em forma cifrada.",
    "Corpo e saúde: idade ou data de nascimento, sexo, altura, peso, medidas, lesões e limitações, restrições alimentares, objetivo e o que você contar no cadastro sobre sono e estresse.",
    "Rotina: treinos, séries e cargas, atividades ao ar livre, sessões de yoga, pilates e meditação, refeições, água, cardápios e fotos de progresso.",
    "Conversas e comunidade: o que você escreve para o Otto, publicações, comentários, mensagens, clubes e amizades.",
    "Pagamento: plano, datas e situação da assinatura. Os dados do cartão ficam com a loja ou com a Stripe e nunca passam por nós.",
    "Aparelho e uso: modelo, versão do app, fuso horário, endereço de internet, telas abertas e erros.",
  ]],
  ["Para que usamos", [
    "Para montar seus treinos e cardápios, responder no Otto, mostrar seu progresso, enviar os lembretes que você ligar, manter a comunidade segura, cuidar da assinatura e corrigir falhas.",
    "Dados de saúde são usados apenas para fazer o app funcionar para você, com o seu consentimento ao informá-los. Não vendemos dados e não os usamos para anúncios.",
  ]],
  ["Inteligência artificial", [
    "Treinos, cardápios, estimativas de refeição e respostas do Otto são criados com modelos de inteligência artificial de terceiros. Enviamos a eles o necessário para a resposta: por exemplo seu nome, objetivo, medidas, limitações, registros recentes, o que você escreveu e a foto da refeição. Seu email não é enviado.",
    "Textos e fotos publicados na comunidade podem passar por uma verificação automática antes de aparecer.",
  ]],
  ["Localização", [
    "Ao gravar uma corrida, caminhada ou pedal, o app usa sua localização precisa para medir a distância e desenhar o trajeto. Com sua permissão, isso continua com a tela bloqueada. O trajeto fica só no seu histórico: não vai para a comunidade nem para a inteligência artificial.",
  ]],
  ["Apple Saúde e Conexão Saúde", [
    "A conexão é opcional. Você escolhe o que o FitGen pode ler e gravar. Treinos e pesos dos últimos 90 dias são copiados para a sua conta e atualizados enquanto o app estiver em uso. Desconectar interrompe novas cópias; o que já foi importado continua no FitGen até você apagar. Esses dados nunca são usados para publicidade.",
  ]],
  ["Com quem dividimos", [
    "Só com empresas que fazem o serviço funcionar: hospedagem e armazenamento (Railway e Cloudflare), inteligência artificial (OpenRouter e os modelos usados por ela), pagamentos (Stripe, Google, Apple e RevenueCat), envio de email (Brevo), notificações (Google e Apple), registro de erros (Sentry) e medição de uso (PostHog).",
    "Algumas ficam fora do Brasil. Também podemos entregar dados quando a lei obrigar.",
  ]],
  ["O que os outros veem", [
    "Na comunidade, as pessoas veem seu nome, sua foto e o que você publicar. Em Privacidade da comunidade você decide quem vê seu perfil e o que é publicado sozinho. Suas medidas, refeições, fotos de progresso e conversas com o Otto não aparecem para ninguém.",
  ]],
  ["Por quanto tempo", [
    "Guardamos os dados enquanto a conta existir. Quando você a exclui, eles são apagados na hora do sistema. Cópias de segurança e registros que a lei manda guardar, como os de pagamento, saem depois do prazo de cada um.",
  ]],
  ["Seus direitos", [
    "Pela Lei Geral de Proteção de Dados, você pode pedir acesso, correção, cópia ou exclusão dos seus dados, retirar o consentimento e saber com quem foram divididos. Boa parte disso está no próprio app, em Conta. Para o restante, escreva para suporte@fitgen.pro.",
  ]],
  ["Segurança e idade mínima", [
    "Usamos conexão cifrada, acesso restrito e sessões que podem ser encerradas. Nenhum sistema é infalível: se algo afetar seus dados, avisaremos você. O FitGen é para pessoas a partir de 16 anos.",
  ]],
  ["Mudanças", [
    "Se esta política mudar de forma importante, avisaremos no app ou por email.",
  ]],
];

export default function PrivacyScreen() {
  return (
    <Page topBar={<TopBar back />} contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.six }}>
      <View style={{ gap: Spacing.two }}>
        <LargeTitle title="Política de privacidade" />
        <Text variant="caption">Atualizado em 25 de dezembro de 2026</Text>
      </View>
      {SECTIONS.map(([title, paragraphs]) => (
        <View key={title} style={{ gap: Spacing.three }}>
          <Text font="display" accessibilityRole="header" style={{ fontSize: 20, lineHeight: 26 }}>{title}</Text>
          {paragraphs.map((text) => <Text key={text} muted selectable style={{ fontSize: 15, lineHeight: 23 }}>{text}</Text>)}
        </View>
      ))}
    </Page>
  );
}
