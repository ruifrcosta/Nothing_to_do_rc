import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Field, Row, SectionTitle, T, alerta } from '@nothing/ui/componentes';
import { carregarPerfil, comLinha, guardarPerfil, lerDeclaracao, perfilLinhas, semLinha, type Perfil } from '@nothing/services/agente/perfil';
import { tLauncher } from '../../i18n';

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
    if (!d) { setMsg(tLauncher('assistente_perfil.nao_percebi_experimente_chamo')); return; }
    if ('recusa' in d) { setMsg(d.recusa); return; }
    setFrase('');
    await guardar(d.perfil, d.resposta.replace(/ Pode ver e corrigir em O que o FDAIE aprendeu\.$/, ''));
  };

  if (!p) return null;
  const linhas = perfilLinhas(p);
  return (
    <View>
      <SectionTitle>{tLauncher('assistente_perfil.seu_perfil')}</SectionTitle>
      {!linhas.length ? <T size={14} muted>{tLauncher('assistente_perfil.ainda_vazio_fdaie_so')}</T> : linhas.map((l) => (
        edit?.chave === l.chave ? (
          <View key={l.chave} style={{ gap: 8, paddingVertical: 8 }}>
            <Field value={edit.texto} onChangeText={(t) => setEdit({ ...edit, texto: t })} autoFocus accessibilityLabel={tLauncher('assistente_perfil.corrigir')} maxLength={80} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind="accent" label={tLauncher('assistente_perfil.guardar')} onPress={async () => { await guardar(comLinha(p, edit.chave, edit.texto), tLauncher('assistente_perfil.corrigido')); setEdit(null); }} />
              <Button kind="ghost" label={tLauncher('assistente_perfil.cancelar')} onPress={() => setEdit(null)} />
            </View>
          </View>
        ) : (
          <Row key={l.chave} title={l.texto} subtitle={tLauncher('assistente_perfil.toque_corrigir_toque_sem')}
            onPress={() => setEdit({ chave: l.chave, texto: l.texto.replace(/^[^:]+:\s*/, '').replace(/^Prefere /, '') })}
            onLongPress={() => alerta(tLauncher('assistente_perfil.apagar_perfil'), l.texto, [{ text: tLauncher('assistente_perfil.cancelar'), style: 'cancel' }, { text: tLauncher('assistente_perfil.apagar'), style: 'destructive', onPress: () => { guardar(semLinha(p, l.chave), tLauncher('assistente_perfil.apagado')).catch(() => {}); } }])} />
        )
      ))}
      <View style={{ gap: 8, paddingTop: 8 }}>
        <Field value={frase} onChangeText={setFrase} placeholder={tLauncher('assistente_perfil.diga_algo_sobre_si')} accessibilityLabel={tLauncher('assistente_perfil.juntar_ao_perfil')} maxLength={160} onSubmitEditing={juntar} returnKeyType="done" />
        <View style={{ flexDirection: 'row' }}><Button kind="ghost" label={tLauncher('assistente_perfil.juntar_ao_perfil')} onPress={juntar} disabled={!frase.trim()} /></View>
        {msg && <T size={13} muted>{msg}</T>}
      </View>
    </View>
  );
}
