// Família: limites de tempo e hora de deitar de uma criança. O responsável define; a criança vê as mesmas regras
// no telefone dela, e só valem as partes que ela aceitou (limites, hora de deitar, autorizações).
import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import type { ScreenProps } from '@nothing/core/registry';
import { Button, Card, Chip, Chips, Field, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { activa } from '@nothing/services/familia/consentimento';
import { consentimentosDe, familiaActual, guardarPolitica, responsavel, useFamilia } from '@nothing/services/familia/familia';
import { agregar, decidir, inicioDoDia, politicaVazia, textoMinutos, textoMotivo } from '@nothing/services/familia/tempo';
import { eventosUso, infoApps, type InfoApp } from '@nothing/services/familia/nativo';
import { CATEGORIAS, NOME_CATEGORIA, type Categoria, type Politica } from '@nothing/services/familia/tipos';
import { Mensagens, Pastilha, useAccao } from './comum';

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const OPCOES = [null, 30, 60, 90, 120, 180] as const;
const rotulo = (m: number | null) => (m === null ? 'Sem limite' : textoMinutos(m * 60_000));
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

function Escolha({ valor, onChange }: { valor: number | null | undefined; onChange: (v: number | null) => void }) {
  return <Chips>{OPCOES.map((o) => <Chip key={String(o)} label={rotulo(o)} active={(valor ?? null) === o} onPress={() => onChange(o)} />)}</Chips>;
}

export function RegrasScreen({ params }: ScreenProps) {
  const est = useFamilia();
  const f = familiaActual();
  const a = useAccao();
  const id = String(params?.id ?? est.conta?.id ?? '');
  const crianca = f?.membros.find((m) => m.userId === id);
  const guardada = f ? est.dados[f.id]?.politicas[id] ?? null : null;
  const [p, setP] = useState<Politica>(() => guardada ?? politicaVazia(id));
  useEffect(() => { if (guardada && guardada.actualizada > p.actualizada) setP(guardada); }, [guardada]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!f || !crianca || crianca.papel !== 'crianca') return <Screen title="Regras"><T muted>As regras de tempo são só para crianças da família.</T></Screen>;
  const podeEditar = responsavel(f.papel) && id !== est.conta?.id;
  const cons = consentimentosDe(f.id, id);
  const aceites = { limites: activa(cons, 'limites'), deitar: activa(cons, 'deitar'), aprovacoes: activa(cons, 'aprovacoes') };
  const apps = (est.dados[f.id]?.uso[id]?.apps ?? []).map((x) => ({ pacote: x.p, nome: x.nome, categoria: x.cat }));
  const mudar = (patch: Partial<Politica>) => setP((x) => ({ ...x, ...patch }));
  const alternar = (lista: string[], v: string) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);
  const deitarValido = !p.deitar || (HHMM.test(p.deitar.inicio) && HHMM.test(p.deitar.fim) && p.deitar.inicio !== p.deitar.fim);

  return (
    <Screen title={podeEditar ? `Regras de ${crianca.nome}` : 'As minhas regras'}>
      <Card>
        <T size={14} style={{ lineHeight: 20 }}>{podeEditar
          ? `${crianca.nome} vê estas regras no telefone dela. Só valem as partes que aceitou; o resto fica guardado até aceitar.`
          : 'Estas são as regras que a família combinou consigo. Só valem as partes que aceitou em O que partilho.'}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          <Pastilha texto={`Limites: ${aceites.limites ? 'aceites' : 'não aceites'}`} tom={aceites.limites ? 'destaque' : 'neutro'} />
          <Pastilha texto={`Hora de deitar: ${aceites.deitar ? 'aceite' : 'não aceite'}`} tom={aceites.deitar ? 'destaque' : 'neutro'} />
          <Pastilha texto={`Autorizações: ${aceites.aprovacoes ? 'aceites' : 'não aceites'}`} tom={aceites.aprovacoes ? 'destaque' : 'neutro'} />
        </View>
      </Card>

      {!podeEditar && <TempoRestante politica={p} />}

      <SectionTitle>Tempo total por dia</SectionTitle>
      {podeEditar ? <Escolha valor={p.total} onChange={(v) => mudar({ total: v })} /> : <T>{rotulo(p.total)}</T>}

      <SectionTitle>Por tipo de app</SectionTitle>
      {CATEGORIAS.filter((c) => c !== 'outras').map((c) => (
        <View key={c} style={{ gap: 8 }}>
          <T size={14} weight="600">{NOME_CATEGORIA[c]}</T>
          {podeEditar
            ? <Escolha valor={p.porCategoria[c]} onChange={(v) => { const n = { ...p.porCategoria }; if (v === null) delete n[c]; else n[c] = v; mudar({ porCategoria: n }); }} />
            : <T size={14} muted>{rotulo(p.porCategoria[c] ?? null)}</T>}
        </View>
      ))}

      <SectionTitle>Por app</SectionTitle>
      {!apps.length && <T size={14} muted>{podeEditar ? `As apps aparecem aqui quando ${crianca.nome} partilhar o tempo de ecrã.` : 'Sem limites por app.'}</T>}
      {apps.map((x) => (
        <View key={x.pacote} style={{ gap: 8 }}>
          <T size={14} weight="600">{x.nome}</T>
          {podeEditar ? <Escolha valor={p.porApp[x.pacote]} onChange={(v) => { const n = { ...p.porApp }; if (v === null) delete n[x.pacote]; else n[x.pacote] = v; mudar({ porApp: n }); }} /> : <T size={14} muted>{rotulo(p.porApp[x.pacote] ?? null)}</T>}
          {podeEditar && (
            <Chips>
              <Chip label="Sempre permitida" active={p.sempre.includes(x.pacote)} onPress={() => mudar({ sempre: alternar(p.sempre, x.pacote) })} />
              <Chip label="Precisa de autorização" active={p.bloqueadas.includes(x.pacote)} onPress={() => mudar({ bloqueadas: alternar(p.bloqueadas, x.pacote) })} />
            </Chips>
          )}
        </View>
      ))}

      <SectionTitle>Hora de deitar</SectionTitle>
      {podeEditar ? (
        <>
          <Chips>
            <Chip label="Desligada" active={!p.deitar} onPress={() => mudar({ deitar: null })} />
            <Chip label="Ligada" active={!!p.deitar} onPress={() => mudar({ deitar: p.deitar ?? { inicio: '21:30', fim: '07:00', dias: [0, 1, 2, 3, 4] } })} />
          </Chips>
          {p.deitar && (
            <>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}><Field label="Começa" value={p.deitar.inicio} onChangeText={(v) => mudar({ deitar: { ...p.deitar!, inicio: v } })} keyboardType="numbers-and-punctuation" maxLength={5} placeholder="21:30" /></View>
                <View style={{ flex: 1 }}><Field label="Acaba" value={p.deitar.fim} onChangeText={(v) => mudar({ deitar: { ...p.deitar!, fim: v } })} keyboardType="numbers-and-punctuation" maxLength={5} placeholder="07:00" /></View>
              </View>
              <Chips>{DIAS.map((d, i) => <Chip key={d} label={d} active={p.deitar!.dias.includes(i)} onPress={() => mudar({ deitar: { ...p.deitar!, dias: p.deitar!.dias.includes(i) ? p.deitar!.dias.filter((x) => x !== i) : [...p.deitar!.dias, i].sort() } })} />)}</Chips>
              <T size={13} muted>Os dias contam pela noite em que começa. O telefone e as apps sempre permitidas ficam abertos.</T>
              {!deitarValido && <T size={13}>Escreva as horas como 21:30.</T>}
            </>
          )}
        </>
      ) : <T>{p.deitar ? `Das ${p.deitar.inicio} às ${p.deitar.fim}, ${p.deitar.dias.map((d) => DIAS[d]).join(', ')}` : 'Sem hora de deitar.'}</T>}

      {podeEditar && (
        <>
          <Mensagens erro={a.erro} info={a.info} />
          <Button label={a.ocupado ? 'A guardar' : 'Guardar regras'} disabled={a.ocupado || !deitarValido} onPress={() => a.correr(async () => { await guardarPolitica(f.id, p); return `Guardado. ${crianca.nome} recebe as regras na próxima sincronização.`; })} />
        </>
      )}
    </Screen>
  );
}

/** No telefone da criança: quanto falta hoje em cada limite, calculado aqui mesmo. */
function TempoRestante({ politica }: { politica: Politica }) {
  const [uso, setUso] = useState<Record<string, number> | null>(null);
  const [nomes, setNomes] = useState<Record<string, InfoApp>>({});
  useEffect(() => {
    let vivo = true;
    (async () => {
      const agora = Date.now();
      const desde = inicioDoDia(agora);
      const u = agregar(await eventosUso(desde - 3600_000, agora), desde, agora);
      const info = infoApps(Object.keys(u));
      if (vivo) { setUso(u); setNomes(Object.fromEntries(info.map((x) => [x.pacote, x]))); }
    })();
    return () => { vivo = false; };
  }, []);
  const linhas = useMemo(() => {
    if (!uso) return [];
    const cats: Record<string, Categoria> = Object.fromEntries(Object.entries(nomes).map(([k, v]) => [k, v.categoria]));
    return Object.keys(politica.porApp).map((p) => ({ p, nome: nomes[p]?.nome ?? p, d: decidir({ pacote: p, categoria: cats[p] ?? 'outras', uso, categorias: cats, politica, agora: Date.now() }) }));
  }, [uso, nomes, politica]);
  if (!uso) return null;
  const total = Object.values(uso).reduce((n, v) => n + v, 0);
  return (
    <Card>
      <T weight="700">{`Hoje: ${textoMinutos(total)} de ecrã`}</T>
      {linhas.map((l) => <T key={l.p} size={14} style={{ marginTop: 8 }}>{`${l.nome}: ${textoMotivo(l.d, l.nome)}`}</T>)}
    </Card>
  );
}
