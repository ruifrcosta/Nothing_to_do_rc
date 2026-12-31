// Peças de interface da app PDF (só usadas dentro desta app).
import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useTheme } from '@nothing/core/theme';
import { hasModule } from '@nothing/core/registry';
import { useNav } from '@nothing/core/nav';
import { Button, Card, Dot, Field, Sheet, T, alerta, MEDIA } from '@nothing/ui/componentes';
import { Group } from '@nothing/services/productivity/shared';
import { SOURCE_LABEL, deletePdf, renamePdf, type PdfFile } from '@nothing/services/pdf/native';
import { removeLocal, renameLocal } from './files';
import type { LocalPdf } from './logic';

/** Documento da lista: um PDF do NOTHING ou um PDF descarregado da Internet por esta app. */
export type Doc = { file: PdfFile; local: LocalPdf | null };

export const localToFile = (l: LocalPdf): PdfFile => ({ id: `net:${l.id}`, title: l.title, uri: l.uri, createdAt: l.createdAt, source: 'ficheiro', bytes: l.bytes });
export const docLabel = (d: Doc) => (d.local ? 'Internet' : SOURCE_LABEL[d.file.source]);

/** Muda o nome de um documento (os da Internet só mudam o nome na lista). */
export async function renameDoc(d: Doc, title: string): Promise<Doc> {
  if (d.local) { const l = await renameLocal(d.local, title); return { file: localToFile(l), local: l }; }
  return { file: await renamePdf(d.file, title), local: null };
}

export function confirmDelete(d: Doc, after: () => void) {
  alerta('Apagar este PDF?', `${d.file.title} sai do telefone. Esta acção não se pode desfazer.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Apagar', style: 'destructive', onPress: async () => { if (d.local) await removeLocal(d.local); else await deletePdf(d.file); after(); } },
  ]);
}

export function PdfThumb({ uri, size = 44 }: { uri?: string | null; size?: number }) {
  const { theme } = useTheme();
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [uri]);
  const h = Math.round(size * 1.3);
  const show = !!uri && !broken;
  return (
    <View style={{ width: size, height: h, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.line, backgroundColor: show ? MEDIA.papel : theme.bg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {show ? <Image source={{ uri: uri! }} style={{ width: size, height: h }} resizeMode="cover" onError={() => setBroken(true)} /> : <Dot size={Math.max(10, Math.round(size / 4.2))} color={theme.accent}>PDF</Dot>}
    </View>
  );
}

/** Linhas a cinzento enquanto a lista carrega. */
export function SkeletonRows({ n = 3 }: { n?: number }) {
  const { theme } = useTheme();
  return (
    <Group>
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 16, alignItems: 'center', paddingVertical: 16, borderBottomWidth: i < n - 1 ? StyleSheet.hairlineWidth : 0, borderColor: theme.line }}>
          <View style={{ width: 44, height: 57, borderRadius: 8, backgroundColor: theme.line, opacity: 0.6 }} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ height: 12, width: '60%', borderRadius: 6, backgroundColor: theme.line }} />
            <View style={{ height: 10, width: '40%', borderRadius: 5, backgroundColor: theme.line, opacity: 0.6 }} />
          </View>
        </View>
      ))}
    </Group>
  );
}

/** Erro com título próprio (não é sempre falta de rede), mensagem clara e botão para tentar de novo. */
export function PdfError({ title = 'Não foi possível abrir', message, onRetry, retryLabel = 'Tentar de novo', children }: { title?: string; message: string; onRetry?: () => void; retryLabel?: string; children?: React.ReactNode }) {
  return (
    <Card>
      <Dot size={20}>{title}</Dot>
      <T muted size={14} style={{ marginTop: 8, lineHeight: 21 }}>{message}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
        {onRetry && <Button label={retryLabel} onPress={onRetry} />}
        {children}
      </View>
    </Card>
  );
}

/** Aviso quando falta o modelo FDAIE, com ligação ao gestor de modelos (se existir nesta versão). */
export function ModelHint({ what }: { what: string }) {
  const { go } = useNav();
  const hasManager = hasModule('assistant');
  return (
    <View style={{ gap: 12, paddingTop: 4 }}>
      <T size={13} muted style={{ lineHeight: 20 }}>
        {hasManager
          ? `${what} com o modelo FDAIE, que corre no telefone: o documento não sai do aparelho.`
          : `${what} precisa do modelo FDAIE, que vem com o NOTHING completo. Esta versão autónoma mostra as frases e as partes mais importantes do documento.`}
      </T>
      {hasModule('assistant') && <Button kind="ghost" label="Descarregar o modelo" onPress={() => go('assistant', 'models')} style={{ alignSelf: 'flex-start' }} />}
    </View>
  );
}

export function RenameSheet({ doc, onClose, onDone }: { doc: Doc | null; onClose: () => void; onDone?: (d: Doc) => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (doc) setName(doc.file.title); }, [doc]);
  const ok = async () => {
    if (!doc || !name.trim() || busy) return;
    setBusy(true);
    try { onDone?.(await renameDoc(doc, name)); onClose(); } catch { alerta('Não foi possível mudar o nome', 'Tente de novo dentro de instantes.'); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={!!doc} onClose={onClose}>
      <Dot size={22}>Mudar o nome</Dot>
      <Field value={name} onChangeText={setName} autoFocus selectTextOnFocus placeholder="Nome do documento" onSubmitEditing={ok} returnKeyType="done" accessibilityLabel="Nome do documento" maxLength={120} />
      <Button kind="accent" label={busy ? 'A guardar' : 'Guardar'} disabled={busy || !name.trim()} onPress={ok} />
    </Sheet>
  );
}

/** Barra fina de progresso (0 a 1); sem valor, mostra só a linha. */
export function Progress({ value }: { value: number | null }) {
  const { theme } = useTheme();
  return (
    <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.line, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={value === null ? undefined : { min: 0, max: 100, now: Math.round(value * 100) }}>
      {value !== null && <View style={{ height: 3, borderRadius: 2, width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, backgroundColor: theme.accent }} />}
    </View>
  );
}
