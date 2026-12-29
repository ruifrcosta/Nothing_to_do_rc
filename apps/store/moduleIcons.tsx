import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Switch, View } from 'react-native';
import { Ponto, PontoStore } from '@nothing/native';
import { getModules } from '@nothing/core/registry';
import { useTheme } from '@nothing/core/theme';
import { HairIcon } from '@nothing/ui/icons';
import { Button, SectionTitle, T } from '@nothing/ui/kit';
import { Group, Line } from '@nothing/services/productivity/shared';
import { loadIconPrefs, setTaskIcon, setTaskIconsGlobal, taskIconsAvailable } from '@nothing/services/appsReais';
import { standaloneInstalled, taskOwner } from '@nothing/core/tasks';

/**
 * Apps do NOTHING com ícone próprio no telefone (activity-alias de plugins/withModuleIcons.js, ModuleIcons.kt)
 * e pega do painel do NOTHING por cima das outras apps (Overlay.kt).
 */

const native = () => PontoStore;
export const moduleIconsAvailable = () => typeof native()?.setModuleIconEnabled === 'function';

/** Estado dos ícones: ids com alias nesta versão da app; ligado ou não. */
export function readIconStates(ids: string[]): Record<string, boolean> {
  try { return native()?.moduleIconStates?.(ids) ?? {}; } catch { return {}; }
}

export function setModuleIcon(id: string, on: boolean): boolean {
  try { return !!native()?.setModuleIconEnabled?.(id, on); } catch { return false; }
}

function useIconStates() {
  const ids = getModules().map((m) => m.id);
  const key = ids.join(',');
  const [states, setStates] = useState<Record<string, boolean>>(() => readIconStates(ids));
  const refresh = useCallback(() => setStates(readIconStates(key.split(','))), [key]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);
  return { states, setStates, refresh };
}

/** Lista das apps do NOTHING com o interruptor do ícone próprio. Usada na Store e em Definições, Ecrã inicial. */
export function ModuleIconSettings({ compact }: { compact?: boolean }) {
  const { theme } = useTheme();
  const { states, setStates, refresh } = useIconStates();
  const mods = getModules().filter((m) => m.id in states);
  // Apps com tarefa própria (docs/APPS-REAIS.md): interruptor geral e versões autónomas instaladas.
  const tasks = taskIconsAvailable();
  const [global, setGlobal] = useState(true);
  const [standalone, setStandalone] = useState<string[]>([]);
  useEffect(() => {
    if (!tasks) return;
    loadIconPrefs().then((p) => setGlobal(p.global)).catch(() => {});
    setStandalone(standaloneInstalled());
  }, [tasks]);
  const toggleGlobal = (on: boolean) => {
    setGlobal(on);
    setTaskIconsGlobal(on).then(refresh).catch(() => {});
  };
  if (!moduleIconsAvailable()) {
    return (
      <>
        <SectionTitle>Apps do NOTHING no telefone</SectionTitle>
        <T size={13} muted>Disponível na app Android a partir da próxima versão instalada.</T>
      </>
    );
  }
  const toggle = (id: string, on: boolean) => {
    // Módulos com tarefa própria: a escolha fica guardada e as regras (geral, versão autónoma) decidem o resto.
    if (tasks && taskOwner(id)) { setStates((s) => ({ ...s, [id]: on })); setTaskIcon(id, on).then(refresh).catch(() => {}); return; }
    if (setModuleIcon(id, on)) setStates((s) => ({ ...s, [id]: on }));
  };
  const subtitleOf = (id: string, tagline: string) => {
    const owner = taskOwner(id);
    if (tasks && owner && standalone.includes(owner)) return 'Instalada como app autónoma: abre essa';
    return states[id] ? 'Com ícone próprio' : tagline;
  };
  const count = Object.values(states).filter(Boolean).length;
  return (
    <>
      <SectionTitle>Apps do NOTHING no telefone</SectionTitle>
      {!compact && (
        <T size={13} muted>
          Cada app ligada ganha o seu próprio ícone no ecrã inicial do telefone, em qualquer launcher, e abre directamente essa app. O ícone pode demorar alguns segundos a aparecer. Desligar retira só o ícone: os dados ficam.
        </T>
      )}
      {tasks && (
        <Group>
          <Line last title="Apps do NOTHING na gaveta do telefone" subtitle={global ? 'Cada app aparece como app própria, com entrada própria nos Recentes' : 'Escondidas: abrem só pelo NOTHING'}
            onPress={() => toggleGlobal(!global)}
            right={<Switch value={global} onValueChange={toggleGlobal} trackColor={{ true: theme.accent, false: theme.line }} thumbColor={theme.card} accessibilityLabel="Apps do NOTHING na gaveta do telefone" />} />
        </Group>
      )}
      {mods.length === 0 ? <T size={13} muted>Esta versão da app ainda não tem ícones próprios. Actualize o NOTHING.</T> : (
        <Group>
          {mods.map((m, i) => (
            <Line key={m.id} last={i === mods.length - 1} title={m.title} subtitle={subtitleOf(m.id, m.tagline)}
              left={<HairIcon id={m.id} size={26} color={theme.ink} accent={theme.accent} autoPlay={false} />}
              onPress={() => toggle(m.id, !states[m.id])}
              right={<Switch value={!!states[m.id]} onValueChange={(v) => toggle(m.id, v)} trackColor={{ true: theme.accent, false: theme.line }} thumbColor={theme.card} accessibilityLabel={`Ícone próprio de ${m.title}`} />} />
          ))}
        </Group>
      )}
      {count > 0 && <T size={12} muted>{count === 1 ? '1 app com ícone próprio.' : `${count} apps com ícone próprio.`}</T>}
    </>
  );
}

// ---------- pega do painel por cima das apps

export const panelHandleAvailable = () => typeof native()?.setPanelHandle === 'function';

function readPanel() {
  const n = native();
  return {
    on: (() => { try { return !!n?.panelHandleEnabled?.(); } catch { return false; } })(),
    service: (() => { try { return !!Ponto?.isControlRunning(); } catch { return false; } })(),
  };
}

/** Definições: pega do NOTHING por cima de qualquer app (em vez de substituir o painel do Android). */
export function PanelHandleSettings() {
  const { theme } = useTheme();
  const [st, setSt] = useState(readPanel);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') setSt(readPanel()); });
    return () => sub.remove();
  }, []);
  if (!panelHandleAvailable()) return null;
  const toggle = (on: boolean) => {
    try { native()?.setPanelHandle?.(on); } catch {}
    setSt(readPanel());
  };
  return (
    <>
      <SectionTitle>Painel do NOTHING por cima das apps</SectionTitle>
      <T size={13} muted>
        O Android não deixa substituir o painel de notificações do sistema sem root. Em alternativa, o NOTHING pode mostrar uma pega fina na margem direita, abaixo da barra de estado: deslize para baixo nela, em qualquer app, para abrir o centro de controlo do NOTHING. A barra de estado continua a abrir o painel do Android.
      </T>
      <Group>
        <Line last title="Pega do painel" subtitle={st.on ? (st.service ? 'Ligada' : 'Ligada, à espera do serviço de acessibilidade') : 'Desligada'}
          onPress={() => toggle(!st.on)}
          right={<Switch value={st.on} onValueChange={toggle} trackColor={{ true: theme.accent, false: theme.line }} thumbColor={theme.card} accessibilityLabel="Pega do painel do NOTHING" />} />
      </Group>
      {st.on && !st.service && (
        <View style={{ gap: 8 }}>
          <T size={13} muted>A pega só aparece com o controlo do telefone do NOTHING ligado em Definições do Android, Acessibilidade. Fica escondida dentro do NOTHING e nas apps de bancos, carteiras e palavras-passe.</T>
          <Button kind="ghost" label="Abrir a Acessibilidade" onPress={() => { try { Ponto?.openControlSettings(); } catch {} }} style={{ alignSelf: 'flex-start' }} />
        </View>
      )}
    </>
  );
}
