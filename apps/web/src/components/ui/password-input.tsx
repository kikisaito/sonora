"use client";

import { useState } from "react";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { cn } from "cn";
import { Input } from "./input";

/**
 * Campo de contraseña con botón para verla u ocultarla. Al enviar el
 * formulario vuelve a ocultarse, para que no quede a la vista.
 */
export function PasswordInput({ className, wrapperClassName, ...props }: Omit<React.ComponentProps<"input">, "type"> & { wrapperClassName?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={cn("relative", wrapperClassName)} onSubmitCapture={() => setVisible(false)}>
      <Input {...props} type={visible ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} className={cn("pr-11", className)} />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
        aria-pressed={visible}
        title={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
        className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-white/65 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white/60"
      >
        {visible ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
      </button>
    </div>
  );
}
