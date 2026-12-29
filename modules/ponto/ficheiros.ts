import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * Ficheiros e Galeria do NOTHING (FicheirosModule.kt): MediaStore do Android para fotografias, vídeos, áudio e
 * transferências; Storage Access Framework para as pastas que a pessoa escolhe. Só existe na app Android instalada
 * com o módulo registado; noutros casos NothingFicheiros é null e a app explica.
 */

export type MediaKind = 'images' | 'videos' | 'visual' | 'audio' | 'documents' | 'downloads';
export type MediaSort = 'data' | 'data-asc' | 'nome' | 'nome-desc' | 'tamanho' | 'tamanho-asc';
export type MediaItem = {
  id: string; uri: string; name: string; mime: string; kind: string; size: number; modified: number; taken: number;
  width: number; height: number; duration: number; album: string | null; path: string | null; favorite: boolean;
};
export type Album = { id: string; name: string; count: number; cover: string };
export type FolderGrant = { uri: string; name: string; write: boolean };
export type DocEntry = { id: string; uri: string; name: string; mime: string; size: number; modified: number; dir: boolean; canDelete: boolean; canRename: boolean };
export type PickedFile = { uri: string; name: string; mime: string; size: number };
export type FilesStatus = { sdk: number; images: boolean; videos: boolean; audio: boolean; partial: boolean; trash: boolean };

type FicheirosNative = {
  status(): FilesStatus;
  list(kind: MediaKind, sort: MediaSort, search: string, offset: number, limit: number, bucket: string | null): Promise<{ items: MediaItem[]; more: boolean }>;
  trash(kind: MediaKind): Promise<MediaItem[]>;
  albums(kind: MediaKind): Promise<Album[]>;
  thumbnail(uri: string, size: number): Promise<string | null>;
  share(uris: string[], title: string): boolean;
  remove(uris: string[], trash: boolean): Promise<number>;
  restore(uris: string[]): Promise<number>;
  rename(uri: string, name: string): Promise<string | null>;
  move(uris: string[], folder: string): Promise<number>;
  pickFolder(): Promise<{ uri: string; name: string } | null>;
  folders(): FolderGrant[];
  forgetFolder(uri: string): boolean;
  listFolder(tree: string, docId: string | null, sort: string, ascending: boolean): Promise<DocEntry[]>;
  deleteDocument(uri: string): Promise<boolean>;
  renameDocument(uri: string, name: string): Promise<string | null>;
  pickFiles(mimes: string[], multiple: boolean): Promise<PickedFile[]>;
};

export const NothingFicheiros: FicheirosNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<FicheirosNative>('NothingFicheiros') : null;
