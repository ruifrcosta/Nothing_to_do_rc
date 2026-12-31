import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Field, Row, SectionTitle, T, alerta } from '@nothing/ui/componentes';
import { carregarPerfil, comLinha, guardarPerfil, lerDeclaracao, perfilLinhas, semLinha, type Perfil } from '@nothing/services/agente/perfil';

/*
 * O perfil do FDAIE em O que o FDAIE aprendeu: o que a pessoa disse sobre si (nome, família, lugares,
 * preferências). Tocar corrige, tocar sem largar apaga, e a caixa aceita uma frase nova ("o meu filho chama-se
 * Kiala"). Palavras-passe, PIN e números de documentos são recusados.
 */
export function PerfilSection() {
  const [p, setP] = useState<Perfil | null>(null);
  const [edit, setEdit] = useState<{ chave: string; texto: string } | null>(null);
  const [frase, setFrase] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const refresh = useCallback(() => { carregarPerfil().then(setP).catch(() => setP(null)); }, []);
  useEffect(refresh, [refresh]);
  const guardar = async (novo: Perfil, aviso: string) => { await guardarPerfil({ ...novo, actualizado: Date.now() }); setMsg(aviso); refresh(); };

  const juntar = async () => {
    if (!p || !frase.trim()) return;
    const d = lerDeclaracao(frase, p);
    if (!d) { setMsg('Não percebi. Experimente "chamo-me Ana", "a minha filha chama-se Nzinga" ou "trabalho na Talatona".'); return; }
    if ('recusa' in d) { setMsg(d.recusa); return; }
    setFrase('');
    await guardar(d.perfil, d.resposta.replace(/ Pode ver e corrigir em O que o FDAIE aprendeu\.$/, ''));
  };

  if (!p) return null;
  const linhas = perfilLinhas(p);
  return (
    <View>
      <SectionTitle>O seu perfil</SectionTitle>
      {!linhas.length ? <T size={14} muted>Ainda vazio. O FDAIE só guarda o que disser sobre si, por exemplo "a minha filha chama-se Nzinga". Depois percebe "manda mensagem à minha filha".</T> : linhas.map((l) => (
        edit?.chave === l.chave ? (
          <View key={l.chave} style={{ gap: 8, paddingVertical: 8 }}>
            <Field value={edit.texto} onChangeText={(t) => setEdit({ ...edit, texto: t })} autoFocus accessibilityLabel="Corrigir" maxLength={80} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind="accent" label="Guardar" onPress={async () => { await guardar(comLinha(p, edit.chave, edit.texto), 'Corrigido.'); setEdit(null); }} />
              <Button kind="ghost" label="Cancelar" onPress={() => setEdit(null)} />
            </View>
          </View>
        ) : (
          <Row key={l.chave} title={l.texto} subtitle="Toque para corrigir, toque sem largar para apagar"
            onPress={() => setEdit({ chave: l.chave, texto: l.texto.replace(/^[^:]+:\s*/, '').replace(/^Prefere /, '') })}
            onLongPress={() => alerta('Apagar do perfil?', l.texto, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Apagar', style: 'destructive', onPress: () => { guardar(semLinha(p, l.chave), 'Apagado.').catch(() => {}); } }])} />
        )
      ))}
      <View style={{ gap: 8, paddingTop: 8 }}>
        <Field value={frase} onChangeText={setFrase} placeholder="Diga algo sobre si" accessibilityLabel="Juntar ao perfil" maxLength={160} onSubmitEditing={juntar} returnKeyType="done" />
        <View style={{ flexDirection: 'row' }}><Button kind="ghost" label="Juntar ao perfil" onPress={juntar} disabled={!frase.trim()} /></View>
        {msg && <T size={13} muted>{msg}</T>}
      </View>
    </View>
  );
}
