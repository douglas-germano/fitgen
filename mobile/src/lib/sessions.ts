/**
 * Short guided sessions (breathing, mobility, stretching): movement that is not lifting, part of the plan
 * on rest days and of the check-in's suggestions. Everything runs on the phone; nothing goes to the server.
 */
import type { CoverName } from '@/components/cinematic';

export type SessionId = 'respiracao' | 'mobilidade' | 'alongamento' | 'despertar';

export type SessionStep = { title: string; cue: string; seconds: number };

/** Box breathing: in, hold, out, hold, for `rounds` rounds. */
export type BreathPattern = { inhale: number; hold: number; exhale: number; holdOut: number; rounds: number };

export type Session = {
  id: SessionId;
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
    title: 'Respirar',
    caption: 'Respiração quadrada para acalmar a cabeça',
    cover: 'respirar',
    breath: { inhale: 4, hold: 4, exhale: 4, holdOut: 4, rounds: 18 },
  },
  mobilidade: {
    id: 'mobilidade',
    title: 'Mobilidade',
    caption: 'Solta o corpo sem cansar',
    cover: 'casa',
    steps: [
      { title: 'Círculos de pescoço', cue: 'Devagar, cinco para cada lado. Ombros soltos.', seconds: 60 },
      { title: 'Rotação de ombros', cue: 'Círculos grandes para trás, depois para a frente.', seconds: 75 },
      { title: 'Gato e vaca', cue: 'De quatro apoios, arredonde e estenda a coluna com a respiração.', seconds: 75 },
      { title: 'Agulha', cue: 'De quatro apoios, passe um braço por baixo do corpo e gire o tronco. Troque o lado na metade.', seconds: 75 },
      { title: 'Quadril 90/90', cue: 'Sentado, as duas pernas dobradas em 90 graus. Gire os joelhos de um lado para o outro.', seconds: 75 },
      { title: 'Avanço com rotação', cue: 'Passo à frente, mão no chão, gire o tronco e leve o braço ao alto. Troque o lado na metade.', seconds: 90 },
      { title: 'Agachamento profundo', cue: 'Desça e fique, calcanhares no chão. Use um apoio se precisar.', seconds: 75 },
      { title: 'Tornozelos', cue: 'Círculos com cada pé, depois sobe e desce na ponta dos pés.', seconds: 75 },
    ],
  },
  alongamento: {
    id: 'alongamento',
    title: 'Alongamento',
    caption: 'Para depois do treino ou para o fim do dia',
    cover: 'mobilidade',
    steps: [
      { title: 'Posterior de coxa', cue: 'Sentado, pernas esticadas. Leve o peito em direção aos joelhos, sem forçar.', seconds: 60 },
      { title: 'Quadríceps', cue: 'Em pé, segure o pé atrás. Troque o lado na metade.', seconds: 60 },
      { title: 'Flexor do quadril', cue: 'Um joelho no chão, empurre o quadril para a frente. Troque o lado na metade.', seconds: 60 },
      { title: 'Glúteo', cue: 'Deitado, cruze um tornozelo sobre o joelho e puxe a perna. Troque o lado na metade.', seconds: 60 },
      { title: 'Peito', cue: 'Antebraço na parede, gire o corpo para o lado oposto. Troque o lado na metade.', seconds: 60 },
      { title: 'Ombro', cue: 'Cruze um braço na frente do peito e segure com o outro. Troque o lado na metade.', seconds: 60 },
      { title: 'Tríceps', cue: 'Mão atrás da cabeça, puxe o cotovelo com a outra mão. Troque o lado na metade.', seconds: 60 },
      { title: 'Postura da criança', cue: 'Joelhos no chão, braços à frente. Solte o peso e respire.', seconds: 60 },
    ],
  },
  despertar: {
    id: 'despertar',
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
};

export const SESSION_LIST = [SESSIONS.respiracao, SESSIONS.mobilidade, SESSIONS.alongamento, SESSIONS.despertar];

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
