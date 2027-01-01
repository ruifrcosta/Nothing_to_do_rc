import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Opaco, useTheme } from '@nothing/core/theme';
import { DUR, EASE_OUT, isReduced } from '../motion';
import { setUiBusy } from './contexto';
import { tap } from './toque';
import { elevacao, linha } from './tokens';
import { T } from './Texto';
import { Button } from './Botao';

import { tUi } from '../i18n';
/*
 * Diálogo do FDAIE: perguntas que pedem uma decisão (apagar, sair, descartar) e avisos que pedem leitura.
 * Mesma assinatura do Alert.alert do React Native, para trocar sem mudar a lógica:
 *   alerta('Apagar a nota?', 'Não pode ser desfeito.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Apagar', style: 'destructive', onPress }])
 * Porquê: o Alert do sistema não segue o tema nem a letra, e na pré-visualização web não aparece de todo
 * (as confirmações não faziam nada). Sem anfitrião montado (testes, ecrãs fora da moldura), usa o Alert do sistema.
 */

export type BotaoAlerta = { text?: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: (value?: string) => void };
export type OpcoesAlerta = { cancelable?: boolean; onDismiss?: () => void };
type Pedido = { id: number; title: string; message?: string; buttons: BotaoAlerta[]; opts?: OpcoesAlerta };

let seq = 0;
let fila: Pedido[] = [];
const ouvintes = new Set<(f: Pedido[]) => void>();
let anfitrioes = 0;
const emitir = () => ouvintes.forEach((f) => f(fila));

/** Mostra um diálogo. Com um só botão (ou nenhum), é um aviso com OK. */
export function alerta(title: string, message?: string, buttons?: BotaoAlerta[], opts?: OpcoesAlerta) {
  const bs = buttons && buttons.length ? buttons : [{ text: tUi('dialogo.ok') }];
  if (anfitrioes === 0) { Alert.alert(title, message, bs, opts); return; }
  fila = [...fila, { id: ++seq, title, message, buttons: bs, opts }];
  emitir();
}

/** Pergunta de sim ou não. Resolve true quando a pessoa confirma. */
export function confirmar({ titulo, mensagem, accao = tUi('dialogo.continuar'), cancelar = tUi('dialogo.cancelar'), destrutivo = false }: { titulo: string; mensagem?: string; accao?: string; cancelar?: string; destrutivo?: boolean }): Promise<boolean> {
  return new Promise((res) => alerta(titulo, mensagem, [
    { text: cancelar, style: 'cancel', onPress: () => res(false) },
    { text: accao, style: destrutivo ? 'destructive' : 'default', onPress: () => res(true) },
  ], { cancelable: true, onDismiss: () => res(false) }));
}

/** Retira o primeiro pedido da fila (lógica pura, exportada para os testes). */
export function tirarDaFila(id: number) { fila = fila.filter((p) => p.id !== id); emitir(); }
/** Estado da fila, para os testes. */
export const filaDeDialogos = () => fila;
/** Liga ou desliga o anfitrião nos testes. */
export function _anfitriao(n: 1 | -1) { anfitrioes += n; }

function Caixa({ p }: { p: Pedido }) {
  const { theme } = useTheme();
  const v = useRef(new Animated.Value(isReduced() ? 1 : 0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: isReduced() ? 0 : DUR.small, easing: EASE_OUT, useNativeDriver: true }).start(); }, [v]);
  const cancel = p.buttons.find((b) => b.style === 'cancel');
  // Sai como entrou (esbate e recua para 0,96) em 150 ms; a acção corre logo, sem esperar pela animação.
  const saindo = useRef(false);
  const fechar = (b?: BotaoAlerta) => {
    if (saindo.current) return;
    saindo.current = true;
    if (b) b.onPress?.();
    else p.opts?.onDismiss?.();
    if (isReduced()) { tirarDaFila(p.id); return; }
    Animated.timing(v, { toValue: 0, duration: 150, easing: EASE_OUT, useNativeDriver: true }).start(() => tirarDaFila(p.id));
  };
  // Tocar fora ou Voltar: o botão Cancelar, se houver; um aviso de um só botão também fecha (é só leitura).
  const dispensar = () => {
    if (cancel) { tap('select'); fechar(cancel); return; }
    if (p.opts?.cancelable || p.buttons.length === 1) { tap('select'); fechar(p.buttons.length === 1 ? p.buttons[0] : undefined); }
  };
  const ordem = [...p.buttons.filter((b) => b.style === 'cancel'), ...p.buttons.filter((b) => b.style !== 'cancel')];
  const coluna = ordem.length > 2 || ordem.some((b) => (b.text ?? '').length > 14);
  return (
    <Modal visible transparent animationType="none" onRequestClose={dispensar} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.5)', opacity: v }]}>
        <Pressable style={{ flex: 1 }} onPress={dispensar} accessibilityRole="button" accessibilityLabel={cancel?.text ?? tUi('dialogo.fechar')} />
      </Animated.View>
      <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Animated.View accessibilityViewIsModal accessibilityLiveRegion="assertive"
          style={[{ width: '100%', maxWidth: 400, maxHeight: '80%', borderRadius: theme.r.xl, backgroundColor: theme.solid, borderWidth: linha(theme), borderColor: theme.line, padding: 24, gap: 16, opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }, elevacao(theme, 3)]}>
          <Opaco>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
            <T size="destaque" weight="700" accessibilityRole="header">{p.title}</T>
            {!!p.message && <T size="apoio" muted selectable>{p.message}</T>}
          </ScrollView>
          <View style={{ flexDirection: coluna ? 'column-reverse' : 'row', gap: 8 }}>
            {ordem.map((b, i) => (
              <Button key={`${b.text}-${i}`} label={b.text ?? 'OK'} onPress={() => fechar(b)} style={coluna ? undefined : { flex: 1 }}
                kind={b.style === 'cancel' ? 'ghost' : b.style === 'destructive' ? 'danger' : 'solid'} />
            ))}
          </View>
          </Opaco>
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Anfitrião dos diálogos: montado uma vez na moldura (CamadaUi). Mostra um de cada vez, pela ordem. */
export function DialogoHost() {
  const [f, setF] = useState<Pedido[]>(fila);
  useEffect(() => {
    anfitrioes++;
    ouvintes.add(setF);
    setF(fila);
    return () => { anfitrioes--; ouvintes.delete(setF); };
  }, []);
  const p = f[0];
  useEffect(() => { setUiBusy('dialogo', !!p); return () => setUiBusy('dialogo', false); }, [p]);
  return p ? <Caixa key={p.id} p={p} /> : null;
}
