// Conversas: estúdio de autocolantes (pontos animados, texto com as letras NOTHING e fotografias recortadas).
// Tudo é feito e guardado no telefone, cifrado (loja.ts). Partilha-se um pacote dentro de uma conversa.
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as FS from 'expo-file-system/legacy';
import { useTheme } from '@nothing/core/theme';
import { FONTES, FONTE_PONTOS } from '@nothing/core/temas';
import { Button, Card, Chip, Chips, EmptyState, Field, Row, Screen, SectionTitle, T, tap, alerta } from '@nothing/ui/componentes';
import { takePhoto, PHOTO_ERROR } from '@nothing/services/camara';
import { DOT_ANIMATIONS, SHAPES, STICKER_IMAGE_MAX, makeDotSticker, makePack, type DotAnimation, type Shape, type Sticker } from './stickers';
import { removePack, savePack, usePacks } from './loja';
import { StickerView, useSwatch } from './pecas';
import { useSessionValue } from './ui';
import { tChat } from './i18n';

type Kind = 'pontos' | 'texto' | 'imagem';
const LETTERS = [{ id: FONTE_PONTOS, nome: 'Pontos' }, ...Object.values(FONTES).filter((f) => f.regular).map((f) => ({ id: f.regular!, nome: f.nome }))];

export function StickerStudio() {
  const { theme } = useTheme();
  const s = useSessionValue();
  const myId = s?.user.id ?? '';
  const packs = usePacks(myId);
  const swatch = useSwatch();
  const [kind, setKind] = useState<Kind>('pontos');
  const [text, setText] = useState('Bom dia');
  const [anim, setAnim] = useState<DotAnimation>('onda');
  const [cor, setCor] = useState(0);
  const [letra, setLetra] = useState(LETTERS[0].id);
  const [fundo, setFundo] = useState(true);
  const [image, setImage] = useState<{ dados: string; mime: string; w: number; h: number } | null>(null);
  const [shape, setShape] = useState<Shape>('circulo');
  const [packId, setPackId] = useState<string | null>(null);
  const [newPack, setNewPack] = useState('');
  const [error, setError] = useState('');

  const sticker: Sticker | null = useMemo(() => {
    if (kind === 'pontos') return text.trim() ? makeDotSticker(text.trim(), anim, cor) : null;
    if (kind === 'texto') return text.trim() ? { v: 1, tipo: 'texto', t: text.trim().slice(0, 60), letra, cor, fundo } : null;
    return image ? { v: 1, tipo: 'imagem', forma: shape, mime: image.mime, dados: image.dados, w: image.w, h: image.h } : null;
  }, [kind, text, anim, cor, letra, fundo, image, shape]);

  const loadImage = async (from: 'galeria' | 'camara') => {
    setError('');
    try {
      let uri: string; let w = 512; let h = 512;
      if (from === 'camara') {
        const r = await takePhoto({ maxSide: 512, quality: 60 });
        if (!r.ok) { if (r.reason !== 'cancelada') setError(PHOTO_ERROR[r.reason]); return; }
        uri = r.photo.uri; w = r.photo.width; h = r.photo.height;
      } else {
        const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.25, exif: false });
        if (r.canceled || !r.assets?.[0]) return;
        uri = r.assets[0].uri; w = r.assets[0].width; h = r.assets[0].height;
      }
      const b64 = await FS.readAsStringAsync(uri, { encoding: FS.EncodingType.Base64 });
      if (b64.length > STICKER_IMAGE_MAX) { setError(tChat('autocolantesui.imagem_grande_demais_autocolante')); return; }
      setImage({ dados: b64, mime: 'image/jpeg', w, h });
    } catch { setError(tChat('autocolantesui.nao_foi_possivel_ler')); }
  };

  const save = async () => {
    if (!sticker) return setError(tChat('autocolantesui.escreva_texto_ou_escolha'));
    const target = packs.find((p) => p.id === packId) ?? (newPack.trim() ? null : packs[0]);
    const name = target?.nome ?? (newPack.trim() || 'Os meus autocolantes');
    const pack = makePack(name, s?.profile?.display_name ?? '', [...(target?.itens ?? []), sticker]);
    if (pack.itens.length === (target?.itens.length ?? 0)) return setError(tChat('autocolantesui.pacote_ja_tem_30'));
    await savePack(myId, pack, target?.id);
    setPackId(pack.id); setNewPack('');
    tap('success');
    alerta(tChat('autocolantesui.autocolantes'), tChat('autocolantesui.guardado', { nome: pack.nome }));
  };

  return (
    <Screen title={tChat('autocolantesui.estudio_autocolantes')}>
      <Chips>
        <Chip label={tChat('autocolantesui.pontos_animados')} active={kind === 'pontos'} onPress={() => setKind('pontos')} />
        <Chip label={tChat('autocolantesui.texto')} active={kind === 'texto'} onPress={() => setKind('texto')} />
        <Chip label={tChat('autocolantesui.fotografia')} active={kind === 'imagem'} onPress={() => setKind('imagem')} />
      </Chips>
      <Card>
        <View style={{ alignItems: 'center', justifyContent: 'center', minHeight: 200 }}>
          {sticker ? <StickerView s={sticker} size={180} /> : <T muted>{tChat('autocolantesui.pre_visualizacao')}</T>}
        </View>
      </Card>
      {kind !== 'imagem' && <Field label={tChat('autocolantesui.texto')} value={text} onChangeText={setText} maxLength={kind === 'pontos' ? 40 : 60} counter />}
      {kind === 'pontos' && (
        <>
          <T size={12} muted>{tChat('autocolantesui.matriz_pontos_5_7')}</T>
          <Chips>{DOT_ANIMATIONS.map((a) => <Chip key={a.id} label={a.nome} active={anim === a.id} onPress={() => setAnim(a.id)} />)}</Chips>
        </>
      )}
      {kind === 'texto' && (
        <>
          <Chips>{LETTERS.map((l) => <Chip key={l.id} label={l.nome} active={letra === l.id} onPress={() => setLetra(l.id)} />)}</Chips>
          <Chips><Chip label={tChat('autocolantesui.fundo')} active={fundo} onPress={() => setFundo(true)} /><Chip label={tChat('autocolantesui.sem_fundo')} active={!fundo} onPress={() => setFundo(false)} /></Chips>
        </>
      )}
      {kind !== 'imagem' && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
          {Array.from({ length: 12 }, (_, k) => <Pressable key={k} onPress={() => setCor(k)} accessibilityRole="radio" accessibilityState={{ selected: cor === k }} accessibilityLabel={tChat('autocolantesui.cor', { v: k + 1 })} style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: swatch(k), borderWidth: cor === k ? 3 : 1, borderColor: theme.ink }} />)}
        </ScrollView>
      )}
      {kind === 'imagem' && (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="ghost" label={tChat('autocolantesui.galeria')} onPress={() => loadImage('galeria')} />
            <Button kind="ghost" label={tChat('autocolantesui.camara')} onPress={() => loadImage('camara')} />
          </View>
          <Chips>{SHAPES.map((x) => <Chip key={x.id} label={x.nome} active={shape === x.id} onPress={() => setShape(x.id)} />)}</Chips>
          <T size={12} muted>{tChat('autocolantesui.recorte_feito_forma_nao')}</T>
        </>
      )}
      <SectionTitle>{tChat('autocolantesui.guardar')}</SectionTitle>
      <Chips>
        {packs.map((p) => <Chip key={p.id} label={`${p.nome} (${p.itens.length})`} active={packId === p.id || (!packId && !newPack && p === packs[0])} onPress={() => { setPackId(p.id); setNewPack(''); }} />)}
      </Chips>
      <Field label={tChat('autocolantesui.ou_pacote_novo')} value={newPack} onChangeText={(v) => { setNewPack(v); if (v) setPackId(null); }} maxLength={60} placeholder={tChat('autocolantesui.nome_pacote')} />
      {!!error && <T size={14}>{error}</T>}
      <Button label={tChat('autocolantesui.guardar_autocolante')} onPress={save} disabled={!sticker} />

      <SectionTitle>{tChat('autocolantesui.seus_pacotes')}</SectionTitle>
      {packs.length === 0 ? <EmptyState title={tChat('autocolantesui.ainda_sem_pacotes')} hint={tChat('autocolantesui.autocolantes_ficam_guardados_cifrados')} /> : packs.map((p) => (
        <Card key={p.id}>
          <Row title={p.nome} subtitle={`${p.itens.length} autocolantes`} right={<Button kind="ghost" label={tChat('autocolantesui.apagar')} onPress={() => alerta(tChat('autocolantesui.apagar_pacote'), p.nome, [{ text: tChat('autocolantesui.cancelar'), style: 'cancel' }, { text: tChat('autocolantesui.apagar'), style: 'destructive', onPress: () => removePack(myId, p.id) }])} />} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            {p.itens.map((st, i) => <StickerView key={i} s={st} size={64} />)}
          </View>
        </Card>
      ))}
    </Screen>
  );
}
