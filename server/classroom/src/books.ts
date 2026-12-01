/**
 * BC-1 — book upload + rights (ADR-BC D1/D2).
 * Synthetic texts only in dev; formats declared, real parsing lands with the
 * ingestion drivers. `other`-rights books can only live inside a topic
 * package (popravka 20.10: topic-course, ≥3 books to go ready).
 */
import { uuid } from "./auth";

export type BookFormat = "epub" | "pdf" | "docx" | "fb2" | "txt";
export type BookRights = "mine" | "licensed" | "public_domain" | "other";
export type BookStatus = "uploaded" | "processing" | "ready" | "gated";

export interface BookTopic {
  id: string;
  ownerUserId: string;
  title: string;             // the course topic the package feeds
  createdAt: number;
}
export interface Book {
  id: string;
  ownerUserId: string;
  topicId?: string;          // set iff this book belongs to a topic package
  title: string;
  author: string;
  format: BookFormat;
  rights: BookRights;
  status: BookStatus;
  createdAt: number;
}
export interface BookChapter {
  id: string;
  bookId: string;
  ordinal: number;
  title: string;
  content: string;           // synthetic text in dev
  locator?: string;          // "ch.3 p.41" — author's anchor back into the book
}

import type { AuthorModel } from "./modelcfg";

export interface BookStore {
  putTopic(t: BookTopic): void;
  topicsOf(ownerUserId: string): BookTopic[];
  topicById(id: string): BookTopic | undefined;
  putBook(b: Book): void;
  bookById(id: string): Book | undefined;
  booksOf(ownerUserId: string): Book[];
  booksOfTopic(topicId: string): Book[];
  updateBook(b: Book): void;
  putChapter(c: BookChapter): void;
  chaptersOf(bookId: string): BookChapter[];
  /** BC-8: author's own model config (key by env-ref only), one per owner. */
  putAuthorModel(a: AuthorModel): void;
  authorModelOf(ownerUserId: string): AuthorModel | undefined;
}
export function memBookStore(): BookStore {
  const topics = new Map<string, BookTopic>();
  const books = new Map<string, Book>();
  const chapters = new Map<string, BookChapter>();
  const authorModels = new Map<string, AuthorModel>();
  return {
    putTopic: (t) => void topics.set(t.id, t),
    topicsOf: (o) => [...topics.values()].filter((t) => t.ownerUserId === o),
    topicById: (id) => topics.get(id),
    putBook: (b) => void books.set(b.id, b),
    bookById: (id) => books.get(id),
    booksOf: (o) => [...books.values()].filter((b) => b.ownerUserId === o),
    booksOfTopic: (t) => [...books.values()].filter((b) => b.topicId === t)
      .sort((a, b) => a.createdAt - b.createdAt),
    updateBook: (b) => void books.set(b.id, b),
    putChapter: (c) => void chapters.set(c.id, c),
    chaptersOf: (b) => [...chapters.values()].filter((c) => c.bookId === b)
      .sort((a, b) => a.ordinal - b.ordinal),
    putAuthorModel: (a) => void authorModels.set(a.ownerUserId, a),
    authorModelOf: (o) => authorModels.get(o),
  };
}

const FORMATS = new Set<BookFormat>(["epub", "pdf", "docx", "fb2", "txt"]);
const RIGHTS = new Set<BookRights>(["mine", "licensed", "public_domain", "other"]);

export function createTopic(bs: BookStore, ownerUserId: string, title: string): BookTopic {
  if (!title.trim()) throw new Error("BAD_TITLE");
  const t: BookTopic = { id: uuid(), ownerUserId, title: title.trim(), createdAt: Date.now() };
  bs.putTopic(t);
  return t;
}

/** Upload a book. `other` rights REQUIRES a topic package — no single-other-book courses. */
export function uploadBook(bs: BookStore, ownerUserId: string,
  i: { title: string; author?: string; format: string; rights: string; topicId?: string }): Book {
  const format = String(i.format) as BookFormat;
  const rights = String(i.rights) as BookRights;
  if (!FORMATS.has(format)) throw new Error("BAD_FORMAT");
  if (!RIGHTS.has(rights)) throw new Error("BAD_RIGHTS");
  if (!i.title?.trim()) throw new Error("BAD_TITLE");
  if (rights === "other" && !i.topicId) throw new Error("TOPIC_REQUIRED");
  if (i.topicId) {
    const t = bs.topicById(i.topicId);
    if (!t || t.ownerUserId !== ownerUserId) throw new Error("TOPIC_NOT_FOUND");
  }
  const b: Book = {
    id: uuid(), ownerUserId, title: i.title.trim(), author: i.author?.trim() ?? "",
    format, rights, status: "uploaded", createdAt: Date.now(),
    ...(i.topicId ? { topicId: i.topicId } : {}),
  };
  bs.putBook(b);
  return b;
}

/** A topic package is ready for the pipeline once ≥3 books landed (popravka). */
export function topicReady(bs: BookStore, topicId: string): boolean {
  return bs.booksOfTopic(topicId).length >= 3;
}

export function addChapter(bs: BookStore, bookId: string, i: { title: string; content?: string; locator?: string }): BookChapter {
  const b = bs.bookById(bookId);
  if (!b) throw new Error("NOT_FOUND");
  if (!i.title?.trim()) throw new Error("BAD_TITLE");
  const ordinal = bs.chaptersOf(bookId).length;
  const c: BookChapter = {
    id: uuid(), bookId, ordinal, title: i.title.trim(), content: i.content ?? "",
    ...(i.locator ? { locator: i.locator } : {}),
  };
  bs.putChapter(c);
  b.status = "ready";
  bs.updateBook(b);
  return c;
}
