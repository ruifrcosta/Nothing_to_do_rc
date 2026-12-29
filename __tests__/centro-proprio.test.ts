/**
 * Centro próprio do NOTHING: tema enviado ao centro nativo, resumo do estado, passo da configuração inicial,
 * manifesto (Play Store e apps autónomas) e coerência entre o JavaScript e o Kotlin (CentroLogica.kt).
 * As regras do próprio Kotlin verificam-se com scripts/kotlin/check-centro.sh.
 */
import fs from 'fs';
import path from 'path';
import { TEMAS, temaPorId } from '@nothing/core/temas/catalogo';
import { OPCOES } from '@nothing/core/temas/modelo';
import { centroPronto, chaveCentro, MODO_TEXTO, resumoCentro, temaParaCentro } from '../packages/services/centro/tema';
import { ITEMS, NO_FACTS, ORDER, deviceHints, itemsFor, stateOf, EMPTY_MEMORY, type Facts, type StatusInput } from '../packages/services/setup/logic';

const ROOT = path.resolve(__dirname, '..');
const KT = path.join(ROOT, 'modules/ponto/android/src/main/java/expo/modules/ponto/centro');
const HEX = /^#[0-9A-F]{6}$/i;

describe('tema do centro', () => {
  it('todos os temas, nos dois modos, dão cores válidas e medidas dentro dos limites do Kotlin', () => {
    for (const t of TEMAS) {
      for (const modo of ['light', 'dark'] as const) {
        const p = temaParaCentro(t, modo);
        for (const k of ['fundo', 'cartao', 'tinta', 'suave', 'apagado', 'linha', 'destaque', 'sobreDestaque', 'perigo'] as const) {
          expect(p[k]).toMatch(HEX);
        }
        expect(p.modo).toBe(modo);
        expect(p.v).toBe(1);
        expect(p.raioS).toBeGreaterThanOrEqual(0); expect(p.raioS).toBeLessThanOrEqual(40);
        expect(p.raioL).toBeLessThanOrEqual(48);
        expect(p.traco).toBeGreaterThanOrEqual(0); expect(p.traco).toBeLessThanOrEqual(3);
        expect(p.densidade).toBeGreaterThanOrEqual(0.75); expect(p.densidade).toBeLessThanOrEqual(1.3);
        expect(p.nome.length).toBeGreaterThan(0);
        expect(p.nome.length).toBeLessThanOrEqual(40);
      }
    }
  });

  it('segue a paleta e a forma do tema', () => {
    const t = TEMAS[0];
    const p = temaParaCentro(t, 'dark');
    expect(p.fundo.toUpperCase()).toBe(t.escuro.bg.toUpperCase());
    expect(p.destaque.toUpperCase()).toBe(t.escuro.accent.toUpperCase());
    expect(temaParaCentro(t, 'light').fundo.toUpperCase()).toBe(t.claro.bg.toUpperCase());
    expect(p.fonte).toBe(t.fonte);
    expect(p.superficie).toBe(t.superficie);
    expect(p.movimento).toBe(t.movimento);
    expect(p.titulosPontos).toBe(t.titulos === 'pontos');
  });

  it('os temas de pontos acendem os pontos do centro', () => {
    const matriz = temaPorId('matriz');
    expect(matriz).toBeDefined();
    expect(temaParaCentro(matriz!, 'dark').pontos).toBe(true);
  });

  it('a chave muda com o tema e não com a ordem dos campos', () => {
    const a = temaParaCentro(TEMAS[0], 'dark');
    const b = { ...a };
    const invertido = Object.fromEntries(Object.entries(b).reverse()) as typeof a;
    expect(chaveCentro(invertido)).toBe(chaveCentro(a));
    expect(chaveCentro(temaParaCentro(TEMAS[0], 'light'))).not.toBe(chaveCentro(a));
  });
});

describe('estado do centro em texto', () => {
  const base = { disponivel: true, servico: true, ligado: true, activo: true, acessoNotificacoes: true };
  it('cada situação tem a sua frase', () => {
    expect(resumoCentro(null)).toMatch(/Não disponível/);
    expect(resumoCentro({ ...base, disponivel: false })).toMatch(/Não disponível/);
    expect(resumoCentro({ ...base, ligado: false })).toMatch(/Desligado/);
    expect(resumoCentro({ ...base, servico: false })).toMatch(/Acessibilidade/);
    expect(resumoCentro({ ...base, acessoNotificacoes: false })).toMatch(/acesso às notificações/);
    expect(resumoCentro(base)).toMatch(/Puxe do topo/);
  });
  it('pronto só com o serviço e o centro ligados', () => {
    expect(centroPronto(base)).toBe(true);
    expect(centroPronto({ ...base, servico: false })).toBe(false);
    expect(centroPronto({ ...base, ligado: false })).toBe(false);
    expect(centroPronto(null)).toBe(false);
  });
  it('cada modo do Kotlin tem texto', () => {
    const kt = fs.readFileSync(path.join(KT, 'CentroLogica.kt'), 'utf8');
    const modos = [...kt.matchAll(/^\s{4}([A-Z]+)\("/gm)].map((m) => m[1].toLowerCase());
    expect(modos).toEqual(expect.arrayContaining(['directo', 'pedido', 'painel', 'definicoes', 'autorizar', 'indisponivel']));
    for (const m of modos) expect(MODO_TEXTO[m]).toBeTruthy();
  });
});

describe('configuração inicial: passo do centro', () => {
  const f: Facts = { ...NO_FACTS, android: true, sdk: 36, samsung: true, sideloaded: true, listenerComponent: true, accessibilityComponent: true, providers: ['centro_proprio'] };
  const s = { home: true, notifications: true, listener: true, accessibility: true, restricted: 'allowed', battery: true, usage: true, exact: true, location: true, calendar: true, activity: true, bluetooth: true, health: true, install: true, vpn: true, model: true } as StatusInput;

  it('é opcional e existe só com o fornecedor e fora das apps autónomas', () => {
    expect(ITEMS.centro_proprio.importance).toBe('opcional');
    expect(ORDER).toContain('centro_proprio');
    expect(itemsFor('launcher', f)).toContain('centro_proprio');
    expect(itemsFor('launcher', { ...f, providers: [] })).not.toContain('centro_proprio');
    expect(itemsFor('launcher', { ...f, soloApp: 'notas' })).not.toContain('centro_proprio');
  });

  it('traz as definições restritas quando entra sozinho', () => {
    expect(itemsFor(['centro_proprio'], f)).toEqual(['definicoes_restritas', 'centro_proprio']);
  });

  it('estado vem do fornecedor', () => {
    expect(stateOf('centro_proprio', s, f, EMPTY_MEMORY)).toBe('falta');
    expect(stateOf('centro_proprio', { ...s, shade: true }, f, EMPTY_MEMORY)).toBe('ok');
  });

  it('indica o caminho na Samsung e na Huawei', () => {
    expect(deviceHints('centro_proprio', f).join(' ')).toMatch(/centro de notificações e controlo/);
    expect(deviceHints('centro_proprio', { ...f, samsung: false, huawei: true }).join(' ')).toMatch(/Huawei/);
  });
});

describe('manifesto', () => {
  /* eslint-disable @typescript-eslint/no-var-requires */
  const { playManifest } = require('../plugins/withPlayPolicy');
  const { soloManifest } = require('../plugins/withSolo');
  /* eslint-enable @typescript-eslint/no-var-requires */
  const NOME = 'expo.modules.ponto.centro.CentroService';
  const mk = () => ({ manifest: { $: {}, 'uses-permission': [], application: [{ receiver: [], activity: [], service: [{ $: { 'android:name': NOME } }] }] } });
  const removed = (m: any) => m.manifest.application[0].service.some((x: any) => x.$['android:name'] === NOME && x.$['tools:node'] === 'remove');
  const kept = (m: any) => m.manifest.application[0].service.some((x: any) => x.$['android:name'] === NOME && !x.$['tools:node']);

  it('a versão para a Play Store e as apps autónomas não levam o centro', () => {
    expect(removed(playManifest(mk()))).toBe(true);
    expect(kept(playManifest(mk()))).toBe(false);
    expect(removed(soloManifest(mk(), { usesHealth: false }))).toBe(true);
  });

  it('o serviço está declarado num bloco próprio, sem ler o ecrã', () => {
    const man = fs.readFileSync(path.join(ROOT, 'modules/ponto/android/src/main/AndroidManifest.xml'), 'utf8');
    const inicio = man.indexOf('Centro próprio do NOTHING (início do bloco)');
    const fim = man.indexOf('Centro próprio do NOTHING (fim do bloco)');
    expect(inicio).toBeGreaterThan(0);
    expect(fim).toBeGreaterThan(inicio);
    const bloco = man.slice(inicio, fim);
    expect(bloco).toContain(NOME);
    expect(bloco).toContain('android.permission.BIND_ACCESSIBILITY_SERVICE');
    expect(bloco).toContain('@xml/ponto_centro');
    const cfg = fs.readFileSync(path.join(ROOT, 'modules/ponto/android/src/main/res/xml/ponto_centro.xml'), 'utf8');
    expect(cfg).toContain('android:canRetrieveWindowContent="false"');
    expect(cfg).not.toContain('canPerformGestures="true"');
  });

  it('o módulo está registado no autolinking', () => {
    const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'modules/ponto/expo-module.config.json'), 'utf8'));
    expect(cfg.android.modules).toContain('expo.modules.ponto.centro.CentroModule');
  });
});

describe('JavaScript e Kotlin falam a mesma língua', () => {
  const kt = fs.readFileSync(path.join(KT, 'CentroLogica.kt'), 'utf8');
  const lidas = new Set([...kt.matchAll(/m\["([a-zA-Z]+)"\]/g)].map((m) => m[1]));

  it('cada campo do pacote é lido pelo Kotlin', () => {
    const p = temaParaCentro(TEMAS[0], 'dark');
    for (const k of Object.keys(p)) if (k !== 'v') expect(lidas.has(k)).toBe(true);
  });

  it('as escolhas do tema coincidem com as que o Kotlin aceita', () => {
    const conjunto = (nome: string) => {
      const m = kt.match(new RegExp(`val ${nome} = setOf\\(([^)]*)\\)`));
      return new Set((m?.[1] ?? '').match(/"([a-z]+)"/g)?.map((x) => x.replace(/"/g, '')) ?? []);
    };
    expect(conjunto('FONTES')).toEqual(new Set(OPCOES.fonte.map(([id]) => id)));
    expect(conjunto('SUPERFICIES')).toEqual(new Set(OPCOES.superficie.map(([id]) => id)));
    expect(conjunto('MOVIMENTOS')).toEqual(new Set(OPCOES.movimento.map(([id]) => id)));
  });

  it('as opções da margem são as mesmas nos dois lados', () => {
    const estado = fs.readFileSync(path.join(KT, 'CentroEstado.kt'), 'utf8');
    for (const k of ['zona', 'noBloqueio', 'conteudoNoBloqueio', 'livreEmEcraCompleto']) expect(estado).toContain(`m["${k}"]`);
    expect(estado).toContain('setOf("toda", "esquerda", "direita")');
  });
});

describe('escrita', () => {
  const ficheiros = [
    ...fs.readdirSync(KT).map((f) => path.join(KT, f)),
    path.join(ROOT, 'modules/ponto/centro.ts'),
    path.join(ROOT, 'packages/services/centro/tema.ts'),
    path.join(ROOT, 'packages/services/centro/index.ts'),
    path.join(ROOT, 'launcher/centroProprio.tsx'),
    path.join(ROOT, 'modules/ponto/android/src/main/res/values/ponto_centro_strings.xml'),
  ];
  it('sem travessões, pontos médios nem aspas angulares', () => {
    for (const f of ficheiros) {
      const txt = fs.readFileSync(f, 'utf8');
      expect([f, /[\u2013\u2014\u00B7\u00AB\u00BB]/.test(txt)]).toEqual([f, false]);
    }
  });
  it('ortografia anterior ao Acordo de 1990 nas palavras mais comuns', () => {
    for (const f of ficheiros) {
      const txt = fs.readFileSync(f, 'utf8');
      expect([f, /\b(ação|ações|direção|ótimo|atualiz\w*|ativ[ao]s?|efetu\w*|seleção)\b/i.test(txt)]).toEqual([f, false]);
    }
  });
});
