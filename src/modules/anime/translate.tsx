import { useEffect, useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { chat, llmErrorText, useLlm } from '../../core/llm';
import { load, save } from '../../core/storage';
import { Button, T } from '../../ui/kit';

/** Abre o serviço ou a página oficial; se o telefone não conseguir, diz porquê. */
export function openOfficial(url?: string) {
  if (!url) return;
  Linking.openURL(url).catch(() => Alert.alert('Não foi possível abrir', 'O telefone não conseguiu abrir esta ligação. Verifique se tem um navegador instalado e tente de novo.'));
}

/**
 * Texto que só existe noutra língua (sinopses, descrições). Mostra o original com o aviso
 * e, se o modelo do FDAIE estiver no telefone, um botão para traduzir com ele. A tradução fica guardada.
 */
export function OriginalText({ text, cacheKey, language = 'inglês', noun = 'Sinopse', lines = 8 }: { text: string; cacheKey: string; language?: string; noun?: string; lines?: number }) {
  const llm = useLlm();
  const [pt, setPt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [showPt, setShowPt] = useState(true);
  const key = `translate:${cacheKey}`;

  useEffect(() => {
    let live = true;
    setPt(null); setError('');
    load<string | null>(key, null).then((v) => { if (live && v) setPt(v); });
    return () => { live = false; };
  }, [key]);

  const translate = async () => {
    setBusy(true); setError(''); setShowPt(true);
    try {
      const out = await chat([
        { role: 'system', content: 'Traduz o texto para português europeu, com a ortografia anterior ao Acordo Ortográfico de 1990 (por exemplo: acção, direcção, óptimo). Mantém os nomes próprios e os títulos de obras. Responde só com a tradução, sem comentários.' },
        { role: 'user', content: text.slice(0, 2400) },
      ], (s) => setPt(s), { maxTokens: 700, temperature: 0.2 });
      const clean = out.trim();
      if (clean) { setPt(clean); save(key, clean); }
    } catch (e) {
      setPt(null);
      setError(llmErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  const showing = pt && showPt ? pt : text;
  return (
    <View style={{ gap: 8 }}>
      <T size={13} muted weight="600">{pt && showPt ? (busy ? 'A traduzir com o modelo do telefone' : 'Tradução automática feita no telefone') : `${noun} original em ${language}`}</T>
      <T size={16} style={{ lineHeight: 26 }} numberOfLines={open ? undefined : lines} selectable>{showing}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {showing.length > 320 && <Button kind="ghost" label={open ? 'Mostrar menos' : 'Ler tudo'} onPress={() => setOpen(!open)} />}
        {llm.status === 'ready' && !pt && <Button kind="ghost" label={busy ? 'A traduzir' : 'Traduzir'} disabled={busy} onPress={translate} />}
        {!!pt && !busy && <Button kind="ghost" label={showPt ? 'Ver original' : 'Ver tradução'} onPress={() => setShowPt(!showPt)} />}
      </View>
      {llm.status !== 'ready' && !pt && <T size={13} muted>Para traduzir no telefone, descarregue o modelo no assistente FDAIE.</T>}
      {!!error && <T size={13} muted>{error}</T>}
    </View>
  );
}
