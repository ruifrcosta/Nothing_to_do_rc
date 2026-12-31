// Família: definições (nome, retenção da localização, membros), o que o servidor vê e os limites do Android.
import React, { useState } from 'react';
import { View } from 'react-native';
import { useNav } from '@nothing/core/nav';
import { Button, Card, Chip, Chips, Field, Row, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { familiaActual, mudarNomeFamilia, mudarRetencao, useFamilia } from '@nothing/services/familia/familia';
import { Mensagens, Principios, useAccao } from './comum';

const PAPEL: Record<string, string> = { organizador: 'Organizador', adulto: 'Adulto', crianca: 'Criança' };

export function DefinicoesScreen() {
  const est = useFamilia();
  const f = familiaActual();
  const { go } = useNav();
  const [nome, setNome] = useState(f ? est.dados[f.id]?.nome ?? '' : '');
  const a = useAccao();
  if (!f) return <Screen title="Definições da família"><T muted>Ainda não pertence a nenhuma família.</T></Screen>;
  const org = f.papel === 'organizador';
  return (
    <Screen title="Definições da família">
      {org && (
        <>
          <SectionTitle>Nome</SectionTitle>
          <Field label="Nome da família" value={nome} onChangeText={setNome} maxLength={40} />
          <Button kind="ghost" label="Guardar nome" disabled={a.ocupado || !nome.trim()} onPress={() => a.correr(async () => { await mudarNomeFamilia(f.id, nome); return 'Nome guardado.'; })} />
          <SectionTitle>Histórico de localização</SectionTitle>
          <T size={14} muted>Quanto tempo o servidor e os telefones guardam as posições e os avisos de lugares. Passado esse tempo, apagam-se sozinhos.</T>
          <Chips>{[1, 3, 7, 14, 30].map((dd) => <Chip key={dd} label={dd === 1 ? '1 dia' : `${dd} dias`} active={f.retencao === dd} onPress={() => a.correr(async () => { await mudarRetencao(f.id, dd); })} />)}</Chips>
          <Mensagens erro={a.erro} info={a.info} />
        </>
      )}
      <SectionTitle>Membros</SectionTitle>
      <Card>
        {f.membros.filter((m) => m.activo).map((m) => <Row key={m.userId} title={m.nome} subtitle={PAPEL[m.papel]} onPress={() => go('family', 'membro', { id: m.userId })} />)}
      </Card>
      {org && <Button kind="ghost" label="Convidar alguém" onPress={() => go('family', 'convidar')} />}
      <Principios />
      <SectionTitle>O que o servidor vê</SectionTitle>
      <Card>
        <View style={{ gap: 8 }}>
          <T size={14} style={{ lineHeight: 20 }}>Vê quem pertence à família, o papel de cada um, o que cada um aceitou partilhar e, de cada envio, o tipo (por exemplo "posição"), quem o fez e quando.</T>
          <T size={14} style={{ lineHeight: 20 }}>Não vê posições, nomes de lugares, nomes de apps, tempos de ecrã, mensagens de "cheguei bem" nem as regras: vão cifrados com chaves que só os telefones da família têm, com o mesmo esquema de cifra das Conversas.</T>
          <T size={14} muted style={{ lineHeight: 20 }}>Quem sai deixa de ler o que se envia depois; o que tinha enviado é apagado.</T>
        </View>
      </Card>
      <SectionTitle>Limites do Android</SectionTitle>
      <Card>
        <View style={{ gap: 8 }}>
          <T size={14} style={{ lineHeight: 20 }}>Os limites de tempo funcionam com o serviço de acessibilidade "Família: limites de tempo", ligado no telefone da criança, com ela. Quem o desligar nas Definições do Android desliga os limites; a família não consegue impedir isso, de propósito.</T>
          <T size={14} style={{ lineHeight: 20 }}>A posição chega quando o telefone sincroniza: com o NOTHING como ecrã inicial isso é quase sempre; com a app fechada há muito tempo, pode atrasar.</T>
          <T size={14} style={{ lineHeight: 20 }}>Em telefones com poupança de bateria agressiva, autorize a Família em Bateria para a partilha não parar.</T>
        </View>
      </Card>
    </Screen>
  );
}
