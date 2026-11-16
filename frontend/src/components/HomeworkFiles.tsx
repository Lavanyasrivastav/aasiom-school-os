"use client";
import { useRef, useState } from "react";
import { Download, FileText, FileImage, File as FileIcon, Paperclip, Trash2, UploadCloud } from "lucide-react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { HomeworkFile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Badge, Button, Drawer, Skeleton } from "@/components/ui";
import { useToast } from "@/components/ui/toast";

export const MAX_UPLOAD_MB = 5;
export const ACCEPT = ".pdf,.png,.jpg,.jpeg,.gif,.webp,.txt,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx";

/** Reads a browser File as base64 (without the data: prefix). */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export function fmtSize(n: number) {
  return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function checkFile(file: File): string | null {
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) return `${file.name} is larger than ${MAX_UPLOAD_MB} MB`;
  if (!new RegExp(`(${ACCEPT.split(",").map((e) => e.replace(".", "\\.")).join("|")})$`, "i").test(file.name)) return `${file.name}: upload a PDF, image, Word, Excel, PowerPoint, text or ZIP file`;
  return null;
}

export async function uploadFiles(homeworkId: string, files: File[], studentId?: string) {
  for (const f of files) {
    await api.homework.upload(homeworkId, { fileName: f.name, mimeType: f.type || "application/octet-stream", dataBase64: await fileToBase64(f), studentId });
  }
}

async function downloadFile(f: HomeworkFile) {
  const blob = await api.homework.download(f.id);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = f.fileName; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const iconFor = (m: string) => (m.startsWith("image/") ? FileImage : m === "application/pdf" || m.startsWith("text/") ? FileText : FileIcon);

/** Drop zone + file picker. */
export function FileDrop({ onFiles, busy, label = "Drop files here or click to browse", compact }: { onFiles: (f: File[]) => void; busy?: boolean; label?: string; compact?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]); }}
      onClick={() => !busy && ref.current?.click()} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") ref.current?.click(); }}
      className={cn("flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed text-center transition",
        compact ? "px-3 py-4" : "px-4 py-7", over ? "border-primary bg-primary-soft" : "hover:border-primary/50 hover:bg-surface-2/50", busy && "pointer-events-none opacity-60")}>
      <UploadCloud className={cn("text-primary", compact ? "h-5 w-5" : "h-7 w-7")} />
      <p className="text-sm font-semibold">{busy ? "Uploading…" : label}</p>
      <p className="text-xs text-subtle">PDF, images, Word, Excel, PowerPoint, text, ZIP · up to {MAX_UPLOAD_MB} MB each</p>
      <input suppressHydrationWarning ref={ref} type="file" multiple accept={ACCEPT} className="hidden"
        onChange={(e) => { if (e.target.files?.length) onFiles([...e.target.files]); e.target.value = ""; }} />
    </div>
  );
}

function FileRow({ f, onDelete }: { f: HomeworkFile; onDelete?: () => void }) {
  const toast = useToast();
  const I = iconFor(f.mimeType);
  return (
    <li className="flex items-center gap-3 rounded-xl border p-3">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"><I className="h-4 w-4" /></div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{f.fileName}</p>
        <p className="truncate text-xs text-muted">{fmtSize(f.size)} · {f.kind === "SUBMISSION" ? f.studentName ?? "Student" : f.uploaderName ?? "Teacher"} · {new Date(f.uploadedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
      </div>
      <Button size="sm" variant="ghost" aria-label={`Download ${f.fileName}`} onClick={() => downloadFile(f).catch(() => toast({ kind: "error", title: "Download failed" }))}><Download className="h-4 w-4" /></Button>
      {f.canDelete && onDelete && <Button size="sm" variant="ghost" aria-label={`Remove ${f.fileName}`} onClick={onDelete}><Trash2 className="h-4 w-4 text-danger" /></Button>}
    </li>
  );
}

/**
 * Homework files drawer for every portal.
 * Teachers/admins upload attachments; students and parents upload submissions (for `studentId`).
 */
export function HomeworkFilesDrawer({ hw, open, onClose, mode, studentId, closed, onChanged }: {
  hw: { id: string; title: string; subject: string; dueDate: string } | null;
  open: boolean; onClose: () => void;
  mode: "attach" | "submit" | "view";
  studentId?: string; closed?: boolean; onChanged?: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const files = useApi(() => (hw ? api.homework.files(hw.id) : Promise.resolve([])), [hw?.id]);
  const attachments = (files.data ?? []).filter((f) => f.kind === "ATTACHMENT");
  const submissions = (files.data ?? []).filter((f) => f.kind === "SUBMISSION");

  const upload = async (list: File[]) => {
    if (!hw) return;
    const bad = list.map(checkFile).find(Boolean);
    if (bad) return toast({ kind: "error", title: "Can't upload", description: bad });
    setBusy(true);
    try {
      await uploadFiles(hw.id, list, mode === "submit" ? studentId : undefined);
      toast({ kind: "success", title: mode === "submit" ? "Work submitted" : "File attached", description: list.map((f) => f.name).join(", ") });
      files.reload(); onChanged?.();
    } catch (e) {
      toast({ kind: "error", title: "Upload failed", description: (e as Error).message });
    } finally { setBusy(false); }
  };
  const remove = async (f: HomeworkFile) => {
    try { await api.homework.removeFile(f.id); files.reload(); onChanged?.(); } catch (e) { toast({ kind: "error", title: "Could not remove", description: (e as Error).message }); }
  };

  return (
    <Drawer open={open} onClose={onClose} title={hw ? hw.title : "Homework files"} width="max-w-lg">
      {hw && (
        <div className="grid gap-6">
          <div className="flex flex-wrap items-center gap-2 text-sm"><Badge tone="info">{hw.subject}</Badge><span className="text-muted">Due {new Date(hw.dueDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span></div>

          <section>
            <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Paperclip className="h-4 w-4" /> Teacher&apos;s attachments</h4>
            {!files.data ? <Skeleton className="h-16" /> : attachments.length ? <ul className="grid gap-2">{attachments.map((f) => <FileRow key={f.id} f={f} onDelete={() => remove(f)} />)}</ul>
              : <p className="rounded-xl bg-surface-2/60 px-3 py-3 text-sm text-muted">No worksheets attached.</p>}
            {mode === "attach" && <div className="mt-3"><FileDrop onFiles={upload} busy={busy} label="Attach worksheet or notes" compact /></div>}
          </section>

          <section>
            <h4 className="mb-2 flex items-center justify-between text-sm font-semibold">
              <span className="flex items-center gap-2"><UploadCloud className="h-4 w-4" /> {mode === "submit" ? "Your submission" : "Student submissions"}</span>
              {files.data && <Badge tone={submissions.length ? "success" : "neutral"}>{submissions.length} file{submissions.length === 1 ? "" : "s"}</Badge>}
            </h4>
            {!files.data ? <Skeleton className="h-16" /> : submissions.length ? <ul className="grid gap-2">{submissions.map((f) => <FileRow key={f.id} f={f} onDelete={() => remove(f)} />)}</ul>
              : <Card0 text={mode === "submit" ? "You haven't uploaded anything yet." : "No files submitted yet."} />}
            {mode === "submit" && (closed
              ? <p className="mt-3 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">The due date has passed — submissions are closed.</p>
              : <div className="mt-3"><FileDrop onFiles={upload} busy={busy} label="Upload your homework (photo or PDF)" /></div>)}
          </section>
        </div>
      )}
    </Drawer>
  );
}

const Card0 = ({ text }: { text: string }) => <p className="rounded-xl bg-surface-2/60 px-3 py-3 text-sm text-muted">{text}</p>;
