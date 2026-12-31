import React from 'react';
import { Share, View } from 'react-native';
import { Button } from '@nothing/ui/componentes';
import { ReaderView } from '@nothing/ui/reader';

export type Article = { title: string; byline: string; paras: string[]; site: string; url: string };

/** Modo de leitura com o leitor partilhado do NOTHING (temas, tamanho e tipo de letra). */
export function ReaderPanel({ article, open }: { article: Article; open: (url: string) => void }) {
  const url = article.url;
  return (
    <ReaderView
      title={String(article.title || 'Artigo')}
      subtitle={[article.byline, article.site].filter(Boolean).join(', ')}
      paragraphs={article.paras.length ? article.paras : ['Esta página não tem texto para ler em modo de leitura.']}
      footer={url ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="ghost" label="Ver página original" onPress={() => open(url)} style={{ flex: 1 }} />
          <Button kind="ghost" label="Partilhar" onPress={() => Share.share({ message: url }).catch(() => {})} style={{ flex: 1 }} />
        </View>
      ) : undefined}
    />
  );
}
