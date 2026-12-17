"use client";

import { useState } from "react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { PostStyle, PostView } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { MentionTextarea } from "./mention-textarea";
import { audiencePayload, VisibilityPicker, type Audience } from "./visibility-picker";
import { DEFAULT_STYLE, PostStylePicker } from "./post-style";
import { LyricsPicker, lyricsOffset } from "./lyrics";

/** Editar texto, estilo y visibilidad (la canción y la foto no cambian). */
export function EditPostDialog({
  open,
  onOpenChange,
  post,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  post: PostView;
  onSaved: (p: PostView) => void;
}) {
  const [description, setDescription] = useState(post.description ?? "");
  const [audience, setAudience] = useState<Audience>({
    visibility: post.audience?.visibility ?? "public",
    audienceGroupId: post.audience?.groupId,
    audienceMode: post.audience?.mode,
  });
  const [style, setStyle] = useState<PostStyle>(post.style ?? DEFAULT_STYLE);
  const [saving, setSaving] = useState(false);
  // La línea guardada es el inicio de la letra + el segundo en que empieza la publicación
  const [lyricsAt, setLyricsAt] = useState<number | null>(post.lyricsOffsetMs);

  async function save() {
    setSaving(true);
    try {
      const payload = audiencePayload(audience);
      // Sin tocar la lista personalizada si no se eligieron personas nuevas
      if (audience.visibility === "custom" && !audience.audienceUsers?.length) delete (payload as { audienceUserIds?: unknown }).audienceUserIds;
      const updated = await api<PostView>(`/api/posts/${post.id}`, { method: "PATCH", body: { description, style, lyricsOffsetMs: lyricsOffset(lyricsAt), ...payload } });
      onSaved(updated);
      toast.success("Publicación actualizada");
      onOpenChange(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] w-[min(100%-2rem,56rem)] gap-6 overflow-y-auto p-6 sm:max-w-4xl sm:p-8">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl">Editar publicación</DialogTitle>
          <p className="text-sm text-white/65">La canción y las fotos o vídeos no se pueden cambiar.</p>
        </DialogHeader>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8 md:grid-cols-2">
          <div className="min-w-0 space-y-6">
            <div className="space-y-1.5">
              <Label htmlFor="edit-desc">Descripción</Label>
              <MentionTextarea id="edit-desc" value={description} maxLength={280} onChange={setDescription} />
              <div className="text-right text-xs text-muted-foreground">{description.length}/280</div>
            </div>
            <LyricsPicker source={{ songId: post.song.id }} value={lyricsAt} onChange={setLyricsAt} loadPreview={async () => (await api<{ playable: { url: string } | null }>(`/api/posts/${post.id}/play`)).playable?.url ?? null} />
            <VisibilityPicker value={audience} onChange={setAudience} />
          </div>
          <div className="min-w-0">
            <PostStylePicker value={style} onChange={setStyle} />
          </div>
        </div>
        <DialogFooter className="sticky bottom-0 -mx-6 -mb-6 border-t border-white/10 bg-[#0d0d0f]/95 px-6 py-4 backdrop-blur sm:-mx-8 sm:-mb-8 sm:px-8">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
