/** Conversational onboarding: stable keys are also the API and encrypted draft contract. */
export type Answers = Record<string, string | string[]>;
export type Step = {
  key: string; section: string; question: string; hint?: string;
  kind: 'text' | 'number' | 'single' | 'multi' | 'date' | 'time';
  options?: { value: string; label: string }[]; optional?: boolean;
  unit?: string; min?: number; max?: number; placeholder?: string;
};
const options = (items: string[][]) => items.map(([value, label]) => ({ value, label }));
const basic = 'Sobre você', training = 'Seu treino', calm = 'Corpo e cabeça', nutrition = 'Sua alimentação';
/** Same limit as the server (`MIN_AGE`). */
export const MIN_AGE = 16;
export const onboardingSteps: Step[] = [
  { key: 'name', section: basic, question: 'Como você quer que eu te chame?', kind: 'text', max: 100, placeholder: 'Seu nome' },
  { key: 'goal', section: basic, question: 'O que você busca agora?', kind: 'single', options: options([['lose_weight','Perder gordura'],['gain_muscle','Ganhar massa muscular'],['maintain','Manter meu peso'],['gain_strength','Ganhar força'],['improve_health','Cuidar da minha saúde']]) },
  { key: 'gender', section: basic, question: 'Qual é o seu gênero?', kind: 'single', options: options([['male','Masculino'],['female','Feminino'],['other','Outro']]) },
  { key: 'birth_date', section: basic, question: 'Quando você nasceu?', kind: 'date', placeholder: 'DD/MM/AAAA' },
  { key: 'height', section: basic, question: 'Qual é a sua altura?', kind: 'number', unit: 'cm', min: 100, max: 250, placeholder: 'Ex.: 175' },
  { key: 'weight', section: basic, question: 'Quanto você pesa hoje?', kind: 'number', unit: 'kg', min: 30, max: 350, placeholder: 'Ex.: 72,5' },
  { key: 'experience', section: training, question: 'Como está sua experiência com os treinos?', kind: 'single', options: options([['beginner','Estou começando ou voltando'],['intermediate','Já treino com frequência'],['advanced','Tenho bastante experiência']]) },
  { key: 'days', section: training, question: 'Quais dias funcionam para você treinar?', hint: 'Escolha pelo menos um dia da sua semana.', kind: 'multi', min: 1, max: 7, options: options([['monday','Segunda'],['tuesday','Terça'],['wednesday','Quarta'],['thursday','Quinta'],['friday','Sexta'],['saturday','Sábado'],['sunday','Domingo']]) },
  { key: 'duration', section: training, question: 'Quanto tempo você tem por treino?', kind: 'single', options: options([['30','30 minutos'],['45','45 minutos'],['60','1 hora'],['90','1 hora e meia']]) },
  { key: 'location', section: training, question: 'Onde você vai treinar?', kind: 'single', options: options([['gym','Academia completa'],['home','Em casa, com halteres'],['bodyweight','Em casa, sem equipamentos']]) },
  { key: 'injuries', section: training, question: 'Tem alguma lesão ou limitação que eu deva considerar?', hint: 'Descreva os movimentos que precisa evitar ou pule se não houver.', kind: 'text', optional: true, max: 600, placeholder: 'Ex.: limitação no joelho direito' },
  { key: 'practices', section: calm, question: 'Quer incluir algo mais leve na semana?', hint: 'Sessões curtas, guiadas, nos dias sem treino.', kind: 'multi', optional: true, options: options([['yoga','Yoga'],['pilates','Pilates'],['meditation','Meditação']]) },
  { key: 'stress', section: calm, question: 'Como anda o estresse no seu dia a dia?', hint: 'Ajuda a dosar o esforço e o descanso do seu plano.', kind: 'single', options: options([['low','Tranquilo'],['medium','Vai e volta'],['high','Alto na maior parte do tempo']]) },
  { key: 'sleep', section: calm, question: 'E o sono?', kind: 'single', options: options([['good','Durmo bem'],['fair','Depende da noite'],['poor','Durmo mal ou pouco']]) },
  { key: 'diet_style', section: nutrition, question: 'Você segue algum estilo de alimentação?', kind: 'single', options: options([['classic','Como de tudo'],['vegetarian','Vegetariana'],['vegan','Vegana'],['pescatarian','Pescetariana'],['low_carb','Low carb']]) },
  { key: 'allergies', section: nutrition, question: 'Tem alguma alergia ou intolerância alimentar?', hint: 'Escreva todas as que o plano precisa respeitar.', kind: 'text', optional: true, max: 600, placeholder: 'Ex.: alergia a amendoim, intolerância à lactose' },
];
export function ageFromBirthDate(value: string, today = new Date()): number | undefined {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!m) return;
  const [, d, mo, y] = m.map(Number), date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return;
  return today.getFullYear() - y - (today.getMonth() < mo - 1 || (today.getMonth() === mo - 1 && today.getDate() < d) ? 1 : 0);
}
export function answerError(step: Step, value: string | string[] | undefined): string {
  if (value !== undefined && ((step.kind === 'multi' && !Array.isArray(value)) || (step.kind !== 'multi' && typeof value !== 'string'))) return 'Resposta inválida.';
  const empty = value === undefined || value === '' || (Array.isArray(value) && !value.length);
  if (empty) return step.optional ? '' : 'Responda para continuar.';
  if (step.kind === 'multi') {
    if (!Array.isArray(value) || value.some(v => !step.options?.some(o => o.value === v)) || new Set(value).size !== value.length) return 'Escolha as opções disponíveis.';
    if (value.length < (step.min ?? 0)) return `Escolha pelo menos ${step.min} opções.`;
    if (step.max && value.length > step.max) return `Escolha até ${step.max} opções.`;
    return '';
  }
  if (typeof value !== 'string') return 'Resposta inválida.';
  if (step.kind === 'single') return step.options?.some(o => o.value === value) ? '' : 'Escolha uma opção.';
  if (step.kind === 'number') {
    const num = /^\d+(?:[.,]\d+)?$/.test(value) ? Number(value.replace(',', '.')) : NaN;
    return Number.isFinite(num) && num >= (step.min ?? 0) && num <= (step.max ?? Infinity) ? '' : `Informe um valor entre ${step.min} e ${step.max} ${step.unit}.`;
  }
  if (step.kind === 'date') {
    const age = ageFromBirthDate(value);
    return age !== undefined && age >= MIN_AGE && age <= 100 ? '' : age !== undefined && age >= 0 && age < MIN_AGE ? `O FitGen é para maiores de ${MIN_AGE} anos.` : 'Informe uma data válida (DD/MM/AAAA).';
  }
  if (step.kind === 'time') return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? '' : 'Use o formato HH:MM, como 18:30.';
  return value.trim().length > 0 && value.length <= (step.max ?? 600) ? '' : `Use até ${step.max ?? 600} caracteres.`;
}
export function displayAnswer(step: Step, value: string | string[] | undefined): string {
  if (!value || (Array.isArray(value) && !value.length)) return 'Não informado';
  const label = (v: string) => step.options?.find(o => o.value === v)?.label ?? v;
  return Array.isArray(value) ? value.map(label).join(' · ') : `${label(value)}${step.unit ? ` ${step.unit}` : ''}`;
}
export function firstUnanswered(answers: Answers): number {
  const i = onboardingSteps.findIndex(step => !(step.key in answers) || !!answerError(step, answers[step.key]));
  return i < 0 ? onboardingSteps.length : i;
}
export function cleanAnswers(value: unknown): Answers {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(onboardingSteps.flatMap(s => {
    const v = (value as Answers)[s.key];
    return (typeof v === 'string' || Array.isArray(v)) && !answerError(s, v) ? [[s.key, v]] : [];
  }));
}

export type OnboardingMessage = { id: string; step: Step; role: 'coach' | 'user'; text: string; index: number };
/** Each bubble keeps its identity and height when the next question is appended. */
export function onboardingMessages(answers: Answers, index: number): OnboardingMessage[] {
  return onboardingSteps.slice(0, index + 1).flatMap((step, i): OnboardingMessage[] => [
    { id: `${step.key}.question`, step, role: 'coach', text: step.question, index: i },
    ...(i < index ? [{ id: `${step.key}.answer`, step, role: 'user' as const, text: displayAnswer(step, answers[step.key]), index: i }] : []),
  ]).reverse();
}
export function usesKeyboard(step: Step | undefined): boolean {
  return !!step && step.kind !== 'single' && step.kind !== 'multi';
}
