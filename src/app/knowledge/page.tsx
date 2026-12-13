"use client";

import { useRef, useState } from "react";
import { FileText, Search, Trash2, Upload } from "lucide-react";
import { Badge, Button, Card, DemoTag, EmptyState, ErrorNote, PageHeader, Spinner } from "@/components/ui";
import { api, useApi } from "@/lib/client/api";
import type { Chunk, KnowledgeDocument } from "@/lib/domain/types";
import { formatDateTime, formatNumber } from "@/lib/format";

type ChunkView = Omit<Chunk, "embedding"> & { hasEmbedding: boolean };
interface SearchResult {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  index: number;
  content: string;
  score: number;
}

const MAX_UPLOAD_BYTES = 500_000;

export default function KnowledgePage() {
  const docs = useApi<{ documents: KnowledgeDocument[] }>("/api/documents");
  const [mode, setMode] = useState<"paste" | "upload">("paste");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [filename, setFilename] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ document: KnowledgeDocument; chunks: ChunkView[] } | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const openDoc = async (id: string) => {
    setSelected(await api(`/api/documents/${id}`));
  };

  const onFile = async (file: File | undefined) => {
    setFormError(null);
    if (!file) return;
    if (!/\.(md|markdown|txt)$/i.test(file.name)) return setFormError("Only .txt and .md files are supported.");
    if (file.size > MAX_UPLOAD_BYTES) return setFormError("File is larger than 500 KB.");
    setFilename(file.name);
    setContent(await file.text());
    if (!title) setTitle(file.name.replace(/\.(md|markdown|txt)$/i, "").replace(/[_-]+/g, " "));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setNotice(null);
    try {
      const res = await api<{ document: KnowledgeDocument; chunks: ChunkView[]; embedded: boolean; embeddingError?: string }>("/api/documents", {
        method: "POST",
        body: JSON.stringify({ title, content, source: mode, filename: mode === "upload" ? filename : undefined }),
      });
      setNotice(
        `Added "${res.document.title}" as ${res.chunks.length} chunks. ${res.embedded ? "Embeddings created with OpenAI." : res.embeddingError ? `Embedding failed (${res.embeddingError}), lexical search still works.` : "Lexical index only (no embedding key)."}`,
      );
      setSelected({ document: res.document, chunks: res.chunks });
      setTitle("");
      setContent("");
      setFilename(undefined);
      if (fileRef.current) fileRef.current.value = "";
      await docs.reload();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (doc: KnowledgeDocument) => {
    if (!window.confirm(`Delete "${doc.title}" and its chunks?`)) return;
    await api(`/api/documents/${doc.id}`, { method: "DELETE" });
    if (selected?.document.id === doc.id) setSelected(null);
    setResults(null);
    await docs.reload();
  };

  const search = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    try {
      const res = await api<{ results: SearchResult[] }>(`/api/search?q=${encodeURIComponent(query)}`);
      setResults(res.results);
    } finally {
      setSearching(false);
    }
  };

  return (
    <div>
      <PageHeader title="Knowledge base" description="The agent answers only from these documents. Each document is split into chunks with headings preserved, indexed for BM25 search, and embedded when an OpenAI key is configured." />
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Add a document">
            <div className="mb-4 inline-flex rounded-lg border border-line p-0.5 text-sm">
              {(["paste", "upload"] as const).map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} className={`rounded-md px-3 py-1.5 ${mode === m ? "bg-brand-soft font-medium text-brand" : "text-muted"}`}>
                  {m === "paste" ? "Paste text" : "Upload file"}
                </button>
              ))}
            </div>
            <form onSubmit={submit} className="space-y-3">
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-ink">Title</span>
                <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} className="w-full rounded-lg border border-line px-3 py-2 text-sm focus:border-brand focus:outline-none" placeholder="Holiday returns policy" />
              </label>
              {mode === "upload" && (
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-line px-3 py-4 text-sm text-muted hover:bg-slate-50">
                  <Upload className="h-4 w-4" />
                  <span>{filename ?? "Choose a .txt or .md file (max 500 KB)"}</span>
                  <input ref={fileRef} type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
                </label>
              )}
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-ink">{mode === "upload" ? "Preview" : "Content"}</span>
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  required
                  rows={mode === "upload" ? 6 : 10}
                  className="w-full rounded-lg border border-line px-3 py-2 font-mono text-xs focus:border-brand focus:outline-none"
                  placeholder={"# Section heading\nPolicy text the agent can cite..."}
                />
              </label>
              {formError && <ErrorNote message={formError} />}
              <Button type="submit" disabled={saving || !title || content.trim().length < 20}>
                {saving ? "Indexing" : "Add and index"}
              </Button>
              {notice && <p className="text-sm text-emerald-700">{notice}</p>}
            </form>
          </Card>

          <Card title="Documents" subtitle={docs.data ? `${docs.data.documents.length} documents` : undefined} bodyClassName="p-0">
            {docs.loading && !docs.data && <div className="p-5"><Spinner /></div>}
            {docs.error && <div className="p-5"><ErrorNote message={docs.error} /></div>}
            {docs.data?.documents.length === 0 && <div className="p-5"><EmptyState title="No documents yet">Add one above to give the agent something to cite.</EmptyState></div>}
            <ul className="divide-y divide-line">
              {docs.data?.documents.map((d) => (
                <li key={d.id} className={`flex items-center gap-3 px-5 py-3 ${selected?.document.id === d.id ? "bg-indigo-50/50" : ""}`}>
                  <FileText className="h-4 w-4 shrink-0 text-muted" />
                  <button type="button" onClick={() => openDoc(d.id)} className="min-w-0 flex-1 text-left">
                    <div className="truncate text-sm font-medium text-ink hover:text-brand">{d.title}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                      <span>{d.chunkCount} chunks</span>
                      <span>·</span>
                      <span>{formatNumber(d.charCount)} chars</span>
                      <span>·</span>
                      <span>{formatDateTime(d.createdAt)}</span>
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5">
                    {d.isDemo ? <DemoTag /> : <Badge tone="blue">{d.source}</Badge>}
                    <button type="button" onClick={() => remove(d)} className="rounded p-1 text-muted hover:bg-rose-50 hover:text-rose-600" aria-label={`Delete ${d.title}`}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-4 lg:col-span-3">
          <Card title="Search the knowledge base" subtitle="Same ranking the agent uses in local mode: IDF weighted query coverage blended with BM25">
            <form onSubmit={search} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} className="w-full rounded-lg border border-line py-2 pl-9 pr-3 text-sm focus:border-brand focus:outline-none" placeholder="refund timing, overnight shipping, warranty" />
              </div>
              <Button type="submit" disabled={searching}>Search</Button>
            </form>
            {results && (
              <div className="mt-4 space-y-2">
                {results.length === 0 && <EmptyState title="No matching chunks">The agent would decline to answer this from the knowledge base.</EmptyState>}
                {results.map((r) => (
                  <div key={r.chunkId} className="rounded-lg border border-line p-3">
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <button type="button" className="font-medium text-brand hover:underline" onClick={() => openDoc(r.documentId)}>
                        {r.documentTitle} · chunk {r.index + 1}
                      </button>
                      <span className="tabular-nums text-muted">score {r.score.toFixed(3)}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-slate-700">{r.content}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title={selected ? selected.document.title : "Chunks"} subtitle={selected ? `${selected.chunks.length} chunks created` : "Select a document to inspect its chunks"}>
            {!selected && <EmptyState title="No document selected">Pick a document on the left to see how it was chunked.</EmptyState>}
            {selected && (
              <ol className="space-y-2">
                {selected.chunks.map((c) => (
                  <li key={c.id} className="rounded-lg border border-line p-3">
                    <div className="mb-1 flex items-center justify-between text-xs text-muted">
                      <span className="font-medium text-ink">Chunk {c.index + 1}</span>
                      <span className="flex items-center gap-2">
                        <span>{c.tokenCount} tokens</span>
                        <Badge tone={c.hasEmbedding ? "green" : "slate"}>{c.hasEmbedding ? "embedded" : "lexical only"}</Badge>
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-slate-700">{c.content}</p>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
