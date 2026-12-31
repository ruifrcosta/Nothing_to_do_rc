// Família: perfil de um membro. Mostra só o que essa pessoa aceitou partilhar e deixa pedir mais (ela decide).
import React, { useState } from 'react';
import { View } from 'react-native';
import { hasModule, type ScreenProps } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { Button, Card, Chip, Chips, Row, Screen, SectionTitle, T, alerta } from '@nothing/ui/componentes';
import { viewerModule } from '@nothing/services/web/viewer';
import { activa, efectivo, podePedir } from '@nothing/services/familia/consentimento';
import { lugaresActivos } from '@nothing/services/familia/carga';
import {
  activaPara, codigoCom, confirmarChave, consentimentosDe, familiaActual, pedirCheckin, pedirLocalizacao, pedirPartilha, retirarMembro, useFamilia,
} from '@nothing/services/familia/familia';
import { distanciaM, lugarAtual, textoDistancia } from '@nothing/services/familia/geo';
import { textoMinutos } from '@nothing/services/familia/tempo';
import { FUNCOES, NOME_CATEGORIA, NOME_FUNCAO, type Funcao, type Membro } from '@nothing/services/familia/tipos';
import { Iniciais, Mensagens, Pastilha, haQuanto, hora, useAccao } from './comum';

const PAPEL: Record<string, string> = { organizador: 'Organizador', adulto: 'Adulto', crianca: 'Criança' };

/** Abre uma posição nos Mapas do NOTHING ou, sem eles, no OpenStreetMap dentro da app. */
export function useVerNoMapa() {
  const { go } = useNav();
  return (nome: string, lat: number, lon: number) => {
    const hit = { place_id: 0, display_name: nome, lat: String(lat), lon: String(lon), type: '', name: nome };
    if (hasModule('maps')) go('maps', 'place', { hit });
    else go(viewerModule(), 'pagina', { url: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`, title: nome });
  };
}

export function MembroScreen({ params }: ScreenProps) {
  const est = useFamilia();
  const f = familiaActual();
  const { go, back } = useNav();
  const verNoMapa = useVerNoMapa();
  const a = useAccao();
  const [escolha, setEscolha] = useState<Funcao[]>([]);
  const m: Membro | undefined = f?.membros.find((x) => x.userId === params?.id);
  if (!f || !m || !est.conta) return <Screen title="Membro"><T muted>Esta pessoa já não está na família.</T></Screen>;
  const eu = f.membros.find((x) => x.userId === est.conta!.id);
  const d = est.dados[f.id];
  const cons = consentimentosDe(f.id, m.userId);
  const loc = d?.ultimas[m.userId];
  const bat = d?.bateria[m.userId];
  const uso = d?.uso[m.userId];
  const ultimoSos = d?.sos.filter((x) => x.de === m.userId).pop();
  const ultimoCheckin = d?.checkins.filter((x) => x.de === m.userId).pop();
  const minha = d?.ultimas[est.conta.id];
  const lugar = loc ? lugarAtual(loc, lugaresActivos(d!)) : null;
  const codigo = codigoCom(m.userId);
  const actor = eu ? { userId: eu.userId, papel: eu.papel } : null;
  const pedir = FUNCOES.filter((fn) => actor && !podePedir(actor, m, fn) && !['aceite', 'pausado'].includes(efectivo(cons.find((c) => c.funcao === fn) ?? { funcao: fn, estado: 'nao_pedido', em: 0 })));
  const activasDele = FUNCOES.filter((fn) => activa(cons, fn));
  const sosRecente = ultimoSos && Date.now() - ultimoSos.t < 6 * 3600_000;

  return (
    <Screen title={m.nome}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <Iniciais nome={m.nome} tamanho={56} alerta={!!sosRecente} />
        <View style={{ flex: 1, gap: 4 }}>
          <T size={20} weight="700">{m.nome}</T>
          <T size={14} muted>{`${PAPEL[m.papel]}${m.activo ? '' : ', saiu da família'}`}</T>
        </View>
      </View>

      {m.chaveMudou && (
        <Card>
          <T weight="700">A chave de cifra desta pessoa mudou</T>
          <T size={14} muted style={{ marginTop: 8, lineHeight: 20 }}>Pode ter reinstalado a app ou mudado de telefone. Até confirmar, nada deste membro é mostrado e nada seu lhe é enviado. Confirme por chamada ou pessoalmente.</T>
          <Button label="Confirmei com a pessoa" style={{ marginTop: 12 }} onPress={() => a.correr(async () => { await confirmarChave(m.userId); })} />
        </Card>
      )}

      {sosRecente && ultimoSos && (
        <Card tone="accent">
          <T weight="700">{`SOS às ${hora(ultimoSos.t)}`}</T>
          {ultimoSos.lat !== null && ultimoSos.lon !== null && <Button kind="solid" label="Ver onde está" style={{ marginTop: 12 }} onPress={() => verNoMapa(m.nome, ultimoSos.lat!, ultimoSos.lon!)} />}
        </Card>
      )}

      <SectionTitle>Agora</SectionTitle>
      <Card>
        {activaPara(f.id, m.userId, 'localizacao') || loc ? (
          <>
            <T weight="700">{loc ? (lugar ? `Em ${lugar.nome}` : minha ? `A ${textoDistancia(distanciaM(minha, loc))} de si` : 'Localização partilhada') : 'Ainda sem posição'}</T>
            <T size={14} muted style={{ marginTop: 4 }}>{loc ? `Actualizado ${haQuanto(loc.t)}${loc.prec ? `, com precisão de ${textoDistancia(loc.prec)}` : ''}` : 'A primeira posição chega quando o telefone deste membro sincronizar.'}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              {loc && <Button kind="ghost" label="Ver no mapa" onPress={() => verNoMapa(m.nome, loc.lat, loc.lon)} />}
              {activaPara(f.id, m.userId, 'localizacao') && <Button kind="ghost" label="Pedir agora" disabled={a.ocupado} onPress={() => a.correr(async () => { await pedirLocalizacao(f.id, m.userId); return 'Pedido enviado. A posição chega quando o telefone deste membro receber.'; })} />}
            </View>
          </>
        ) : <T size={14} muted>{`${m.nome} não partilha a localização.`}</T>}
        {bat && <T size={14} style={{ marginTop: 12 }}>{`Bateria ${bat.nivel}%${bat.carga ? ', a carregar' : ''} (${haQuanto(bat.t)})`}</T>}
        {ultimoCheckin && <T size={14} style={{ marginTop: 8 }}>{`"${ultimoCheckin.texto}" ${haQuanto(ultimoCheckin.t)}`}</T>}
        {activaPara(f.id, m.userId, 'checkin') && <Button kind="ghost" label='Pedir "cheguei bem"' style={{ marginTop: 12 }} disabled={a.ocupado} onPress={() => a.correr(async () => { await pedirCheckin(f.id, m.userId); return 'Pedido enviado.'; })} />}
        <Mensagens erro={a.erro} info={a.info} />
      </Card>

      {m.papel === 'crianca' && (
        <>
          <SectionTitle>Tempo de ecrã hoje</SectionTitle>
          <Card>
            {uso ? (
              <>
                <T size={28} weight="700">{textoMinutos(uso.apps.reduce((n, x) => n + x.min, 0) * 60_000)}</T>
                <T size={13} muted>{`Actualizado ${haQuanto(uso.t)}`}</T>
                <View style={{ marginTop: 12, gap: 8 }}>
                  {uso.apps.slice(0, 8).map((x) => (
                    <View key={x.p} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <T size={14} numberOfLines={1} style={{ flex: 1 }}>{x.nome}</T>
                      <T size={14} muted>{`${NOME_CATEGORIA[x.cat]}, ${textoMinutos(x.min * 60_000)}`}</T>
                    </View>
                  ))}
                </View>
              </>
            ) : <T size={14} muted>{activaPara(f.id, m.userId, 'uso') ? 'O primeiro resumo chega quando o telefone deste membro sincronizar.' : `${m.nome} não partilha o tempo de ecrã.`}</T>}
            <Button kind="ghost" label="Limites e hora de deitar" style={{ marginTop: 12 }} onPress={() => go('family', 'regras', { id: m.userId })} />
          </Card>
        </>
      )}

      <SectionTitle>O que partilha</SectionTitle>
      <Card>
        {activasDele.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{activasDele.map((fn) => <Pastilha key={fn} texto={NOME_FUNCAO[fn]} tom="destaque" />)}</View>
        ) : <T size={14} muted>Nada, por agora.</T>}
        {cons.filter((c) => efectivo(c) === 'pausado').map((c) => <T key={c.funcao} size={13} muted style={{ marginTop: 8 }}>{`${NOME_FUNCAO[c.funcao]}: em pausa${c.ate ? ` até às ${hora(c.ate)}` : ''}.`}</T>)}
        {pedir.length > 0 && (
          <>
            <T size={14} style={{ marginTop: 16 }}>Pedir para partilhar (a pessoa decide no telefone dela):</T>
            <Chips>{pedir.map((fn) => <Chip key={fn} label={NOME_FUNCAO[fn]} active={escolha.includes(fn)} onPress={() => setEscolha((s) => (s.includes(fn) ? s.filter((x) => x !== fn) : [...s, fn]))} />)}</Chips>
            <Button label="Enviar pedido" disabled={!escolha.length || a.ocupado} style={{ marginTop: 8 }} onPress={() => a.correr(async () => { await pedirPartilha(f.id, m.userId, escolha); setEscolha([]); return 'Pedido enviado.'; })} />
          </>
        )}
        {actor && actor.papel !== 'crianca' && activasDele.length > 0 && m.papel === 'crianca' && (
          <Button kind="ghost" label="Deixar de pedir tudo" style={{ marginTop: 12 }} onPress={() => a.correr(async () => { await pedirPartilha(f.id, m.userId, [], activasDele); return 'O telefone deste membro deixa de partilhar na próxima sincronização.'; })} />
        )}
      </Card>

      {codigo && (
        <Card>
          <SectionTitle>Código de verificação</SectionTitle>
          <T size={28} weight="700" style={{ letterSpacing: 6, textAlign: 'center', marginTop: 8 }}>{`${codigo.slice(0, 3)} ${codigo.slice(3)}`}</T>
          <T size={13} muted style={{ marginTop: 8 }}>Igual no telefone dos dois quer dizer que as chaves de cifra são as certas.</T>
        </Card>
      )}

      {eu?.papel === 'organizador' && m.userId !== eu.userId && m.activo && (
        <Card>
          <Row title="Retirar da família" destructive subtitle="Apaga o que a pessoa partilhou" onPress={() => alerta(`Retirar ${m.nome}?`, 'A pessoa deixa de ver a família e o que partilhou é apagado.', [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Retirar', style: 'destructive', onPress: () => a.correr(async () => { await retirarMembro(f.id, m.userId); back(); }) },
          ])} />
        </Card>
      )}
    </Screen>
  );
}
