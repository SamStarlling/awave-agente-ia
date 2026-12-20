import type { MediaType, Message } from "@awave-agente/shared";
import { cn } from "@/lib/utils";

const MEDIA_LABELS: Record<Exclude<MediaType, "text">, string> = {
  image: "[Imagem]",
  audio: "[Áudio]",
  video: "[Vídeo]",
  document: "[Documento]",
  sticker: "[Figurinha]",
  location: "[Localização]",
};

export function MessageBubble({ message }: { message: Message }) {
  const isContact = message.role === "contact";
  const isAgent = message.role === "agent";
  const isHuman = message.role === "human_agent";
  const media =
    message.media_type && message.media_type !== "text" ? MEDIA_LABELS[message.media_type] : null;

  if (message.role === "system") {
    return (
      <div className="flex justify-center py-2">
        <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
          {message.content}
        </span>
      </div>
    );
  }

  return (
    <div className={cn("flex", isContact ? "justify-start" : "justify-end")}>
      <div
        className={cn(
          "max-w-[70%] rounded-lg px-3 py-2",
          isContact && "bg-muted",
          isAgent && "bg-primary text-primary-foreground",
          isHuman && "bg-blue-600 text-white"
        )}
      >
        {!isContact && (
          <p className="mb-1 text-[10px] opacity-70">{isAgent ? "Agente" : "Atendente"}</p>
        )}
        {media && <p className="text-xs italic opacity-70">{media}</p>}
        <p className="whitespace-pre-wrap break-words text-sm">{message.content}</p>
        <p
          className={cn(
            "mt-1 text-right text-[10px]",
            isContact ? "text-muted-foreground" : "opacity-70"
          )}
        >
          {new Date(message.created_at).toLocaleString("pt-BR", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>
      </div>
    </div>
  );
}
