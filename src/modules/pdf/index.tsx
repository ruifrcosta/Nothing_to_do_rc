import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import { registerModule } from '../../core/registry';
import { useNav, useRouteState } from '../../core/nav';
import { useTheme } from '../../core/theme';
import { Button, Card, Chip, Chips, Dot, EmptyState, Field, Screen, SearchField, SectionTitle, Sheet, T } from '../../ui/kit';
import { Group, Labeled, Line, Stat, fmtDateTime } from '../tasks/shared';
import { PDF_MISSING, SOURCE_LABEL, createPdf, forgetPdf, listPdfs, onPdfsChanged, openPdf, pdfAvailable, sharePdf, textToHtml, type PdfFile, type PdfSource } from './native';

function usePdfs() {
  const [files, setFiles] = useState<PdfFile[] | null>(null);
  const refresh = useCallback(() => { listPdfs().then(setFiles); }, []);
  useEffect(refresh, [refresh]);
  return { files, refresh };
}

function PdfHome() {
  const { theme } = useTheme();
  const { go } = useNav();
  const { files, refresh } = usePdfs();
  const [q, setQ] = useRouteState('q', '');
  const [src, setSrc] = useRouteState<PdfSource | ''>('src', '');
  const [sel, setSel] = useState<PdfFile | null>(null);
  const ok = pdfAvailable();
  // Volta a ler a lista quando outro ecrã acabou de criar um PDF.
  useEffect(() => onPdfsChanged(refresh), [refresh]);
  const list = useMemo(() => (files ?? []).filter((f) => (!src || f.source === src) && (!q || f.title.toLowerCase().includes(q.toLowerCase()))), [files, q, src]);
  const sources = useMemo(() => [...new Set((files ?? []).map((f) => f.source))], [files]);
  const forget = (f: PdfFile) => {
    Alert.alert('Retirar da lista?', 'O ficheiro continua no telefone. Só deixa de aparecer aqui.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Retirar', style: 'destructive', onPress: async () => { await forgetPdf(f.id); setSel(null); refresh(); } },
    ]);
  };
  return (
    <Screen title="PDF" onRefresh={refresh}>
      <Card tone="invert">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <Stat invert value={String(files?.length ?? 0)} label={files?.length === 1 ? 'documento' : 'documentos'} />
          <Button kind="accent" label="Novo PDF" onPress={() => go('pdf', 'novo')} />
        </View>
        <T size={13} style={{ color: theme.onInvert, opacity: 0.75, marginTop: 12 }}>Os PDF exportados das Notas, Tarefas e Carteira aparecem aqui.</T>
      </Card>
      {!ok && <T size={13} muted>{PDF_MISSING}</T>}
      {!!files?.length && <SearchField placeholder="Procurar documento" value={q} onChangeText={setQ} onSubmit={setQ} />}
      {sources.length > 1 && (
        <Chips>
          <Chip label="Todos" active={!src} onPress={() => setSrc('')} />
          {sources.map((s) => <Chip key={s} label={SOURCE_LABEL[s]} active={src === s} onPress={() => setSrc(s)} />)}
        </Chips>
      )}
      {files && !files.length && <EmptyState title="Ainda sem documentos" hint="Crie um PDF a partir de texto ou exporte uma nota, uma lista de tarefas ou um relatório da Carteira." action={{ label: 'Criar PDF', onPress: () => go('pdf', 'novo') }} />}
      {files && !!files.length && !list.length && <EmptyState title="Nenhum documento encontrado" hint="Experimente outro nome ou retire o filtro." action={{ label: 'Limpar', onPress: () => { setQ(''); setSrc(''); } }} />}
      {!!list.length && (
        <>
          <SectionTitle>Documentos</SectionTitle>
          <Group>
            {list.map((f, i) => (
              <Line key={f.id} last={i === list.length - 1} title={f.title} subtitle={`${SOURCE_LABEL[f.source]}, ${fmtDateTime(f.createdAt)}`}
                left={<View style={{ width: 36, height: 44, borderRadius: 8, borderWidth: 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center' }}><T size={10} weight="700" style={{ color: theme.accent }}>PDF</T></View>}
                onPress={() => openPdf(f.uri)} onLongPress={() => setSel(f)} />
            ))}
          </Group>
          <T size={12} muted>Toque para abrir. Mantenha premido para partilhar ou retirar da lista.</T>
        </>
      )}
      <Sheet visible={!!sel} onClose={() => setSel(null)}>
        {sel && (
          <>
            <Dot size={22}>{sel.title}</Dot>
            <T size={13} muted>{`${SOURCE_LABEL[sel.source]}, ${fmtDateTime(sel.createdAt)}`}</T>
            <Button label="Abrir" onPress={() => { openPdf(sel.uri); setSel(null); }} />
            <Button kind="ghost" label="Partilhar" onPress={() => { sharePdf(sel); setSel(null); }} />
            <Button kind="ghost" label="Retirar da lista" onPress={() => forget(sel)} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}

function NewPdf() {
  const { back } = useNav();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = pdfAvailable();
  const make = async () => {
    setBusy(true);
    const f = await createPdf(title.trim() || 'Documento', textToHtml(title.trim() || 'Documento', body), 'texto');
    setBusy(false);
    if (f) {
      Alert.alert('PDF criado', `${f.title} ficou guardado na lista.`, [
        { text: 'Voltar', onPress: back },
        { text: 'Abrir', onPress: () => { openPdf(f.uri); back(); } },
      ]);
    }
  };
  return (
    <Screen title="Novo PDF">
      {!ok && <Card><Dot size={18}>Precisa da versão actualizada</Dot><T size={14} muted style={{ marginTop: 6 }}>{PDF_MISSING}</T></Card>}
      <Labeled label="Título"><Field value={title} onChangeText={setTitle} placeholder="Título do documento" accessibilityLabel="Título" /></Labeled>
      <Labeled label="Texto">
        <Field value={body} onChangeText={setBody} placeholder="Escreva aqui. Use - no início da linha para listas e **texto** para negrito." multiline textAlignVertical="top" style={{ minHeight: 260, paddingTop: 14 }} accessibilityLabel="Texto" />
      </Labeled>
      <Button kind="accent" label={busy ? 'A criar' : 'Criar PDF'} disabled={busy || !ok || (!title.trim() && !body.trim())} onPress={make} />
    </Screen>
  );
}

registerModule({
  id: 'pdf',
  title: 'PDF',
  glyph: 'P',
  tagline: 'Documentos criados e exportados',
  order: 18,
  screens: { index: PdfHome, novo: NewPdf },
  search: async (q) => {
    const n = q.toLowerCase();
    return (await listPdfs()).filter((f) => f.title.toLowerCase().includes(n)).slice(0, 8)
      .map((f) => ({ id: f.id, moduleId: 'pdf', title: f.title, subtitle: `PDF, ${SOURCE_LABEL[f.source]}`, screen: 'index', params: { q: f.title } }));
  },
  sources: [],
});
