/*
 * Horário de abertura a partir da etiqueta opening_hours do OpenStreetMap (subconjunto comum da especificação):
 * "24/7", "Mo-Fr 08:00-18:00; Sa 08:00-13:00", "Mo-Su 07:00-12:00,14:00-20:00", "Mo,We,Fr 09:00-17:00",
 * "Su off", "22:00-02:00" (passa a meia-noite), "08:00-20:00" (todos os dias), "PH off" (feriados: ignorado).
 *
 * Regras separadas por ";" substituem as anteriores nos dias que nomeiam (como na especificação); uma regra
 * separada por "," e que começa com dias junta-se às anteriores. Meses, semanas, nascer do sol e outras formas
 * raras dão "desconhecido": mais vale dizer que não sabemos do que afirmar que está aberto.
 */

export type EstadoHorario =
  | { estado: 'aberto'; fechaEm: number | null; sempre: boolean }
  | { estado: 'fechado'; abreEm: number | null }
  | { estado: 'desconhecido' };

/** Intervalos por dia da semana (0 segunda a 6 domingo), em minutos desde a meia-noite desse dia (fim até 2880). */
export type Semana = [number, number][][];

const DIAS = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];
const NOMES_DIAS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];

function lerDias(s: string): number[] | null {
  const out = new Set<number>();
  for (const parte of s.split(',')) {
    const p = parte.trim();
    if (p === 'ph' || p === 'sh') continue;
    const m = /^([a-z]{2})(?:-([a-z]{2}))?$/.exec(p);
    if (!m) return null;
    const a = DIAS.indexOf(m[1]), b = m[2] ? DIAS.indexOf(m[2]) : a;
    if (a < 0 || b < 0) return null;
    for (let i = a; ; i = (i + 1) % 7) { out.add(i); if (i === b) break; }
  }
  return [...out];
}

function lerHoras(s: string): [number, number][] | null {
  const out: [number, number][] = [];
  for (const parte of s.split(',')) {
    const m = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/.exec(parte.trim());
    if (!m) return null;
    const a = +m[1] * 60 + +m[2];
    let b = +m[3] * 60 + +m[4];
    if (a > 24 * 60 || b > 48 * 60) return null;
    if (b <= a) b += 24 * 60;
    out.push([a, b]);
  }
  return out;
}

/** Lê a etiqueta. null quando não a percebemos. */
export function lerHorario(texto: string | null | undefined): Semana | null {
  const t = String(texto ?? '').trim().toLowerCase();
  if (!t) return null;
  if (t === '24/7' || t === 'mo-su 00:00-24:00' || t === '00:00-24:00') return Array.from({ length: 7 }, () => [[0, 1440] as [number, number]]);
  const semana: Semana = Array.from({ length: 7 }, () => []);
  let algum = false;
  for (const regraBruta of t.split(';')) {
    // Partes separadas por ", " (vírgula e espaço) que começam por dias são regras adicionais; "Mo,We" é uma lista de dias.
    const partes = regraBruta.split(/,\s+(?=(?:mo|tu|we|th|fr|sa|su|ph)\b)/);
    let primeira = true;
    for (const p0 of partes) {
      const p = p0.trim();
      if (!p) { primeira = false; continue; }
      const m = /^((?:(?:mo|tu|we|th|fr|sa|su|ph|sh)(?:-(?:mo|tu|we|th|fr|sa|su))?)(?:\s*,\s*(?:mo|tu|we|th|fr|sa|su|ph|sh)(?:-(?:mo|tu|we|th|fr|sa|su))?)*)?\s*(.*)$/.exec(p);
      if (!m) return null;
      const dias = m[1] ? lerDias(m[1].replace(/\s+/g, '')) : [0, 1, 2, 3, 4, 5, 6];
      if (!dias) return null;
      const resto = m[2].trim();
      if (m[1] && /^(ph|sh)$/.test(m[1].trim())) continue; // só feriados: ignorado
      let horas: [number, number][];
      if (resto === 'off' || resto === 'closed') horas = [];
      else if (resto === '' && m[1]) horas = [[0, 1440]];
      else { const h = lerHoras(resto); if (!h) return null; horas = h; }
      for (const d of dias) semana[d] = primeira ? [...horas] : [...semana[d], ...horas];
      algum = true;
      primeira = false;
    }
  }
  return algum ? semana : null;
}

/** Dia da semana (0 segunda) e minutos de uma data na hora do telefone. */
export const diaEMinuto = (d: Date): [number, number] => [(d.getDay() + 6) % 7, d.getHours() * 60 + d.getMinutes()];

/** Aberto ou fechado num momento (minutos absolutos da semana), com a próxima mudança. */
export function estadoEm(s: Semana, dia: number, minuto: number): EstadoHorario {
  const agora = dia * 1440 + minuto;
  const SEM = 7 * 1440;
  const intervalos: [number, number][] = [];
  s.forEach((hs, d) => hs.forEach(([a, b]) => { intervalos.push([d * 1440 + a, d * 1440 + b]); }));
  if (!intervalos.length) return { estado: 'fechado', abreEm: null };
  // Junta intervalos seguidos ou sobrepostos, também de um dia para o outro.
  intervalos.sort((x, y) => x[0] - y[0]);
  const j: [number, number][] = [];
  for (const iv of intervalos) { const u = j[j.length - 1]; if (u && iv[0] <= u[1]) u[1] = Math.max(u[1], iv[1]); else j.push([...iv]); }
  const total = j.reduce((acc, [a, b]) => acc + (b - a), 0);
  if (total >= SEM) return { estado: 'aberto', fechaEm: null, sempre: true };
  for (const k of [0, -SEM]) {
    for (const [a, b] of j) {
      if (agora >= a + k && agora < b + k) {
        // Fecha no fim deste intervalo, ou no do que continua no início da semana seguinte.
        let fim = b + k;
        if (fim >= SEM && j[0][0] <= fim - SEM) fim = Math.max(fim, SEM + j[0][1]);
        return { estado: 'aberto', fechaEm: fim - agora, sempre: false };
      }
    }
  }
  const prox = j.map(([a]) => (a > agora ? a - agora : a + SEM - agora)).sort((x, y) => x - y)[0];
  return { estado: 'fechado', abreEm: prox };
}

export function estadoAgora(texto: string | null | undefined, quando = new Date()): EstadoHorario {
  const s = lerHorario(texto);
  if (!s) return { estado: 'desconhecido' };
  const [d, m] = diaEMinuto(quando);
  return estadoEm(s, d, m);
}

const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Frase curta: "Aberto até às 18:00", "Fechado, abre às 08:00", "Aberto 24 horas", "Horário desconhecido". */
export function fraseHorario(e: EstadoHorario, quando = new Date()): string {
  const [dia, min] = diaEMinuto(quando);
  if (e.estado === 'desconhecido') return 'Horário desconhecido';
  if (e.estado === 'aberto') {
    if (e.sempre) return 'Aberto 24 horas';
    if (e.fechaEm == null) return 'Aberto';
    const fim = min + e.fechaEm;
    return e.fechaEm <= 30 ? `Aberto, fecha dentro de ${e.fechaEm} min` : `Aberto até às ${hhmm(fim)}${fim >= 1440 ? ' do dia seguinte' : ''}`;
  }
  if (e.abreEm == null) return 'Fechado';
  const inicio = min + e.abreEm;
  const diasDepois = Math.floor(inicio / 1440);
  const quandoAbre = diasDepois === 0 ? `às ${hhmm(inicio)}` : diasDepois === 1 ? `amanhã às ${hhmm(inicio)}` : `${NOMES_DIAS[(dia + diasDepois) % 7]} às ${hhmm(inicio)}`;
  return `Fechado, abre ${quandoAbre}`;
}

const DIA_PT: Record<string, string> = { mo: 'seg', tu: 'ter', we: 'qua', th: 'qui', fr: 'sex', sa: 'sáb', su: 'dom', ph: 'feriados' };

/** A etiqueta em português corrente: "Mo-Sa 07:00-19:00; Su off" passa a "seg a sáb, 07:00 às 19:00; dom, fechado". */
export function descreverHorario(texto: string | null | undefined): string {
  const t = String(texto ?? '').trim();
  if (!t) return '';
  if (t === '24/7') return 'Aberto 24 horas';
  return t.split(';').map((regra) => regra.trim()
    .replace(/\b(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})/g, '$1 às $2')
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\s*-\s*(Mo|Tu|We|Th|Fr|Sa|Su)\b/g, (_m, a: string, b: string) => `${DIA_PT[a.toLowerCase()]} a ${DIA_PT[b.toLowerCase()]}`)
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, (d: string) => DIA_PT[d.toLowerCase()])
    .replace(/\b(off|closed)\b/gi, 'fechado')
    .replace(/^((?:seg|ter|qua|qui|sex|sáb|dom|feriados)(?:\s*(?:a|,)\s*(?:seg|ter|qua|qui|sex|sáb|dom|feriados))*)\s+/, '$1, '))
    .filter(Boolean).join('; ');
}
