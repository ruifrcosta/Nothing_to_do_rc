/// <reference types="jest" />
/**
 * Revisão das apps do lote B (31/12/2026): Lixo e ordem das Notas, atrasadas das Tarefas, feriados e vista Lista do
 * Calendário, filtros do Correio, Libertar espaço dos Ficheiros, sesta e voltas do Relógio, cartões de cliente da
 * Carteira (EAN-13 e Code 128), pesquisa e guardadas do Catálogo, e as ferramentas novas do FDAIE.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DIAS_LIXO, diasAteSair, lixoValido, ordenarNotas, paraLixo, prazoLixo, purgarLixo, tirarDoLixo, tituloCopia,
} from '@nothing/app-notas/logic';
import { overdue, priorityText, reschedule, searchTasks } from '@nothing/app-tarefas/views';
import { newTask, type Task } from '@nothing/app-tarefas/store';
import { feriadoEm, feriadosDoAno, feriadosEntre, pascoa, proximoFeriado } from '@nothing/services/agenda/feriados';
import { agenda, alternarCalendario, cobre, filtrarCalendarios, tituloDia } from '@nothing/app-agenda/logic';
import { contagens, corresponde, filtrar, porDia, vazio } from '@nothing/app-correio/caixa';
import { alternar, maiores, somaTamanho, tipoDe } from '@nothing/app-ficheiros/logic';
import {
  cleanRecentTimers, lapRows, lapsText, napAt, nextLapOrder, rememberTimer, shortDuration, sortLaps,
} from '@nothing/app-relogio/logic';
import {
  CODE128, barras, barrasCode128, barrasEan13, blocos, cartoesValidos, digitoEan, eanValido, marcarUso, numeroLegivel, ordenarCartoes,
  problemaNumero, procurarCartoes, sugerirFormato, valoresCode128, type Cartao,
} from '@nothing/app-carteira/codigos';
import { alternarGuardada, chaveApi, guardadas, procurarApis } from '@nothing/app-catalogo/logic';
import { getTool, runTool } from '@nothing/services/agente/tools';

jest.mock('react-native-webview', () => ({ WebView: 'WebView', default: 'WebView' }));

const DIA = 86400000;

describe('Notas: Lixo, ordem e cópias', () => {
  const n = (id: string, p: Partial<{ title: string; body: string; createdAt: number; updatedAt: number }> = {}) => ({ id, title: '', body: '', createdAt: 0, updatedAt: 0, ...p });

  it('põe no Lixo a mais recente primeiro, sem repetir, e tira o que passou de 30 dias', () => {
    let l = paraLixo([], n('a'), 1000);
    l = paraLixo(l, n('b'), 2000);
    l = paraLixo(l, n('a'), 3000);
    expect(l.map((x) => x.nota.id)).toEqual(['a', 'b']);
    expect(purgarLixo(l, 2000 + DIAS_LIXO * DIA).map((x) => x.nota.id)).toEqual(['a']);
    const r = tirarDoLixo(l, 'b');
    expect(r.nota?.id).toBe('b');
    expect(r.lixo.map((x) => x.nota.id)).toEqual(['a']);
    expect(tirarDoLixo(l, 'zz').nota).toBeNull();
  });

  it('diz quantos dias faltam e aceita só entradas válidas do armazenamento', () => {
    expect(diasAteSair(0, 0)).toBe(30);
    expect(prazoLixo(0, 29 * DIA + 1)).toBe('Sai do Lixo amanhã');
    expect(prazoLixo(0, 31 * DIA)).toBe('Sai hoje do Lixo');
    expect(prazoLixo(0, 10 * DIA)).toBe('Sai do Lixo daqui a 20 dias');
    expect(lixoValido([{ nota: { id: 'x' }, apagadaEm: 1 }, { nota: {}, apagadaEm: 2 }, null, 'x'])).toHaveLength(1);
    expect(lixoValido('nada')).toEqual([]);
  });

  it('ordena por edição, criação ou título natural sem acentos', () => {
    const l = [n('1', { title: 'Zebra', createdAt: 3, updatedAt: 1 }), n('2', { title: 'Água 10', createdAt: 1, updatedAt: 3 }), n('3', { title: 'água 2', createdAt: 2, updatedAt: 2 })];
    expect(ordenarNotas(l, 'editada').map((x) => x.id)).toEqual(['2', '3', '1']);
    expect(ordenarNotas(l, 'criada').map((x) => x.id)).toEqual(['1', '3', '2']);
    expect(ordenarNotas(l, 'titulo').map((x) => x.id)).toEqual(['3', '2', '1']);
    expect(ordenarNotas([n('a', { body: '[ ] beta' }), n('b', { body: '# alfa' })], 'titulo').map((x) => x.id)).toEqual(['b', 'a']);
  });

  it('dá à cópia um título que ainda não existe', () => {
    expect(tituloCopia('Compras', [])).toBe('Compras (cópia)');
    expect(tituloCopia('Compras', ['Compras (cópia)'])).toBe('Compras (cópia 2)');
    expect(tituloCopia('Compras (cópia)', ['Compras (cópia)', 'Compras (cópia 2)'])).toBe('Compras (cópia 3)');
    expect(tituloCopia('', [])).toBe('Nota (cópia)');
  });
});

describe('Tarefas: atrasadas e prioridade', () => {
  const t = (p: Partial<Task>): Task => ({ ...newTask(), ...p });
  it('passa as atrasadas para hoje mantendo a hora, e devolve as anteriores', () => {
    const list = [t({ id: 'a', title: 'A', due: '2026-12-28', time: '09:00' }), t({ id: 'b', title: 'B', due: '2026-12-31' }), t({ id: 'c', title: 'C', due: '2026-12-01', done: true })];
    expect(overdue(list, '2026-12-31').map((x) => x.id)).toEqual(['a']);
    const r = reschedule(list, ['a', 'b', 'c'], '2026-12-31');
    expect(r.changed).toEqual([expect.objectContaining({ id: 'a', due: '2026-12-31', time: '09:00' })]);
    expect(r.before[0].due).toBe('2026-12-28');
  });
  it('mostra a prioridade por nome e procura sem acentos', () => {
    expect([0, 1, 2, 3].map(priorityText)).toEqual(['', 'baixa', 'média', 'alta']);
    expect(searchTasks([t({ id: 'x', title: 'Ligar à Mãe' })], 'mae lig').map((x) => x.id)).toEqual(['x']);
  });
});

describe('Calendário: feriados de Angola e vista Lista', () => {
  it('calcula a Páscoa e os feriados móveis', () => {
    expect(pascoa(2026)).toEqual({ m: 4, d: 5 });
    expect(pascoa(2027)).toEqual({ m: 3, d: 28 });
    expect(pascoa(2024)).toEqual({ m: 3, d: 31 });
    const f26 = feriadosDoAno(2026);
    expect(f26).toHaveLength(12);
    expect(f26.find((f) => f.nome === 'Dia do Carnaval')?.data).toBe('2026-02-17');
    expect(f26.find((f) => f.nome === 'Sexta-feira Santa')?.data).toBe('2026-04-03');
    expect(f26.map((f) => f.data)).toEqual([...f26.map((f) => f.data)].sort());
  });
  it('responde a um dia, a um intervalo e ao próximo', () => {
    expect(feriadoEm('2026-11-11')?.nome).toBe('Dia da Independência Nacional');
    expect(feriadoEm('2026-11-12')).toBeNull();
    expect(feriadosEntre('2026-12-20', '2027-01-05').map((f) => f.data)).toEqual(['2026-12-25', '2027-01-01']);
    expect(proximoFeriado('2026-12-31')).toEqual(expect.objectContaining({ data: '2027-01-01', dias: 1 }));
    expect(proximoFeriado('2026-12-25').dias).toBe(0);
  });
  it('agrupa por dia com eventos de vários dias e feriados, e filtra calendários', () => {
    const d = (s: string) => new Date(`${s}T00:00:00`);
    const ev = [
      { id: '1', start: new Date('2026-12-30T10:00:00'), end: new Date('2026-12-30T11:00:00'), calendarId: 'a' },
      { id: '2', start: d('2026-12-31'), end: new Date('2027-01-02T00:00:00'), calendarId: 'b' },
    ];
    const g = agenda(ev, d('2026-12-30'), 4);
    expect(g.map((x) => x.chave)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(g[2].feriado?.nome).toBe('Dia do Ano Novo');
    expect(g[2].eventos.map((e) => e.id)).toEqual(['2']);
    expect(cobre(ev[1], d('2027-01-02'))).toBe(false);
    expect(filtrarCalendarios(ev, ['a']).map((e) => e.id)).toEqual(['2']);
    expect(alternarCalendario(alternarCalendario([], 'x'), 'x')).toEqual([]);
    expect(tituloDia(d('2026-12-31'), d('2026-12-31'))).toBe('Hoje');
    expect(tituloDia(d('2027-01-01'), d('2026-12-31'))).toBe('Amanhã');
  });
});

describe('Correio: filtros, pesquisa e grupos por dia', () => {
  const agora = new Date('2026-12-31T15:00:00').getTime();
  const m = (subject: string, date: number, p: Partial<{ seen: boolean; flagged: boolean; hasAttachments: boolean; name: string }> = {}) => ({
    subject, date, seen: p.seen ?? true, flagged: !!p.flagged, hasAttachments: !!p.hasAttachments, from: { name: p.name ?? 'Ana', address: 'ana@exemplo.ao' },
  });
  const itens = [m('Reunião amanhã', agora - 3600e3, { seen: false }), m('Factura', agora - 30 * 3600e3, { hasAttachments: true }), m('Férias', agora - 4 * DIA, { flagged: true }), m('Antiga', agora - 60 * DIA)];
  it('filtra, conta e procura sem acentos', () => {
    expect(filtrar(itens, 'porLer', '').map((i) => i.subject)).toEqual(['Reunião amanhã']);
    expect(filtrar(itens, 'anexos', '').map((i) => i.subject)).toEqual(['Factura']);
    expect(contagens(itens)).toEqual({ todas: 4, porLer: 1, sinalizadas: 1, anexos: 1 });
    expect(corresponde(itens[0], 'reuniao ana')).toBe(true);
    expect(corresponde(itens[0], 'reuniao pedro')).toBe(false);
  });
  it('agrupa por Hoje, Ontem, Últimos 7 dias e Mais antigas', () => {
    expect(porDia(itens, agora).map((g) => [g.titulo, g.itens.length])).toEqual([['Hoje', 1], ['Ontem', 1], ['Últimos 7 dias', 1], ['Mais antigas', 1]]);
    expect(vazio('sinalizadas', '').titulo).toBe('Sem mensagens sinalizadas');
    expect(vazio('todas', 'x').titulo).toBe('Nada encontrado');
  });
});

describe('Ficheiros: Libertar espaço', () => {
  it('junta as listas sem repetir e devolve os maiores', () => {
    const f = (uri: string, size: number, mime = 'video/mp4') => ({ uri, size, mime });
    const top = maiores([[f('a', 10), f('b', 30)], [f('b', 30), f('c', 20, 'application/pdf')]], 2);
    expect(top.map((x) => x.uri)).toEqual(['b', 'c']);
    expect(somaTamanho(top)).toBe(50);
    expect([tipoDe('video/mp4'), tipoDe('image/jpeg'), tipoDe('application/pdf'), tipoDe('application/zip'), tipoDe('text/plain')]).toEqual(['Vídeo', 'Fotografia', 'PDF', 'Arquivo comprimido', 'Ficheiro']);
    expect(alternar(alternar([], 'x'), 'x')).toEqual([]);
  });
});

describe('Relógio: voltas, recentes e sesta', () => {
  it('ordena as voltas e partilha-as pela ordem', () => {
    const laps = [1000, 3000, 3500];
    const rows = lapRows(laps);
    expect(sortLaps(rows, 'recentes').map((r) => r.n)).toEqual([3, 2, 1]);
    expect(sortLaps(rows, 'antigas').map((r) => r.n)).toEqual([1, 2, 3]);
    expect(sortLaps(rows, 'rapidas').map((r) => r.n)).toEqual([3, 1, 2]);
    expect(nextLapOrder('rapidas')).toBe('recentes');
    const txt = lapsText(laps, 4000);
    expect(txt.split('\n')[0]).toBe('Cronómetro: 0:04,00');
    expect(txt).toContain('Volta 3: 0:00,50 (total 0:03,50), a mais rápida');
  });
  it('lembra os temporizadores sem repetir e limpa o armazenamento', () => {
    let l = rememberTimer([], { seconds: 600, label: 'Massa' });
    l = rememberTimer(l, { seconds: 300, label: '' });
    l = rememberTimer(l, { seconds: 600, label: 'massa ' });
    expect(l.map((x) => x.seconds)).toEqual([600, 300]);
    expect(rememberTimer(l, { seconds: 0, label: '' })).toBe(l);
    expect(cleanRecentTimers([{ seconds: 1, label: '' }, { seconds: -1, label: '' }, 'x'])).toHaveLength(1);
    expect([shortDuration(90), shortDuration(600), shortDuration(3900)]).toEqual(['1 min 30 s', '10 min', '1 h 5 min']);
  });
  it('marca a sesta no minuto seguinte', () => {
    const now = new Date('2026-12-31T13:59:30').getTime();
    expect(napAt(now, 20)).toEqual({ hour: 14, minute: 20 });
    expect(napAt(new Date('2026-12-31T23:50:00').getTime(), 30)).toEqual({ hour: 0, minute: 20 });
  });
});

describe('Carteira: códigos dos cartões de cliente', () => {
  it('confere o dígito de controlo do EAN-13 e desenha 95 módulos', () => {
    expect(eanValido('4006381333931')).toBe(true);
    expect(eanValido('5901234123457')).toBe(true);
    expect(eanValido('5901234123458')).toBe(false);
    expect(digitoEan('400638133393')).toBe(1);
    const b = barrasEan13('4006381333931')!;
    expect(b).toHaveLength(95);
    expect(b.slice(0, 3)).toBe('101');
    expect(b.slice(45, 50)).toBe('01010');
    expect(barrasEan13('400638133393')).toBe(b);
    expect(barrasEan13('123')).toBeNull();
  });
  it('tem a tabela do Code 128 com 11 módulos por símbolo e calcula o controlo', () => {
    expect(CODE128).toHaveLength(107);
    CODE128.slice(0, 106).forEach((p) => expect([...p].reduce((s, c) => s + Number(c), 0)).toBe(11));
    expect([...CODE128[106]].reduce((s, c) => s + Number(c), 0)).toBe(13);
    expect(valoresCode128('A')).toEqual([104, 33, 34, 106]);
    expect(valoresCode128('Olá')).toBeNull();
    const m = barrasCode128('KERO123')!;
    expect(m.length).toBe(11 * (1 + 7 + 1) + 13);
    expect(m.startsWith('11010010000')).toBe(true);
    expect(barras('x', 'qr')).toBeNull();
    expect(blocos('0110111')).toEqual([[1, 2], [4, 3]]);
  });
  it('sugere o formato, aponta problemas e mostra o número em grupos', () => {
    expect(sugerirFormato('4006381333931')).toBe('ean13');
    expect(sugerirFormato('CLIENTE-77')).toBe('code128');
    expect(sugerirFormato('Cartão de sócio número 7')).toBe('qr');
    expect(problemaNumero('', 'qr')).toBe('Escreva o número do cartão.');
    expect(problemaNumero('4006381333932', 'ean13')).toContain('não confere');
    expect(problemaNumero('Olá', 'code128')).toContain('só aceita');
    expect(problemaNumero('400638133393', 'ean13')).toBeNull();
    expect(numeroLegivel('1234567890')).toBe('1234 5678 90');
    expect(numeroLegivel('AB-12')).toBe('AB-12');
  });
  it('ordena os mais usados primeiro e procura sem acentos', () => {
    const c = (id: string, nome: string, usos = 0, usado = 0): Cartao => ({ id, nome, numero: '1', formato: 'texto', nota: '', criado: 0, usado, usos });
    const l = [c('1', 'Zara'), c('2', 'Farmácia', 3, 10), c('3', 'Kero', 3, 20), c('4', 'Água')];
    expect(ordenarCartoes(l).map((x) => x.id)).toEqual(['3', '2', '4', '1']);
    expect(procurarCartoes(l, 'farmacia').map((x) => x.id)).toEqual(['2']);
    expect(marcarUso(l[0], 99)).toEqual(expect.objectContaining({ usos: 1, usado: 99 }));
    expect(cartoesValidos([{ id: 'a', nome: 'A', numero: '1', formato: 'xx' }, { id: 1 }])).toEqual([expect.objectContaining({ id: 'a', formato: 'qr', usos: 0 })]);
  });
});

describe('Catálogo: pesquisa e guardadas', () => {
  const api = (name: string, desc: string, cat = 'Weather', auth = '') => ({ cat, name, desc, url: 'https://x', auth, https: true, cors: 'yes' });
  const lista = [api('Open-Meteo', 'Global weather forecast'), api('Weatherbit', 'Weather data', 'Weather', 'apiKey'), api('Meteo Angola', 'Previsão do tempo'), api('Cats', 'Pictures of cats', 'Animals')];
  it('põe primeiro o nome que começa pela pesquisa e respeita os filtros', () => {
    expect(procurarApis(lista, 'weather').map((a) => a.name)).toEqual(['Weatherbit', 'Open-Meteo']);
    expect(procurarApis(lista, 'weather', { free: true, https: false, cors: false }).map((a) => a.name)).toEqual(['Open-Meteo']);
    expect(procurarApis(lista, 'previsao').map((a) => a.name)).toEqual(['Meteo Angola']);
    expect(procurarApis(lista, ' ')).toEqual([]);
  });
  it('guarda e devolve pela ordem, ignorando as que saíram', () => {
    let g = alternarGuardada([], chaveApi(lista[0]));
    g = alternarGuardada(g, chaveApi(lista[3]));
    g = alternarGuardada(g, 'Weather|Sumida');
    expect(guardadas(lista, g).map((a) => a.name)).toEqual(['Cats', 'Open-Meteo']);
    expect(alternarGuardada(g, chaveApi(lista[3]))).not.toContain(chaveApi(lista[3]));
  });
});

describe('ferramentas novas do FDAIE', () => {
  beforeAll(() => {
    require('@nothing/app-notas');
    require('@nothing/app-tarefas');
    require('@nothing/app-agenda');
    require('@nothing/app-carteira');
    require('@nothing/app-relogio');
    require('@nothing/app-ficheiros');
    require('@nothing/app-correio');
  });
  beforeEach(() => AsyncStorage.clear());

  it('estão registadas com risco certo', () => {
    const esperado: Record<string, string> = {
      'notas.nota.remover': 'write', 'notas.lixo.listar': 'read', 'notas.nota.restaurar': 'write', 'tarefas.atrasadas.passar': 'write',
      'agenda.feriados.listar': 'read', 'carteira.cartao.mostrar': 'read', 'relogio.sesta.criar': 'write', 'ficheiros.espaco.maiores': 'read',
      'correio.entrada.procurar': 'read',
    };
    for (const [nome, risco] of Object.entries(esperado)) expect([nome, getTool(nome)?.risk]).toEqual([nome, risco]);
  });

  it('notas: apagar vai para o Lixo, listar mostra-a e restaurar devolve-a', async () => {
    const c = await runTool('notas.nota.criar', { titulo: 'Para o lixo', texto: 'texto' });
    expect(c.ok).toBe(true);
    const a = await runTool('notas.nota.remover', { titulo: 'para o lixo' });
    expect(a.ok).toBe(true);
    const l = await runTool('notas.lixo.listar', {});
    expect(l.text).toContain('Para o lixo');
    const r = await runTool('notas.nota.restaurar', { titulo: 'Para o lixo' });
    expect(r.ok).toBe(true);
    expect((await runTool('notas.nota.procurar', { pesquisa: 'lixo' })).text).toContain('Para o lixo');
    expect((await runTool('notas.nota.restaurar', { titulo: 'não existe' })).ok).toBe(false);
  });

  it('agenda: feriados sem rede nem autorização', async () => {
    expect((await runTool('agenda.feriados.listar', { data: '2026-11-11' })).text).toBe('2026-11-11 é feriado: Dia da Independência Nacional.');
    expect((await runTool('agenda.feriados.listar', { ano: 2027 })).text).toContain('26/03 Sexta-feira Santa');
    expect((await runTool('agenda.feriados.listar', { data: '11/11' })).ok).toBe(false);
    expect((await runTool('agenda.feriados.listar', {})).ok).toBe(true);
  });

  it('carteira: sem cartões diz como começar', async () => {
    const r = await runTool('carteira.cartao.mostrar', { nome: 'kero' });
    expect(r.ok).toBe(true);
    expect(r.text).toBe('Ainda não há cartões de cliente na Carteira.');
  });

  it('tarefas: sem atrasadas não muda nada e recusa datas passadas', async () => {
    expect((await runTool('tarefas.atrasadas.passar', {})).text).toBe('Não há tarefas atrasadas.');
    expect((await runTool('tarefas.atrasadas.passar', { data: '2001-01-01' })).ok).toBe(false);
  });

  it('relógio: a sesta valida os minutos', async () => {
    expect((await runTool('relogio.sesta.criar', { minutos: 2 })).ok).toBe(false);
  });
});
