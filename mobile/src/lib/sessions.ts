/**
 * Guided sessions that are not lifting: short pauses (breathing, mobility, stretching) and longer practices
 * (yoga, pilates, meditation). Part of the plan on rest days and of the check-in's suggestions.
 * They run on the phone; a finished one goes to the history (lib/practices.ts). The server knows these ids
 * (backend/app/modules/training/application/practices.py) and picks which one fits each day without a workout.
 */
import type { CoverName } from '@/components/cinematic';

export type SessionId =
  | 'respiracao' | 'mobilidade' | 'alongamento' | 'despertar'
  | 'yoga' | 'yoganoite' | 'pilates' | 'postura' | 'meditar' | 'meditarnoite';

/** Which shelf a session sits on: the short pauses, or one of the practices. */
export type SessionKind = 'pausa' | 'yoga' | 'pilates' | 'meditacao';

export type SessionStep = { title: string; cue: string; seconds: number };

/** Box breathing: in, hold, out, hold, for `rounds` rounds. */
export type BreathPattern = { inhale: number; hold: number; exhale: number; holdOut: number; rounds: number };

export type Session = {
  id: SessionId;
  kind: SessionKind;
  title: string;
  /** One line under the title. */
  caption: string;
  cover: CoverName;
  steps?: SessionStep[];
  breath?: BreathPattern;
};

export const SESSIONS: Record<SessionId, Session> = {
  respiracao: {
    id: 'respiracao',
    kind: 'pausa',
    title: 'Respirar',
    caption: 'Respiração quadrada para acalmar a cabeça',
    cover: 'respirar',
    breath: { inhale: 4, hold: 4, exhale: 4, holdOut: 4, rounds: 18 },
  },
  mobilidade: {
    id: 'mobilidade',
    kind: 'pausa',
    title: 'Mobilidade',
    caption: 'Solta o corpo sem cansar',
    cover: 'casa',
    steps: [
      { title: 'Círculos de pescoço', cue: 'Devagar, cinco para cada lado. Ombros soltos.', seconds: 60 },
      { title: 'Rotação de ombros', cue: 'Círculos grandes para trás, depois para a frente.', seconds: 75 },
      { title: 'Gato e vaca', cue: 'De quatro apoios, arredonde e estenda a coluna com a respiração.', seconds: 75 },
      { title: 'Agulha', cue: 'De quatro apoios, passe um braço por baixo do corpo e gire o tronco. Troque o lado na metade.', seconds: 75 },
      { title: 'Quadril 90/90', cue: 'Sente-se com as duas pernas dobradas em 90 graus. Gire os joelhos de um lado para o outro.', seconds: 75 },
      { title: 'Avanço com rotação', cue: 'Passo à frente, mão no chão, gire o tronco e leve o braço ao alto. Troque o lado na metade.', seconds: 90 },
      { title: 'Agachamento profundo', cue: 'Desça e fique, calcanhares no chão. Use um apoio se precisar.', seconds: 75 },
      { title: 'Tornozelos', cue: 'Círculos com cada pé, depois sobe e desce na ponta dos pés.', seconds: 75 },
    ],
  },
  alongamento: {
    id: 'alongamento',
    kind: 'pausa',
    title: 'Alongamento',
    caption: 'Para depois do treino ou para o fim do dia',
    cover: 'mobilidade',
    steps: [
      { title: 'Posterior de coxa', cue: 'Sente-se com as pernas esticadas. Leve o peito em direção aos joelhos, sem forçar.', seconds: 60 },
      { title: 'Quadríceps', cue: 'Em pé, segure o pé atrás. Troque o lado na metade.', seconds: 60 },
      { title: 'Flexor do quadril', cue: 'Um joelho no chão, empurre o quadril para a frente. Troque o lado na metade.', seconds: 60 },
      { title: 'Glúteo', cue: 'De costas, cruze um tornozelo sobre o joelho e puxe a perna. Troque o lado na metade.', seconds: 60 },
      { title: 'Peito', cue: 'Antebraço na parede, gire o corpo para o lado oposto. Troque o lado na metade.', seconds: 60 },
      { title: 'Ombro', cue: 'Cruze um braço na frente do peito e segure com o outro. Troque o lado na metade.', seconds: 60 },
      { title: 'Tríceps', cue: 'Mão atrás da cabeça, puxe o cotovelo com a outra mão. Troque o lado na metade.', seconds: 60 },
      { title: 'Postura da criança', cue: 'Joelhos no chão, braços à frente. Solte o peso e respire.', seconds: 60 },
    ],
  },
  despertar: {
    id: 'despertar',
    kind: 'pausa',
    title: 'Despertar',
    caption: 'Cinco minutos para começar o dia',
    cover: 'arlivre',
    steps: [
      { title: 'Respire fundo', cue: 'Em pé, inspire pelo nariz em quatro tempos e solte devagar pela boca.', seconds: 50 },
      { title: 'Alcance o alto', cue: 'Braços para cima, cresça na ponta dos pés.', seconds: 50 },
      { title: 'Inclinação lateral', cue: 'Um braço por cima da cabeça, incline para o lado. Alterne.', seconds: 50 },
      { title: 'Rotação de tronco', cue: 'Pés firmes, gire o tronco de um lado para o outro, braços soltos.', seconds: 50 },
      { title: 'Agachamento lento', cue: 'Desça em três tempos, suba em um.', seconds: 50 },
      { title: 'Panturrilhas', cue: 'Suba e desça na ponta dos pés, devagar.', seconds: 50 },
    ],
  },

  yoga: {
    id: 'yoga',
    kind: 'yoga',
    title: 'Yoga fluxo',
    caption: 'Um fluxo suave para acordar o corpo inteiro',
    cover: 'yoga',
    steps: [
      { title: 'Chegue no tapete', cue: 'Sente-se com a coluna longa. Respire pelo nariz, devagar.', seconds: 60 },
      { title: 'Gato e vaca', cue: 'De quatro apoios. Inspire e abra o peito, solte o ar e arredonde as costas.', seconds: 60 },
      { title: 'Cachorro olhando para baixo', cue: 'Quadril para o alto, calcanhares em direção ao chão. Pedale os pés.', seconds: 60 },
      { title: 'Avanço baixo, lado direito', cue: 'Pé direito entre as mãos, joelho de trás no chão. Braços ao alto.', seconds: 60 },
      { title: 'Avanço baixo, lado esquerdo', cue: 'Troque o lado. Quadril afundando, peito aberto.', seconds: 60 },
      { title: 'Guerreiro II, lado direito', cue: 'Pernas afastadas, joelho da frente dobrado. Braços longos, olhar para a mão da frente.', seconds: 60 },
      { title: 'Guerreiro II, lado esquerdo', cue: 'Troque o lado. Ombros baixos, respiração calma.', seconds: 60 },
      { title: 'Postura da cadeira', cue: 'Pés juntos, sente numa cadeira imaginária. Braços ao alto.', seconds: 45 },
      { title: 'Prancha', cue: 'Mãos sob os ombros, corpo em linha. Respire.', seconds: 45 },
      { title: 'Cobra', cue: 'De barriga para baixo, mãos ao lado do peito. Erga o peito sem forçar a lombar.', seconds: 45 },
      { title: 'Postura da criança', cue: 'Joelhos afastados, testa no chão, braços à frente.', seconds: 60 },
      { title: 'Torção deitada', cue: 'De costas, leve os joelhos para um lado e olhe para o outro. Troque na metade.', seconds: 90 },
      { title: 'Descanso final', cue: 'De costas, braços soltos, palmas para cima. Só respire.', seconds: 120 },
    ],
  },
  yoganoite: {
    id: 'yoganoite',
    kind: 'yoga',
    title: 'Yoga para dormir',
    caption: 'Posturas lentas para desacelerar no fim do dia',
    cover: 'yoganoite',
    steps: [
      { title: 'Respiração longa', cue: 'Na posição que preferir. Solte o ar mais devagar do que puxou.', seconds: 60 },
      { title: 'Postura da criança', cue: 'Testa apoiada, braços ao lado do corpo. Deixe o peso cair.', seconds: 90 },
      { title: 'Borboleta deitada', cue: 'De costas, solas dos pés juntas, joelhos abertos. Mãos na barriga.', seconds: 90 },
      { title: 'Abraço nos joelhos', cue: 'Traga os joelhos ao peito e balance devagar de um lado para o outro.', seconds: 60 },
      { title: 'Torção deitada', cue: 'Joelhos para um lado, braços abertos. Troque na metade.', seconds: 90 },
      { title: 'Pernas na parede', cue: 'Deite perto da parede e apoie as pernas nela. Braços soltos.', seconds: 120 },
      { title: 'Descanso final', cue: 'Corpo pesado, rosto solto. Fique o tempo que quiser.', seconds: 120 },
    ],
  },
  pilates: {
    id: 'pilates',
    kind: 'pilates',
    title: 'Pilates de solo',
    caption: 'Centro forte, movimento controlado',
    cover: 'pilates',
    steps: [
      { title: 'Respiração lateral', cue: 'De costas, joelhos dobrados. Mãos nas costelas: inspire abrindo para os lados.', seconds: 60 },
      { title: 'Ponte', cue: 'Suba o quadril vértebra por vértebra e desça do mesmo jeito.', seconds: 60 },
      { title: 'O cem', cue: 'Cabeça e ombros elevados, pernas no alto. Bata os braços: cinco tempos inspirando, cinco soltando.', seconds: 60 },
      { title: 'Rolamento para cima', cue: 'Braços acima da cabeça, enrole o corpo até sentar e volte devagar.', seconds: 60 },
      { title: 'Círculos com a perna', cue: 'Uma perna para o alto, desenhe círculos pequenos. Troque na metade.', seconds: 60 },
      { title: 'Alongamento de uma perna', cue: 'Cabeça elevada, puxe um joelho ao peito e estenda a outra perna. Alterne.', seconds: 60 },
      { title: 'Elevação lateral de perna', cue: 'De lado no chão, suba e desça a perna de cima sem mexer o quadril. Troque na metade.', seconds: 60 },
      { title: 'Natação', cue: 'De barriga para baixo, braço e perna opostos sobem em pequenos movimentos.', seconds: 45 },
      { title: 'Prancha', cue: 'Antebraços no chão, umbigo para dentro, corpo em linha.', seconds: 45 },
      { title: 'Alongamento da coluna', cue: 'Sente-se com as pernas afastadas. Leve as mãos à frente, crescendo a coluna.', seconds: 60 },
    ],
  },
  postura: {
    id: 'postura',
    kind: 'pilates',
    title: 'Pilates para a postura',
    caption: 'Costas abertas e ombros no lugar',
    cover: 'postura',
    steps: [
      { title: 'Coluna neutra', cue: 'De costas, joelhos dobrados. Encontre o meio entre encostar e arquear a lombar.', seconds: 60 },
      { title: 'Ponte com braços', cue: 'Suba o quadril e leve os braços acima da cabeça. Desça devagar.', seconds: 60 },
      { title: 'Abertura de livro', cue: 'De lado no chão, joelhos dobrados. Abra o braço de cima para o outro lado. Troque na metade.', seconds: 90 },
      { title: 'Cisne', cue: 'De barriga para baixo, antebraços no chão. Erga o peito com as costas, não com os braços.', seconds: 60 },
      { title: 'Asas', cue: 'Ainda de barriga para baixo, puxe as escápulas para baixo e erga os braços um pouco.', seconds: 60 },
      { title: 'Gato e vaca', cue: 'De quatro apoios, mova a coluna com a respiração.', seconds: 60 },
      { title: 'Postura da criança', cue: 'Solte as costas. Respire para dentro delas.', seconds: 60 },
    ],
  },
  meditar: {
    id: 'meditar',
    kind: 'meditacao',
    title: 'Meditar',
    caption: 'Dez minutos de atenção na respiração',
    cover: 'meditar',
    steps: [
      { title: 'Chegue', cue: 'Sente-se com a coluna longa. O celular vibra quando for hora de mudar.', seconds: 60 },
      { title: 'Perceba o corpo', cue: 'Note onde o corpo toca o chão. Solte os ombros e o rosto.', seconds: 90 },
      { title: 'Siga a respiração', cue: 'Sinta o ar entrando e saindo pelo nariz. Não mude nada.', seconds: 120 },
      { title: 'Conte até dez', cue: 'Conte cada vez que soltar o ar. Chegou a dez, ou se perdeu, recomece do um.', seconds: 120 },
      { title: 'Quando a mente for embora', cue: 'É normal. Perceba para onde ela foi e volte para a respiração, com gentileza.', seconds: 90 },
      { title: 'Escute', cue: 'Abra a atenção para os sons ao redor, sem dar nome a eles.', seconds: 60 },
      { title: 'Volte devagar', cue: 'Mexa as mãos e os pés. Abra os olhos quando quiser.', seconds: 60 },
    ],
  },
  meditarnoite: {
    id: 'meditarnoite',
    kind: 'meditacao',
    title: 'Meditar para dormir',
    caption: 'Uma viagem lenta pelo corpo, dos pés à cabeça',
    cover: 'meditarnoite',
    steps: [
      { title: 'Deite', cue: 'De costas, braços ao lado do corpo. Deixe o colchão segurar todo o peso.', seconds: 60 },
      { title: 'Três respirações longas', cue: 'Puxe o ar pelo nariz e solte bem devagar pela boca.', seconds: 60 },
      { title: 'Pés e pernas', cue: 'Leve a atenção aos pés. Solte. Suba para as pernas e solte também.', seconds: 120 },
      { title: 'Quadril e barriga', cue: 'Sinta a barriga subir e descer. Nada para fazer.', seconds: 90 },
      { title: 'Costas e ombros', cue: 'Deixe as costas afundarem. Os ombros se afastam das orelhas.', seconds: 90 },
      { title: 'Braços e mãos', cue: 'Braços pesados, mãos abertas, dedos soltos.', seconds: 90 },
      { title: 'Rosto', cue: 'Solte a testa, os olhos, a mandíbula, a língua.', seconds: 90 },
      { title: 'O corpo inteiro', cue: 'Sinta o corpo todo de uma vez, pesado e quente. Pode dormir.', seconds: 120 },
    ],
  },
};

/** The week's sessions this version of the app can play. */
export function knownPractices(practices: Record<string, string> | null | undefined): Record<string, SessionId> {
  return Object.fromEntries(Object.entries(practices ?? {}).filter((entry): entry is [string, SessionId] => Object.hasOwn(SESSIONS, entry[1])));
}

/** Done with the eyes closed or away from the screen: the phone's tap says when to look. */
export const isRestful = (s: Session) => s.kind === 'meditacao' || s.id === 'yoganoite' || !!s.breath;

export const SESSION_LIST = [SESSIONS.respiracao, SESSIONS.mobilidade, SESSIONS.alongamento, SESSIONS.despertar];

/** The short pauses that fit this hour: waking up is for the morning, stretching for the rest of the day. */
export function pausesFor(hour: number) {
  const early = hour >= 4 && hour < 12;
  return early ? [SESSIONS.despertar, SESSIONS.mobilidade, SESSIONS.respiracao] : [SESSIONS.respiracao, SESSIONS.alongamento, SESSIONS.mobilidade];
}

/** Yoga, pilates and meditation, in the order they show on the Movimento shelf. */
export const PRACTICE_LIST = [SESSIONS.yoga, SESSIONS.pilates, SESSIONS.meditar, SESSIONS.yoganoite, SESSIONS.postura, SESSIONS.meditarnoite];

export const KIND_LABELS: Record<SessionKind, string> = { pausa: 'Pausa', yoga: 'Yoga', pilates: 'Pilates', meditacao: 'Meditação' };

export function breathCycle(b: BreathPattern) {
  return b.inhale + b.hold + b.exhale + b.holdOut;
}

/** Total length in seconds. */
export function sessionSeconds(s: Session) {
  if (s.breath) return breathCycle(s.breath) * s.breath.rounds;
  return (s.steps ?? []).reduce((sum, step) => sum + step.seconds, 0);
}

export function sessionMinutes(s: Session) {
  return Math.max(1, Math.round(sessionSeconds(s) / 60));
}

/** "Respirar, 5 min" */
export function sessionLabel(s: Session) {
  return `${s.title}, ${sessionMinutes(s)} min`;
}

export type BreathPhase = { label: string; /** Seconds left in this phase. */ left: number; /** Circle size the phase ends at, 0–1. */ to: number; duration: number };

/** Which breathing phase `elapsed` seconds fall in. */
export function breathPhase(b: BreathPattern, elapsed: number): BreathPhase {
  const t = elapsed % breathCycle(b);
  const phases = [
    { label: 'Inspire', duration: b.inhale, to: 1 },
    { label: 'Segure', duration: b.hold, to: 1 },
    { label: 'Solte o ar', duration: b.exhale, to: 0 },
    { label: 'Segure', duration: b.holdOut, to: 0 },
  ];
  let start = 0;
  for (const phase of phases) {
    if (t < start + phase.duration) return { ...phase, left: start + phase.duration - t };
    start += phase.duration;
  }
  return { ...phases[0], left: phases[0].duration };
}

/** Which step `elapsed` seconds fall in, or null once the session is over. */
export function stepAt(steps: SessionStep[], elapsed: number): { index: number; left: number } | null {
  let start = 0;
  for (let index = 0; index < steps.length; index++) {
    const end = start + steps[index].seconds;
    if (elapsed < end) return { index, left: end - elapsed };
    start = end;
  }
  return null;
}

/** Seconds from the start of the session to the start of step `index`. */
export function stepStart(steps: SessionStep[], index: number) {
  return steps.slice(0, index).reduce((sum, step) => sum + step.seconds, 0);
}
