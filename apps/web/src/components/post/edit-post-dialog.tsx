"use client";

import { useState } from "react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { PostStyle, PostView } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
  const [lyricLine, setLyricLine] = useState<number | null>(post.lyricsOffsetMs === null ? null : post.lyricsOffsetMs + post.previewStartSec * 1000);

  async function save() {
    setSaving(true);
    try {
      const payload = audiencePayload(audience);
      // Sin tocar la lista personalizada si no se eligieron personas nuevas
      if (audience.visibility === "custom" && !audience.audienceUsers?.length) delete (payload as { audienceUserIds?: unknown }).audienceUserIds;
      const updated = await api<PostView>(`/api/posts/${post.id}`, { method: "PATCH", body: { description, style, lyricsOffsetMs: lyricsOffset(lyricLine, post.previewStartSec), ...payload } });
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
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar publicación</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">La canción y la foto no se pueden cambiar.</p>
        <div className="space-y-1.5">
          <Label htmlFor="edit-desc">Descripción</Label>
          <Textarea id="edit-desc" value={description} maxLength={280} onChange={(e) => setDescription(e.target.value)} />
          <div className="text-right text-xs text-muted-foreground">{description.length}/280</div>
        </div>
        <LyricsPicker source={{ songId: post.song.id }} value={lyricLine} onChange={setLyricLine} />
        <PostStylePicker value={style} onChange={setStyle} />
        <VisibilityPicker value={audience} onChange={setAudience} />
        <DialogFooter>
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
