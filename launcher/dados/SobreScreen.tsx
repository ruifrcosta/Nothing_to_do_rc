import React, { useState } from 'react';
import { Button, Screen, SectionTitle, T } from '@nothing/ui/componentes';
import { clearInsightFeedback } from '@nothing/services/dados/insights';
import { CORRELATION_CAUTION } from '@nothing/services/dados/models';
import { PRIVACY } from './DadosScreen';
import { tLauncher } from '../i18n';

/** Como funcionam os dados: modelos, limites, aprendizagem e privacidade, em linguagem simples. */
export function SobreScreen() {
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Screen title={tLauncher('dados_sobre.como_funciona')}>
      <SectionTitle>{tLauncher('dados_sobre.modelos')}</SectionTitle>
      <T size={14}>{tLauncher('dados_sobre.tendencia_media_exponencial_nivel')}</T>
      <T size={14}>{tLauncher('dados_sobre.mudanca_nivel_procura_dia')}</T>
      <T size={14}>{tLauncher('dados_sobre.fora_habitual_compara_cada')}</T>
      <T size={14}>{tLauncher('dados_sobre.previsao_7_dias_regressao')}</T>
      <T size={14}>{tLauncher('dados_sobre.relacoes_correlacao_pearson_spearman', { CORRELATION_CAUTION })}</T>
      <T size={14}>{tLauncher('dados_sobre.objectivos_21_ou_mais')}</T>
      <SectionTitle>{tLauncher('dados_sobre.limites')}</SectionTitle>
      <T size={14}>{tLauncher('dados_sobre.poucos_dados_cada_modelo')}</T>
      <SectionTitle>{tLauncher('dados_sobre.aprende_consigo')}</SectionTitle>
      <T size={14}>{tLauncher('dados_sobre.leituras_abre_ganham_peso')}</T>
      <Button kind="ghost" label={tLauncher('dados_sobre.apagar_aprendeu_leituras')} onPress={async () => { await clearInsightFeedback(); setMsg(tLauncher('dados_sobre.apagado')); }} />
      {msg && <T size={13} muted>{msg}</T>}
      <SectionTitle>{tLauncher('dados_sobre.auto_analise_app')}</SectionTitle>
      <T size={14}>{tLauncher('dados_sobre.app_regista_telefone_suas')}</T>
      <SectionTitle>{tLauncher('dados_sobre.privacidade')}</SectionTitle>
      <T size={14}>{PRIVACY}</T>
    </Screen>
  );
}
